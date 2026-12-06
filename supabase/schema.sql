-- =====================================================================
-- TALVERA · banco de dados e regras do jogo (roda no Supabase)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Pode rodar de novo sem medo: ele recria as funções e o catálogo.
--
-- Toda a lógica do jogo (energia, sorteio de loot, combate, equipar)
-- fica nestas funções, dentro do servidor. O navegador só pode LER os
-- próprios dados e CHAMAR as funções; não consegue alterar nada direto.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table if not exists public.characters (
  id                uuid primary key references auth.users(id) on delete cascade,
  name              text not null check (char_length(name) between 3 and 20),
  class             text not null check (class in ('cavaleiro','mago','arqueiro','assassino')),
  level             int  not null default 1,
  xp                int  not null default 0,
  gold              int  not null default 100,
  hp                int  not null default 150,
  hp_max            int  not null default 150,
  hp_updated_at     timestamptz not null default now(),
  energy            int  not null default 100,
  energy_updated_at timestamptz not null default now(),
  attr1             int  not null default 10,
  attr2             int  not null default 6,
  attr3             int  not null default 4,
  free_points       int  not null default 0,
  materials         jsonb not null default '{"madeira":0,"ervas":0,"minerio":0}'::jsonb,
  created_at        timestamptz not null default now()
);

create unique index if not exists characters_name_unique on public.characters (lower(name));

create table if not exists public.item_templates (
  id         text primary key,
  name       text not null,
  slot_type  text not null check (slot_type in ('cabeca','peito','luvas','botas','traje','arma')),
  icon       text not null,
  base_power int  not null
);

-- Armas têm dona: só a classe indicada equipa (null = qualquer classe, ex.: armaduras)
alter table public.item_templates add column if not exists class text
  check (class is null or class in ('cavaleiro','mago','arqueiro','assassino'));

create table if not exists public.items (
  id            uuid primary key default gen_random_uuid(),
  owner         uuid not null references public.characters(id) on delete cascade,
  template_id   text not null references public.item_templates(id),
  rarity        text not null check (rarity in ('basico','intermediario','raro','epico','lendario')),
  affixes       jsonb not null default '[]'::jsonb,
  refine        int  not null default 0,
  equipped_slot text check (equipped_slot in ('cabeca','peito','luvas','botas','traje','arma1','arma2')),
  created_at    timestamptz not null default now()
);

create index if not exists items_owner_idx on public.items (owner);
create unique index if not exists items_one_per_slot on public.items (owner, equipped_slot) where equipped_slot is not null;

create table if not exists public.expeditions (
  character_id uuid primary key references public.characters(id) on delete cascade,
  action       text not null,
  posture      text not null check (posture in ('oculto','exposto')),
  started_at   timestamptz not null default now(),
  ends_at      timestamptz not null
);

-- Farm automático (adicionado depois): a expedição rende 25% e o jogo repete sozinho
alter table public.expeditions add column if not exists auto boolean not null default false;

create table if not exists public.activity_log (
  id           bigint generated always as identity primary key,
  character_id uuid not null references public.characters(id) on delete cascade,
  text         text not null,
  created_at   timestamptz not null default now()
);
create index if not exists activity_log_char_idx on public.activity_log (character_id, created_at desc);

-- PvP (v1.0.3): Linhagem, placar de PvP e emboscadas nos mapas
alter table public.characters add column if not exists lineage text
  check (lineage is null or lineage in ('honra','infamia'));
alter table public.characters add column if not exists honor        int not null default 0;
alter table public.characters add column if not exists infamy       int not null default 0;
alter table public.characters add column if not exists pvp_wins     int not null default 0;
alter table public.characters add column if not exists pvp_losses   int not null default 0;
alter table public.characters add column if not exists arena_points int not null default 0;

-- Em que mapa a ação acontece, e se ela foi emboscada (loot_cut = parte roubada da rodada)
alter table public.expeditions add column if not exists map       text not null default 'floresta';
alter table public.expeditions add column if not exists loot_cut  numeric not null default 0;
alter table public.expeditions add column if not exists ganked_by uuid references public.characters(id) on delete set null;

-- Histórico de lutas entre jogadores (emboscadas e Arena)
create table if not exists public.pvp_fights (
  id         bigint generated always as identity primary key,
  kind       text not null check (kind in ('gank','arena')),
  attacker   uuid not null references public.characters(id) on delete cascade,
  defender   uuid not null references public.characters(id) on delete cascade,
  winner     uuid,
  map        text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pvp_fights_attacker_idx on public.pvp_fights (attacker, created_at desc);
create index if not exists pvp_fights_defender_idx on public.pvp_fights (defender, created_at desc);

-- Desafios de X1 na Arena da Taverna (a aposta fica guardada até a luta)
create table if not exists public.duels (
  id          bigint generated always as identity primary key,
  challenger  uuid not null references public.characters(id) on delete cascade,
  target      uuid not null references public.characters(id) on delete cascade,
  stake       int  not null default 0 check (stake >= 0),
  status      text not null default 'pendente' check (status in ('pendente','aceito','recusado','cancelado')),
  fight_id    bigint references public.pvp_fights(id) on delete set null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists duels_target_idx on public.duels (target, status);
create index if not exists duels_challenger_idx on public.duels (challenger, status);

-- ---------------------------------------------------------------------
-- Segurança: cada jogador só LÊ o que é dele. Ninguém escreve direto.
-- ---------------------------------------------------------------------

alter table public.characters     enable row level security;
alter table public.items          enable row level security;
alter table public.expeditions    enable row level security;
alter table public.activity_log   enable row level security;
alter table public.item_templates enable row level security;
alter table public.pvp_fights     enable row level security;
alter table public.duels          enable row level security;

drop policy if exists "ler meu personagem" on public.characters;
create policy "ler meu personagem" on public.characters for select to authenticated using (id = auth.uid());

drop policy if exists "ler meus itens" on public.items;
create policy "ler meus itens" on public.items for select to authenticated using (owner = auth.uid());

drop policy if exists "ler minha expedicao" on public.expeditions;
create policy "ler minha expedicao" on public.expeditions for select to authenticated using (character_id = auth.uid());

drop policy if exists "ler meu log" on public.activity_log;
create policy "ler meu log" on public.activity_log for select to authenticated using (character_id = auth.uid());

drop policy if exists "ler minhas lutas" on public.pvp_fights;
create policy "ler minhas lutas" on public.pvp_fights for select to authenticated using (attacker = auth.uid() or defender = auth.uid());

drop policy if exists "ler meus desafios" on public.duels;
create policy "ler meus desafios" on public.duels for select to authenticated using (challenger = auth.uid() or target = auth.uid());

drop policy if exists "catalogo publico" on public.item_templates;
create policy "catalogo publico" on public.item_templates for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------
-- Catálogo de itens da Floresta Sussurrante
-- ---------------------------------------------------------------------

insert into public.item_templates (id, name, slot_type, icon, base_power, class) values
  ('elmo_couro',        'Elmo de Couro Curtido',   'cabeca', 'crown',     6, null),
  ('capuz_mateiro',     'Capuz do Mateiro',        'cabeca', 'crown',     5, null),
  ('peitoral_couro',    'Peitoral de Couro',       'peito',  'shield',    9, null),
  ('cota_aneis',        'Cota de Anéis',           'peito',  'shield',   11, null),
  ('luvas_caca',        'Luvas de Caça',           'luvas',  'hand',      4, null),
  ('manoplas_ferro',    'Manoplas de Ferro',       'luvas',  'hand',      6, null),
  ('botas_andarilho',   'Botas de Andarilho',      'botas',  'footprints',4, null),
  ('botas_musgo',       'Botas de Musgo',          'botas',  'footprints',5, null),
  ('capa_floresta',     'Capa da Floresta',        'traje',  'shirt',     3, null),
  ('manto_sussurro',    'Manto do Sussurro',       'traje',  'shirt',     4, null),
  ('espada_curta',      'Espada Curta',            'arma',   'sword',    10, 'cavaleiro'),
  ('machado_lenhador',  'Machado do Lenhador',     'arma',   'axe',      12, 'cavaleiro'),
  ('escudo_carvalho',   'Escudo de Carvalho',      'arma',   'shield',    8, 'cavaleiro'),
  ('cajado_galho',      'Cajado de Galho Antigo',  'arma',   'wand',      9, 'mago'),
  ('arco_freixo',       'Arco de Freixo',          'arma',   'target',   10, 'arqueiro'),
  ('adaga_espinho',     'Adaga de Espinho',        'arma',   'dagger',    8, 'assassino')
on conflict (id) do update
  set name = excluded.name, slot_type = excluded.slot_type, icon = excluded.icon, base_power = excluded.base_power,
      class = excluded.class;

-- ---------------------------------------------------------------------
-- Regras auxiliares (internas, o navegador não chama)
-- ---------------------------------------------------------------------

-- Os 3 atributos nativos de cada classe (GDD v2)
create or replace function public._class_stats(p_class text)
returns text[] language sql immutable as $$
  select case p_class
    when 'cavaleiro' then array['resiliencia','determinacao','retaliacao']
    when 'mago'      then array['arcanismo','fluxo_mana','poder_cura']
    when 'arqueiro'  then array['precisao','mobilidade','impeto']
    when 'assassino' then array['letalidade','furtividade','pericia_furto']
  end
$$;

create or replace function public._xp_needed(p_level int)
returns int language sql immutable as $$ select 100 + (p_level - 1) * 60 $$;

create or replace function public._rand_int(p_min int, p_max int)
returns int language sql volatile as $$ select p_min + floor(random() * (p_max - p_min + 1))::int $$;

-- Valor final de um afixo: Roll × (1 + R + S + 0,04 × refino), só para afixos nativos.
create or replace function public._affix_value(p_rarity text, p_roll int, p_refine int, p_native boolean, p_natives int)
returns int language sql immutable as $$
  select case when not p_native then p_roll else
    round(p_roll * (1
      + case p_rarity when 'raro' then 0.10 when 'epico' then 0.15 when 'lendario' then 0.20 else 0 end
      + case when p_rarity in ('raro','epico','lendario') then
          case when p_natives >= 3 then 0.15 when p_natives = 2 then 0.05 else 0 end
        else 0 end
      + 0.04 * p_refine))::int
  end
$$;

-- Poder de um item para uma classe
create or replace function public._item_power(p_item public.items, p_class text)
returns int language plpgsql stable as $$
declare
  v_base int;
  v_natives int;
  v_total int;
begin
  select base_power into v_base from public.item_templates where id = p_item.template_id;
  select count(*) into v_natives
    from jsonb_array_elements(p_item.affixes) a
   where a->>'stat' = any(public._class_stats(p_class));
  select coalesce(sum(public._affix_value(p_item.rarity, (a->>'roll')::int, p_item.refine,
                                         a->>'stat' = any(public._class_stats(p_class)), v_natives)), 0)
    into v_total
    from jsonb_array_elements(p_item.affixes) a;
  return coalesce(v_base, 0) + p_item.refine * 2 + v_total;
end $$;

create or replace function public._character_power(p_char public.characters)
returns int language sql stable as $$
  select coalesce(sum(public._item_power(i, p_char.class)), 0)::int
       + p_char.attr1 + p_char.attr2 + p_char.attr3
    from public.items i
   where i.owner = p_char.id and i.equipped_slot is not null
$$;

-- Recarga de energia (1 a cada 5 min, teto 100) e de vida (1 a cada 30 s)
create or replace function public._regen(p_id uuid)
returns public.characters language plpgsql as $$
declare
  c public.characters;
  ticks int;
begin
  select * into c from public.characters where id = p_id for update;
  if not found then return null; end if;

  if c.energy >= 100 then
    c.energy_updated_at := now();
  else
    ticks := floor(extract(epoch from now() - c.energy_updated_at) / 300)::int;
    if ticks > 0 then
      c.energy := least(100, c.energy + ticks);
      c.energy_updated_at := case when c.energy >= 100 then now()
                                  else c.energy_updated_at + make_interval(secs => ticks * 300) end;
    end if;
  end if;

  if c.hp >= c.hp_max then
    c.hp_updated_at := now();
  else
    ticks := floor(extract(epoch from now() - c.hp_updated_at) / 30)::int;
    if ticks > 0 then
      c.hp := least(c.hp_max, c.hp + ticks);
      c.hp_updated_at := case when c.hp >= c.hp_max then now()
                              else c.hp_updated_at + make_interval(secs => ticks * 30) end;
    end if;
  end if;

  update public.characters
     set energy = c.energy, energy_updated_at = c.energy_updated_at,
         hp = c.hp, hp_updated_at = c.hp_updated_at
   where id = c.id;
  return c;
end $$;

-- Sorteia a raridade a partir de pesos (básico, intermediário, raro, épico, lendário)
create or replace function public._roll_rarity(w numeric[])
returns text language plpgsql volatile as $$
declare
  names text[] := array['basico','intermediario','raro','epico','lendario'];
  total numeric := 0;
  r numeric;
  acc numeric := 0;
begin
  for i in 1..5 loop total := total + w[i]; end loop;
  r := random() * total;
  for i in 1..5 loop
    acc := acc + w[i];
    if r < acc then return names[i]; end if;
  end loop;
  return 'basico';
end $$;

-- Cria um item sorteado na mochila do jogador.
-- Qualquer item pode cair para qualquer classe (arma de outra classe vai para a
-- Feira e movimenta o comércio). Arma sempre vem com pelo menos 1 afixo da classe dela.
create or replace function public._grant_item(p_owner uuid, p_rarity text)
returns public.items language plpgsql volatile as $$
declare
  all_stats text[] := array['resiliencia','determinacao','retaliacao','arcanismo','fluxo_mana','poder_cura',
                            'precisao','mobilidade','impeto','letalidade','furtividade','pericia_furto'];
  n int;
  lo int; hi int;
  v_template public.item_templates;
  v_affixes jsonb := '[]'::jsonb;
  v_first text;
  s text;
  it public.items;
begin
  n := case p_rarity
         when 'basico' then 1 when 'intermediario' then 1 when 'raro' then 2
         when 'epico' then case when random() < 0.6 then 2 else 3 end
         else 3 end;
  select case p_rarity when 'basico' then 3 when 'intermediario' then 7 when 'raro' then 13 when 'epico' then 23 else 36 end,
         case p_rarity when 'basico' then 7 when 'intermediario' then 12 when 'raro' then 22 when 'epico' then 35 else 50 end
    into lo, hi;

  select * into v_template from public.item_templates order by random() limit 1;

  if v_template.class is not null then
    v_first := (public._class_stats(v_template.class))[public._rand_int(1, 3)];
    v_affixes := jsonb_build_array(jsonb_build_object('stat', v_first, 'roll', public._rand_int(lo, hi)));
    n := n - 1;
  end if;

  for s in select x from unnest(all_stats) x where x is distinct from v_first order by random() limit n loop
    v_affixes := v_affixes || jsonb_build_object('stat', s, 'roll', public._rand_int(lo, hi));
  end loop;

  insert into public.items (owner, template_id, rarity, affixes)
  values (p_owner, v_template.id, p_rarity, v_affixes)
  returning * into it;
  return it;
end $$;

create or replace function public._log(p_char uuid, p_text text)
returns void language sql as $$
  insert into public.activity_log (character_id, text) values (p_char, p_text);
$$;

-- Ações da Floresta: custo de energia, duração em segundos
create or replace function public._action_info(p_action text)
returns table(cost int, secs int, label text) language sql immutable as $$
  select t.cost, t.secs, t.label from (values
    ('cacar',    10, 45, 'Caçando criaturas'),
    ('madeira',   6, 20, 'Talhando madeira'),
    ('ervas',     6, 20, 'Colhendo ervas'),
    ('guardiao', 25, 90, 'Enfrentando o Guardião da Mata')
  ) as t(action, cost, secs, label)
  where t.action = p_action
$$;

-- ---------------------------------------------------------------------
-- Funções que o jogo chama (RPC)
-- ---------------------------------------------------------------------

create or replace function public.create_character(p_name text, p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_name text := btrim(p_name);
  starter text;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  if exists (select 1 from characters where id = uid) then raise exception 'Você já tem um herói.'; end if;
  if char_length(v_name) < 3 or char_length(v_name) > 20 then
    raise exception 'O nome precisa ter de 3 a 20 letras.';
  end if;
  if p_class not in ('cavaleiro','mago','arqueiro','assassino') then raise exception 'Classe inválida.'; end if;
  if exists (select 1 from characters where lower(name) = lower(v_name)) then
    raise exception 'Já existe um herói com esse nome.';
  end if;

  insert into characters (id, name, class) values (uid, v_name, p_class);

  -- Arma inicial da classe, já equipada
  starter := case p_class when 'cavaleiro' then 'espada_curta' when 'mago' then 'cajado_galho'
                          when 'arqueiro' then 'arco_freixo' else 'adaga_espinho' end;
  insert into items (owner, template_id, rarity, affixes, equipped_slot)
  values (uid, starter, 'basico',
          jsonb_build_array(jsonb_build_object('stat', (_class_stats(p_class))[1], 'roll', 5)), 'arma1');

  perform _log(uid, v_name || ' chegou ao Vale Central.');
  return get_state();
end $$;

create or replace function public.get_state()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c characters;
  v_items jsonb;
  v_exp jsonb;
  v_log jsonb;
  v_fights jsonb;
  v_duels jsonb;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  c := _regen(uid);
  if c is null then return jsonb_build_object('character', null, 'server_time', now()); end if;
  perform _expire_duels();

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'template_id', i.template_id, 'name', t.name, 'slot_type', t.slot_type,
           'icon', t.icon, 'base_power', t.base_power, 'weapon_class', t.class, 'rarity', i.rarity, 'affixes', i.affixes,
           'refine', i.refine, 'equipped_slot', i.equipped_slot, 'power', _item_power(i, c.class))
           order by i.created_at desc), '[]'::jsonb)
    into v_items
    from items i join item_templates t on t.id = i.template_id
   where i.owner = uid;

  select to_jsonb(e) || jsonb_build_object('ganked_by_name', g.name) into v_exp
    from expeditions e left join characters g on g.id = e.ganked_by
   where e.character_id = uid;

  -- Últimas lutas contra jogadores e desafios de Arena em aberto
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'kind', f.kind, 'attacker', f.attacker = uid, 'won', f.winner = uid,
           'other', o.name, 'other_class', o.class, 'at', f.created_at) order by f.created_at desc), '[]'::jsonb)
    into v_fights
    from (select * from pvp_fights where attacker = uid or defender = uid order by created_at desc limit 6) f
    join characters o on o.id = case when f.attacker = uid then f.defender else f.attacker end;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'mine', d.challenger = uid, 'stake', d.stake, 'at', d.created_at,
           'other', o.name, 'other_class', o.class, 'other_level', o.level) order by d.created_at desc), '[]'::jsonb)
    into v_duels
    from duels d
    join characters o on o.id = case when d.challenger = uid then d.target else d.challenger end
   where d.status = 'pendente' and (d.challenger = uid or d.target = uid);

  select coalesce(jsonb_agg(jsonb_build_object('text', l.text, 'at', l.created_at) order by l.created_at desc), '[]'::jsonb)
    into v_log
    from (select * from activity_log where character_id = uid order by created_at desc limit 8) l;

  return jsonb_build_object(
    'character', to_jsonb(c) || jsonb_build_object('xp_needed', _xp_needed(c.level), 'power', _character_power(c)),
    'items', v_items,
    'expedition', v_exp,
    'log', v_log,
    'pvp', jsonb_build_object('fights', v_fights, 'duels', v_duels),
    'server_time', now()
  );
end $$;

-- Começa uma ação. p_auto = true marca a expedição como farm automático (rende 25%).
create or replace function public._start_expedition(p_action text, p_posture text, p_auto boolean)
returns jsonb language plpgsql as $$
declare
  uid uuid := auth.uid();
  c characters;
  info record;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  c := _regen(uid);
  if c is null then raise exception 'Crie seu herói primeiro.'; end if;
  if p_posture not in ('oculto','exposto') then raise exception 'Postura inválida.'; end if;
  select * into info from _action_info(p_action);
  if not found then raise exception 'Ação desconhecida.'; end if;
  if exists (select 1 from expeditions where character_id = uid) then
    raise exception 'Você já está numa ação. Termine ela primeiro.';
  end if;
  if c.energy < info.cost then raise exception 'Energia insuficiente.'; end if;
  if p_action in ('cacar','guardiao') and c.hp < 20 then
    raise exception 'Você está ferido demais para lutar. Espere a vida recarregar.';
  end if;
  if p_action = 'guardiao' and c.level < 3 then
    raise exception 'O Guardião da Mata só aceita desafiantes de nível 3 ou mais.';
  end if;
  if (select count(*) from items where owner = uid and equipped_slot is null) >= 30
     and p_action in ('cacar','guardiao') then
    raise exception 'Sua mochila está cheia (30/30). Venda ou equipe algum item.';
  end if;

  update characters set energy = energy - info.cost where id = uid;
  insert into expeditions (character_id, action, posture, ends_at, auto)
  values (uid, p_action, p_posture, now() + make_interval(secs => info.secs), coalesce(p_auto, false));
  return get_state();
end $$;

create or replace function public.start_action(p_action text, p_posture text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return _start_expedition(p_action, p_posture, false);
end $$;

-- Mesma coisa, mas como farm automático (o navegador repete sozinho)
create or replace function public.start_auto(p_action text, p_posture text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return _start_expedition(p_action, p_posture, true);
end $$;

create or replace function public.claim_action()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c characters;
  e expeditions;
  v_rate numeric;
  v_xp int := 0;
  v_gold int := 0;
  v_dmg int := 0;
  v_power int;
  v_won boolean := true;
  v_monster text;
  v_mat text;
  v_qty int := 0;
  v_drop_chance numeric := 0;
  v_weights numeric[];
  v_new_items jsonb := '[]'::jsonb;
  it items;
  v_level_up boolean := false;
  v_msg text;
  st jsonb;
  v_sgold int := 0;
  v_sqty int := 0;
  v_sxp int := 0;
  v_thief text;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  c := _regen(uid);
  select * into e from expeditions where character_id = uid for update;
  if not found then raise exception 'Nenhuma ação em andamento.'; end if;
  if now() < e.ends_at then raise exception 'Ainda não terminou.'; end if;

  -- Rendimento: exposto 100%, oculto 50%, farm automático 25%
  v_rate := case when e.auto then 0.25 when e.posture = 'oculto' then 0.5 else 1.0 end;
  v_power := _character_power(c);

  if e.action = 'madeira' or e.action = 'ervas' then
    v_mat := e.action;
    v_qty := case e.action when 'madeira' then _rand_int(3, 6) else _rand_int(2, 4) end;
    v_xp := 10;
    v_drop_chance := 0.05;
    v_weights := array[70, 25, 5, 0, 0];
    if random() < 0.25 * v_rate then
      -- às vezes acha minério escondido
      c.materials := jsonb_set(c.materials, '{minerio}', to_jsonb(coalesce((c.materials->>'minerio')::int, 0) + 1));
    end if;
  elsif e.action = 'cacar' then
    v_monster := (array['Lobo Cinzento','Javali Selvagem','Aranha da Mata','Urso Jovem','Lince Sombrio'])[_rand_int(1,5)];
    v_dmg := round(_rand_int(14, 34) * 100.0 / (100 + v_power))::int;
    v_xp := 35;
    v_gold := _rand_int(15, 40);
    v_drop_chance := 0.6;
    v_weights := array[55, 30, 11, 3.5, 0.5];
  else -- guardiao
    v_monster := 'Guardião da Mata';
    v_dmg := round(_rand_int(45, 90) * 100.0 / (100 + v_power))::int;
    v_xp := 120;
    v_gold := _rand_int(80, 150);
    v_drop_chance := 1.0;
    v_weights := array[10, 40, 35, 12, 3];
  end if;

  -- Combate: se a vida acabaria, o herói foge ferido e não leva loot
  if v_dmg > 0 and c.hp - v_dmg <= 0 then
    v_won := false;
    v_dmg := c.hp - 1;
    v_xp := v_xp / 4;
    v_gold := 0;
    v_drop_chance := 0;
  end if;

  if v_rate < 1 then
    v_xp := greatest(1, round(v_xp * v_rate)::int);
    v_gold := round(v_gold * v_rate)::int;
    v_qty := case when v_qty > 0 then greatest(1, round(v_qty * v_rate)::int) else 0 end;
    v_drop_chance := v_drop_chance * v_rate;
  end if;

  -- Emboscada: o atacante leva parte do loot desta rodada (ouro e materiais vão para ele)
  if e.loot_cut > 0 and e.ganked_by is not null then
    v_sgold := round(v_gold * e.loot_cut)::int;
    v_sqty := round(v_qty * e.loot_cut)::int;
    v_sxp := round(v_xp * e.loot_cut)::int;
    v_gold := v_gold - v_sgold;
    v_qty := v_qty - v_sqty;
    v_xp := v_xp - v_sxp;
    v_drop_chance := v_drop_chance * (1 - e.loot_cut);
    select name into v_thief from characters where id = e.ganked_by;
    update characters
       set gold = gold + v_sgold,
           materials = case when v_mat is not null and v_sqty > 0
                         then jsonb_set(materials, array[v_mat], to_jsonb(coalesce((materials->>v_mat)::int, 0) + v_sqty))
                         else materials end
     where id = e.ganked_by;
    if v_sgold > 0 or v_sqty > 0 then
      perform _log(e.ganked_by, 'Saque da emboscada em ' || c.name || ' chegou: ' ||
        case when v_sgold > 0 then '+' || v_sgold || ' ouro' else '' end ||
        case when v_sgold > 0 and v_sqty > 0 then ', ' else '' end ||
        case when v_sqty > 0 then '+' || v_sqty || ' ' || v_mat else '' end || '.');
    end if;
  end if;

  if v_mat is not null then
    c.materials := jsonb_set(c.materials, array[v_mat], to_jsonb(coalesce((c.materials->>v_mat)::int, 0) + v_qty));
  end if;

  if v_drop_chance > 0 and random() < v_drop_chance then
    it := _grant_item(uid, _roll_rarity(v_weights));
    v_new_items := v_new_items || jsonb_build_array(it.id);
  end if;

  c.hp := c.hp - v_dmg;
  c.gold := c.gold + v_gold;
  c.xp := c.xp + v_xp;
  while c.xp >= _xp_needed(c.level) loop
    c.xp := c.xp - _xp_needed(c.level);
    c.level := c.level + 1;
    c.free_points := c.free_points + 5;
    c.hp_max := c.hp_max + 15;
    c.hp := c.hp_max;
    c.energy := 100;
    c.energy_updated_at := now();
    v_level_up := true;
  end loop;

  update characters set hp = c.hp, hp_max = c.hp_max, gold = c.gold, xp = c.xp, level = c.level,
         free_points = c.free_points, energy = c.energy, energy_updated_at = c.energy_updated_at,
         materials = c.materials
   where id = uid;
  delete from expeditions where character_id = uid;

  v_msg := case
    when e.action = 'madeira' then 'Talhou ' || v_qty || ' de madeira.'
    when e.action = 'ervas'   then 'Colheu ' || v_qty || ' ervas.'
    when v_won then 'Venceu ' || v_monster || ' (−' || v_dmg || ' vida, +' || v_gold || ' ouro).'
    else 'Fugiu ferido de ' || v_monster || '.'
  end;
  if v_thief is not null and (v_sgold > 0 or v_sqty > 0 or v_sxp > 0) then
    v_msg := v_msg || ' ' || v_thief || ' levou ' || round(e.loot_cut * 100) || '% da rodada.';
  end if;
  if e.auto then v_msg := '[Auto] ' || v_msg; end if;
  perform _log(uid, v_msg);
  if it.id is not null then
    perform _log(uid, 'Encontrou ' || (select name from item_templates where id = it.template_id) || ' (' ||
      case it.rarity when 'basico' then 'Básico' when 'intermediario' then 'Intermediário' when 'raro' then 'Raro'
                     when 'epico' then 'Épico' else 'Lendário' end || ').');
  end if;
  if v_level_up then perform _log(uid, 'Subiu para o nível ' || c.level || '! Energia cheia.'); end if;

  st := get_state();
  return st || jsonb_build_object('result', jsonb_build_object(
    'action', e.action, 'posture', e.posture, 'auto', e.auto, 'rate', v_rate, 'won', v_won, 'monster', v_monster, 'damage', v_dmg,
    'xp', v_xp, 'gold', v_gold, 'material', v_mat, 'qty', v_qty, 'new_items', v_new_items,
    'level_up', v_level_up, 'message', v_msg,
    'stolen', case when v_thief is null then null else jsonb_build_object(
      'by', v_thief, 'cut', e.loot_cut, 'gold', v_sgold, 'qty', v_sqty, 'xp', v_sxp) end));
end $$;

create or replace function public.equip_item(p_item uuid, p_slot text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_type text;
  v_wclass text;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select t.slot_type, t.class into v_type, v_wclass
    from items i join item_templates t on t.id = i.template_id
   where i.id = p_item and i.owner = uid;
  if not found then raise exception 'Item não encontrado.'; end if;
  if v_wclass is not null and v_wclass <> (select class from characters where id = uid) then
    raise exception 'Essa arma é de outra classe. Venda ou guarde para outro herói.';
  end if;

  if p_slot is null then
    p_slot := case when v_type = 'arma' then
                case when exists (select 1 from items where owner = uid and equipped_slot = 'arma1') then 'arma2' else 'arma1' end
              else v_type end;
  end if;
  if not ((v_type = 'arma' and p_slot in ('arma1','arma2')) or v_type = p_slot) then
    raise exception 'Esse item não serve nesse espaço.';
  end if;

  update items set equipped_slot = null where owner = uid and equipped_slot = p_slot;
  update items set equipped_slot = null where id = p_item;
  update items set equipped_slot = p_slot where id = p_item;
  return get_state();
end $$;

create or replace function public.unequip_item(p_slot text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  if (select count(*) from items where owner = uid and equipped_slot is null) >= 30 then
    raise exception 'Sua mochila está cheia.';
  end if;
  update items set equipped_slot = null where owner = uid and equipped_slot = p_slot;
  return get_state();
end $$;

create or replace function public.sell_item(p_item uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  it items;
  price int;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into it from items where id = p_item and owner = uid for update;
  if not found then raise exception 'Item não encontrado.'; end if;
  if it.equipped_slot is not null then raise exception 'Desequipe o item antes de vender.'; end if;
  price := case it.rarity when 'basico' then 5 when 'intermediario' then 15 when 'raro' then 40
                          when 'epico' then 120 else 400 end + it.refine * 10;
  delete from items where id = it.id;
  update characters set gold = gold + price where id = uid;
  perform _log(uid, 'Vendeu um item por ' || price || ' ouro.');
  return get_state();
end $$;

-- Distribui pontos livres; p_auto = true usa a proporção da classe (50/30/20)
create or replace function public.spend_points(p_a1 int, p_a2 int, p_a3 int, p_auto boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c characters;
  a1 int; a2 int; a3 int;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into c from characters where id = uid for update;
  if p_auto then
    a1 := round(c.free_points * 0.5); a2 := round(c.free_points * 0.3); a3 := c.free_points - a1 - a2;
  else
    a1 := greatest(p_a1, 0); a2 := greatest(p_a2, 0); a3 := greatest(p_a3, 0);
  end if;
  if a1 + a2 + a3 > c.free_points then raise exception 'Pontos insuficientes.'; end if;
  update characters set attr1 = attr1 + a1, attr2 = attr2 + a2, attr3 = attr3 + a3,
         free_points = free_points - (a1 + a2 + a3)
   where id = uid;
  return get_state();
end $$;

-- ---------------------------------------------------------------------
-- PvP (v1.0.3): emboscadas nos mapas, Arena de X1 e Linhagem
--   · Vale Central é zona segura. Nos mapas de farm o PvP é aberto.
--   · Exposto (e farm automático) pode ser emboscado; Oculto é imune.
--   · Quem vence a emboscada leva 30% do loot da rodada (40% se for Infâmia).
--   · Honra ganha bônus quando se defende ou vinga uma emboscada.
-- ---------------------------------------------------------------------

create or replace function public._pvp_rules()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'gank_cost', 8,          -- energia por emboscada
    'gank_min_hp', 20,       -- vida mínima para atacar
    'level_gap', 3,          -- diferença máxima de nível
    'cooldown_min', 15,      -- minutos até poder emboscar o mesmo jogador de novo
    'cut', 0.30,             -- parte do loot da rodada que vai para o atacante
    'cut_infamia', 0.40,
    'revenge_hours', 24,
    'arena_level', 10,
    'arena_max_stake', 10000
  )
$$;

-- Sobe XP e níveis (mesma regra da Floresta). Devolve true se subiu de nível.
create or replace function public._gain_xp(p_id uuid, p_xp int)
returns boolean language plpgsql as $$
declare
  c public.characters;
  up boolean := false;
begin
  select * into c from public.characters where id = p_id for update;
  c.xp := c.xp + greatest(p_xp, 0);
  while c.xp >= public._xp_needed(c.level) loop
    c.xp := c.xp - public._xp_needed(c.level);
    c.level := c.level + 1;
    c.free_points := c.free_points + 5;
    c.hp_max := c.hp_max + 15;
    c.hp := c.hp_max;
    c.energy := 100;
    c.energy_updated_at := now();
    up := true;
  end loop;
  update public.characters set xp = c.xp, level = c.level, free_points = c.free_points, hp_max = c.hp_max,
         hp = c.hp, energy = c.energy, energy_updated_at = c.energy_updated_at
   where id = p_id;
  if up then perform public._log(p_id, 'Subiu para o nível ' || c.level || '! Energia cheia.'); end if;
  return up;
end $$;

-- Luta por turnos entre dois heróis. Na emboscada (p_ambush) "a" golpeia primeiro;
-- na Arena quem começa é sorteado. Arqueiro sempre golpeia primeiro contra quem não é Arqueiro.
-- Dano de cada golpe = (6 + 0,3 × poder) × sorte (0,8–1,2) × classe.
--   Cavaleiro recebe 7% menos dano · Mago causa 10% a mais · Arqueiro +3%
--   Assassino tem 30% de chance de crítico (os outros 8%); crítico = ×1,6
-- Até 20 golpes; se ninguém cair, vence quem terminou com mais vida (em %). O perdedor fica com 1 de vida.
drop function if exists public._fight(public.characters, public.characters, int, int);
create or replace function public._fight(a public.characters, b public.characters, a_hp int, b_hp int, p_ambush boolean)
returns jsonb language plpgsql volatile as $$
declare
  pa int := public._character_power(a);
  pb int := public._character_power(b);
  a0 int := a_hp;
  b0 int := b_hp;
  turns jsonb := '[]'::jsonb;
  who text := 'a';
  atk_class text;
  def_class text;
  ap int;
  mult numeric;
  crit boolean;
  dmg int;
  i int := 0;
  w text;
begin
  if not p_ambush and random() < 0.5 then who := 'b'; end if;
  if b.class = 'arqueiro' and a.class <> 'arqueiro' then who := 'b';
  elsif a.class = 'arqueiro' and b.class <> 'arqueiro' then who := 'a'; end if;
  while a_hp > 0 and b_hp > 0 and i < 20 loop
    i := i + 1;
    if who = 'a' then atk_class := a.class; def_class := b.class; ap := pa;
    else atk_class := b.class; def_class := a.class; ap := pb; end if;
    mult := 0.8 + random() * 0.4;
    if atk_class = 'mago' then mult := mult * 1.10; elsif atk_class = 'arqueiro' then mult := mult * 1.03; end if;
    if def_class = 'cavaleiro' then mult := mult * 0.93; end if;
    crit := random() < case when atk_class = 'assassino' then 0.30 else 0.08 end;
    if crit then mult := mult * 1.6; end if;
    dmg := greatest(1, round((6 + ap * 0.3) * mult))::int;
    if who = 'a' then b_hp := greatest(0, b_hp - dmg); else a_hp := greatest(0, a_hp - dmg); end if;
    turns := turns || jsonb_build_object('by', who, 'dmg', dmg, 'crit', crit, 'a_hp', a_hp, 'b_hp', b_hp);
    who := case who when 'a' then 'b' else 'a' end;
  end loop;

  w := case when b_hp <= 0 then 'a' when a_hp <= 0 then 'b'
            when a_hp::numeric / greatest(1, a.hp_max) >= b_hp::numeric / greatest(1, b.hp_max) then 'a'
            else 'b' end;
  return jsonb_build_object(
    'winner', w,
    'a', jsonb_build_object('name', a.name, 'class', a.class, 'level', a.level, 'power', pa,
                            'hp_start', a0, 'hp_end', greatest(1, a_hp), 'hp_max', a.hp_max),
    'b', jsonb_build_object('name', b.name, 'class', b.class, 'level', b.level, 'power', pb,
                            'hp_start', b0, 'hp_end', greatest(1, b_hp), 'hp_max', b.hp_max),
    'turns', turns);
end $$;

-- Desafios de Arena com mais de 24 h sem resposta são cancelados e a aposta volta
create or replace function public._expire_duels()
returns void language plpgsql as $$
declare d public.duels;
begin
  for d in
    update public.duels set status = 'cancelado', resolved_at = now()
     where status = 'pendente' and created_at < now() - interval '24 hours'
    returning *
  loop
    update public.characters set gold = gold + d.stake where id = d.challenger;
  end loop;
end $$;

-- Vingança: o alvo te emboscou e venceu nas últimas 24 h, e você ainda não devolveu
create or replace function public._is_revenge(p_me uuid, p_target uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.pvp_fights f
     where f.kind = 'gank' and f.attacker = p_target and f.defender = p_me and f.winner = p_target
       and f.created_at > now() - make_interval(hours => (public._pvp_rules()->>'revenge_hours')::int)
       and not exists (
         select 1 from public.pvp_fights g
          where g.kind = 'gank' and g.attacker = p_me and g.defender = p_target and g.created_at > f.created_at))
$$;

-- Lista quem pode ser emboscado no mapa: jogadores Expostos (ou no automático)
-- no meio de uma ação, com até 3 níveis de diferença.
create or replace function public.pvp_targets(p_map text default 'floresta')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  me characters;
  r jsonb := _pvp_rules();
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into me from characters where id = uid;
  if not found then raise exception 'Crie seu herói primeiro.'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', t.id, 'name', t.name, 'class', t.class, 'level', t.level, 'power', _character_power(t),
             'lineage', t.lineage, 'action', e.action, 'auto', e.auto, 'ends_at', e.ends_at,
             'revenge', _is_revenge(uid, t.id),
             'cooldown_until', (select max(f.created_at) + make_interval(mins => (r->>'cooldown_min')::int)
                                  from pvp_fights f
                                 where f.kind = 'gank' and f.attacker = uid and f.defender = t.id
                                   and f.created_at > now() - make_interval(mins => (r->>'cooldown_min')::int)))
             order by abs(t.level - me.level), e.ends_at desc)
      from expeditions e
      join characters t on t.id = e.character_id
     where e.map = p_map
       and t.id <> uid
       and (e.posture = 'exposto' or e.auto)
       and e.ganked_by is null
       and e.ends_at > now() + interval '3 seconds'
       and abs(t.level - me.level) <= (r->>'level_gap')::int
  ), '[]'::jsonb);
end $$;

-- Emboscada (gank) num jogador exposto do mesmo mapa
create or replace function public.pvp_attack(p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r jsonb := _pvp_rules();
  c characters;
  t characters;
  my_exp expeditions;
  e expeditions;
  v_revenge boolean;
  v_cost int;
  f jsonb;
  v_won boolean;
  v_cut numeric := 0;
  v_xp int;
  v_bonus int := 0;
  v_def_bonus int := 0;
  v_lvl boolean;
  v_fight_id bigint;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  if p_target = uid then raise exception 'Você não pode atacar a si mesmo.'; end if;
  -- trava as duas linhas sempre na mesma ordem para não dar impasse entre dois ataques simultâneos
  if uid < p_target then c := _regen(uid); t := _regen(p_target);
  else t := _regen(p_target); c := _regen(uid); end if;
  if c is null then raise exception 'Crie seu herói primeiro.'; end if;
  if t is null then raise exception 'Esse jogador não existe mais.'; end if;

  select * into my_exp from expeditions where character_id = uid;
  if found and my_exp.posture = 'oculto' and not my_exp.auto then
    raise exception 'Você está Oculto. Termine a ação escondida antes de caçar jogadores.';
  end if;

  select * into e from expeditions where character_id = p_target for update;
  if not found or e.ends_at <= now() then
    raise exception '% já voltou para o Vale Central (zona segura).', t.name;
  end if;
  if e.posture = 'oculto' and not e.auto then raise exception '% está Oculto e não pode ser encontrado.', t.name; end if;
  if e.ganked_by is not null then raise exception '% já foi emboscado nesta rodada. Procure outro alvo.', t.name; end if;
  if abs(c.level - t.level) > (r->>'level_gap')::int then
    raise exception 'Só dá para emboscar jogadores com até % níveis de diferença.', r->>'level_gap';
  end if;
  if exists (select 1 from pvp_fights where kind = 'gank' and attacker = uid and defender = p_target
                and created_at > now() - make_interval(mins => (r->>'cooldown_min')::int)) then
    raise exception 'Você emboscou % há pouco. Espere % minutos para atacar de novo.', t.name, r->>'cooldown_min';
  end if;
  if c.hp < (r->>'gank_min_hp')::int then raise exception 'Você está ferido demais para lutar. Espere a vida recarregar.'; end if;

  v_revenge := _is_revenge(uid, p_target);
  v_cost := case when v_revenge then 0 else (r->>'gank_cost')::int end;
  if c.energy < v_cost then raise exception 'Energia insuficiente (precisa de %).', v_cost; end if;

  f := _fight(c, t, c.hp, t.hp, true);
  v_won := f->>'winner' = 'a';

  update characters set energy = energy - v_cost, hp = (f->'a'->>'hp_end')::int where id = uid;
  update characters set hp = (f->'b'->>'hp_end')::int where id = p_target;

  if v_won then
    v_cut := case when c.lineage = 'infamia' then (r->>'cut_infamia')::numeric else (r->>'cut')::numeric end;
    v_xp := 15 + 3 * t.level;
    if v_revenge then v_xp := v_xp * 2; end if;
    update expeditions set loot_cut = v_cut, ganked_by = uid where character_id = p_target;
    update characters set pvp_wins = pvp_wins + 1 where id = uid;
    update characters set pvp_losses = pvp_losses + 1 where id = p_target;
    if c.lineage = 'infamia' then
      v_bonus := 5 + 2 * t.level;
      update characters set infamy = infamy + 1, gold = gold + v_bonus where id = uid;
    elsif c.lineage = 'honra' and v_revenge then
      v_bonus := 20 + 3 * c.level;
      update characters set honor = honor + 2, gold = gold + v_bonus where id = uid;
    end if;
    perform _log(uid, 'Emboscou ' || t.name || ' na Floresta e venceu! O saque (' || round(v_cut * 100) ||
                      '% da rodada) chega quando a ação do alvo terminar.' ||
                      case when v_bonus > 0 then ' Bônus de ' || case c.lineage when 'infamia' then 'Infâmia' else 'Honra' end ||
                        ': +' || v_bonus || ' ouro.' else '' end);
    perform _log(p_target, c.name || ' te emboscou na Floresta e venceu. Vai levar ' || round(v_cut * 100) ||
                           '% do loot desta rodada. Você pode se vingar nas próximas 24 h.');
  else
    v_xp := 5;
    -- quem se defende fica imune pelo resto da rodada
    update expeditions set ganked_by = uid, loot_cut = 0 where character_id = p_target;
    update characters set pvp_losses = pvp_losses + 1 where id = uid;
    update characters set pvp_wins = pvp_wins + 1 where id = p_target;
    if t.lineage = 'honra' then
      v_def_bonus := 15 + 2 * t.level;
      update characters set honor = honor + 1, gold = gold + v_def_bonus where id = p_target;
    end if;
    perform _log(uid, 'Tentou emboscar ' || t.name || ' e foi repelido.');
    perform _log(p_target, 'Você repeliu a emboscada de ' || c.name || '!' ||
                           case when v_def_bonus > 0 then ' Bônus de Honra: +' || v_def_bonus || ' ouro.' else '' end);
    perform _gain_xp(p_target, 15 + 3 * c.level);
  end if;
  v_lvl := _gain_xp(uid, v_xp);

  insert into pvp_fights (kind, attacker, defender, winner, map, details)
  values ('gank', uid, p_target, case when v_won then uid else p_target end, e.map,
          f || jsonb_build_object('revenge', v_revenge, 'cut', v_cut))
  returning id into v_fight_id;

  return get_state() || jsonb_build_object('fight', f || jsonb_build_object(
    'id', v_fight_id, 'kind', 'gank', 'won', v_won, 'revenge', v_revenge, 'cut', v_cut,
    'xp', v_xp, 'gold', v_bonus, 'energy', v_cost, 'level_up', v_lvl,
    'lineage', c.lineage));
end $$;

-- Jurar Linhagem no nível 10 (escolha definitiva)
create or replace function public.swear_lineage(p_lineage text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c characters;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into c from characters where id = uid for update;
  if not found then raise exception 'Crie seu herói primeiro.'; end if;
  if c.level < 10 then raise exception 'A Linhagem só pode ser jurada no nível 10.'; end if;
  if c.lineage is not null then raise exception 'Você já jurou sua Linhagem.'; end if;
  if p_lineage not in ('honra','infamia') then raise exception 'Linhagem inválida.'; end if;
  update characters set lineage = p_lineage where id = uid;
  perform _log(uid, 'Jurou a Linhagem da ' || case p_lineage when 'honra' then 'Honra' else 'Infâmia' end || ' na Taverna.');
  return get_state();
end $$;

-- Arena de X1: desafiar alguém pelo nome, com aposta de ouro (0 = só ranking)
create or replace function public.arena_challenge(p_name text, p_stake int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r jsonb := _pvp_rules();
  c characters;
  t characters;
  v_stake int := greatest(coalesce(p_stake, 0), 0);
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into c from characters where id = uid for update;
  if not found then raise exception 'Crie seu herói primeiro.'; end if;
  if c.level < (r->>'arena_level')::int then raise exception 'A Arena abre no nível %.', r->>'arena_level'; end if;
  select * into t from characters where lower(name) = lower(btrim(p_name));
  if not found then raise exception 'Nenhum herói com esse nome.'; end if;
  if t.id = uid then raise exception 'Você não pode desafiar a si mesmo.'; end if;
  if t.level < (r->>'arena_level')::int then raise exception '% ainda não chegou ao nível % e não entra na Arena.', t.name, r->>'arena_level'; end if;
  if v_stake > (r->>'arena_max_stake')::int then raise exception 'A aposta máxima é % ouro.', r->>'arena_max_stake'; end if;
  if v_stake > c.gold then raise exception 'Você não tem ouro suficiente para essa aposta.'; end if;
  if exists (select 1 from duels where status = 'pendente'
               and ((challenger = uid and target = t.id) or (challenger = t.id and target = uid))) then
    raise exception 'Já existe um desafio em aberto entre vocês dois.';
  end if;
  if (select count(*) from duels where status = 'pendente' and challenger = uid) >= 5 then
    raise exception 'Você já tem 5 desafios esperando resposta.';
  end if;

  update characters set gold = gold - v_stake where id = uid;
  insert into duels (challenger, target, stake) values (uid, t.id, v_stake);
  perform _log(uid, 'Desafiou ' || t.name || ' para um X1 na Arena' ||
                    case when v_stake > 0 then ' valendo ' || v_stake || ' ouro.' else ' (só ranking).' end);
  perform _log(t.id, c.name || ' te desafiou para um X1 na Arena' ||
                     case when v_stake > 0 then ' valendo ' || v_stake || ' ouro.' else ' (só ranking).' end ||
                     ' Responda na Taverna.');
  return get_state();
end $$;

-- Aceitar ou recusar um desafio. Na Arena os dois lutam de vida cheia e ninguém sai ferido.
create or replace function public.arena_respond(p_duel bigint, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d duels;
  a characters;
  b characters;
  f jsonb;
  v_winner uuid;
  v_loser uuid;
  v_fight_id bigint;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into d from duels where id = p_duel and target = uid for update;
  if not found or d.status <> 'pendente' then raise exception 'Esse desafio não está mais valendo.'; end if;

  if not coalesce(p_accept, false) then
    update duels set status = 'recusado', resolved_at = now() where id = d.id;
    update characters set gold = gold + d.stake where id = d.challenger;
    perform _log(d.challenger, (select name from characters where id = uid) || ' recusou seu desafio na Arena. A aposta voltou.');
    return get_state();
  end if;

  if d.challenger < uid then
    select * into a from characters where id = d.challenger for update;
    select * into b from characters where id = uid for update;
  else
    select * into b from characters where id = uid for update;
    select * into a from characters where id = d.challenger for update;
  end if;
  if b.gold < d.stake then raise exception 'Você precisa de % ouro para cobrir a aposta.', d.stake; end if;

  f := _fight(a, b, a.hp_max, b.hp_max, false);
  v_winner := case when f->>'winner' = 'a' then a.id else b.id end;
  v_loser := case when v_winner = a.id then b.id else a.id end;

  update characters set gold = gold - d.stake where id = uid;
  update characters set gold = gold + d.stake * 2, arena_points = arena_points + 20, pvp_wins = pvp_wins + 1
   where id = v_winner;
  update characters set arena_points = greatest(0, arena_points - 10), pvp_losses = pvp_losses + 1
   where id = v_loser;

  insert into pvp_fights (kind, attacker, defender, winner, map, details)
  values ('arena', a.id, b.id, v_winner, 'arena', f || jsonb_build_object('stake', d.stake))
  returning id into v_fight_id;
  update duels set status = 'aceito', resolved_at = now(), fight_id = v_fight_id where id = d.id;

  perform _log(v_winner, 'Venceu o X1 na Arena contra ' || (select name from characters where id = v_loser) ||
                         case when d.stake > 0 then ' e levou ' || d.stake * 2 || ' ouro.' else '.' end || ' +20 pontos de Arena.');
  perform _log(v_loser, 'Perdeu o X1 na Arena para ' || (select name from characters where id = v_winner) || '. −10 pontos de Arena.');

  return get_state() || jsonb_build_object('fight', f || jsonb_build_object(
    'id', v_fight_id, 'kind', 'arena', 'won', v_winner = uid, 'me', 'b', 'stake', d.stake,
    'gold', case when v_winner = uid then d.stake * 2 else 0 end));
end $$;

-- Cancelar um desafio que você mandou (a aposta volta)
create or replace function public.arena_cancel(p_duel bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d duels;
begin
  if uid is null then raise exception 'Faça login primeiro.'; end if;
  select * into d from duels where id = p_duel and challenger = uid for update;
  if not found or d.status <> 'pendente' then raise exception 'Esse desafio não está mais valendo.'; end if;
  update duels set status = 'cancelado', resolved_at = now() where id = d.id;
  update characters set gold = gold + d.stake where id = uid;
  return get_state();
end $$;

-- Ranking da Arena (top 10)
create or replace function public.arena_ranking()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Faça login primeiro.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', name, 'class', class, 'level', level, 'lineage', lineage,
                                        'points', arena_points, 'wins', pvp_wins, 'losses', pvp_losses)
                     order by arena_points desc, pvp_wins desc, level desc)
      from (select * from characters where level >= (_pvp_rules()->>'arena_level')::int
             order by arena_points desc, pvp_wins desc, level desc limit 10) x
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Permissões: helpers internos fechados; RPCs só para quem fez login
-- ---------------------------------------------------------------------

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('_class_stats','_xp_needed','_rand_int','_affix_value','_item_power','_character_power',
                         '_regen','_roll_rarity','_grant_item','_log','_action_info','_start_expedition',
                         'create_character','get_state','start_action','start_auto','claim_action','equip_item',
                         'unequip_item','sell_item','spend_points',
                         '_pvp_rules','_gain_xp','_fight','_expire_duels','_is_revenge',
                         'pvp_targets','pvp_attack','swear_lineage','arena_challenge','arena_respond',
                         'arena_cancel','arena_ranking')
  loop
    execute format('revoke all on function %s from public', f.sig);
    begin execute format('revoke all on function %s from anon', f.sig); exception when undefined_object then null; end;
    if left(f.proname, 1) <> '_' then
      execute format('grant execute on function %s to authenticated', f.sig);
    else
      -- O Supabase dá acesso automático às funções novas; os helpers internos
      -- (ex.: _grant_item) não podem ser chamados pelo navegador, senão dá para trapacear.
      execute format('revoke all on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;
