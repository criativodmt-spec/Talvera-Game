"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowLeft,
  Backpack,
  Beer,
  Clock,
  Coins,
  EyeOff,
  Eye,
  FlaskConical,
  Hammer,
  Heart,
  House,
  LogOut,
  Map as MapIcon,
  Sparkles,
  Store,
  TreePine,
  Zap,
  Lock,
  Repeat,
  Square,
  Crosshair,
  Swords,
} from "lucide-react";
import { audio } from "@/lib/audio";
import { isConfigured, rpc, supabase } from "@/lib/supabase";
import {
  ACTIONS,
  CLASSES,
  ENERGY_TICK,
  FARM_RATE,
  HP_TICK,
  RARITY,
  STAT_LABEL,
  fmtTime,
  regen,
  title,
  BUILDINGS,
  type ActionId,
  type ActionResult,
  type BuildingId,
  type ClassId,
  type Fight,
  type GameState,
  PVP,
  type Posture,
} from "@/lib/game";
import { Icon } from "./Icon";
import Mochila from "./Mochila";
import { Diario } from "./Diario";
import { CacaModal, FightModal, PvpHistory, Taverna } from "./Pvp";
import { SoundButton } from "./Sound";
import { Bar, TopBar, type Live } from "./TopBar";

type Tab = "vale" | "mapa" | "floresta" | "perfil" | "mochila" | "taverna";

/** Farm automático: o navegador repete a ação, coleta e recomeça sozinho. */
export interface AutoFarm {
  action: ActionId;
  posture: Posture;
  cycles: number;
  xp: number;
  gold: number;
  items: number;
  last: string | null;
}
const AUTO_KEY = "talvera-auto-farm";

function resultSound(r: ActionResult | undefined) {
  if (!r) return;
  if (r.level_up) audio.play("levelup");
  else if (!r.won) audio.play("defeat");
  else if (r.new_items.length > 0) audio.play("item");
  else audio.play("coin");
}

export default function Game() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [state, setState] = useState<GameState | null>(null);
  const [tab, setTab] = useState<Tab>("vale");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [skew, setSkew] = useState(0); // diferença entre o relógio do servidor e o do navegador
  const [auto, setAutoState] = useState<AutoFarm | null>(null);
  const [building, setBuilding] = useState<BuildingId | null>(null);
  const [fight, setFight] = useState<Fight | null>(null);
  const autoBusy = useRef(false);

  const setAuto = useCallback((a: AutoFarm | null) => {
    setAutoState(a);
    try {
      if (a) localStorage.setItem(AUTO_KEY, JSON.stringify(a));
      else localStorage.removeItem(AUTO_KEY);
    } catch {}
  }, []);

  // Som: libera no primeiro toque e retoma o farm automático se estava ligado
  useEffect(() => {
    audio.install();
    try {
      const raw = localStorage.getItem(AUTO_KEY);
      if (raw) setAutoState(JSON.parse(raw));
    } catch {}
  }, []);

  // Música do Vale (animada) e dos mapas de caça (rápida e dramática)
  useEffect(() => {
    audio.setTheme(tab === "floresta" ? "floresta" : "vale");
  }, [tab]);

  // Relógio da tela (barras de energia/vida e contagem da expedição)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const apply = useCallback((s: GameState) => {
    setState(s);
    setSkew(new Date(s.server_time).getTime() - Date.now());
  }, []);

  const call = useCallback(
    async (fn: string, args: Record<string, unknown> = {}) => {
      setBusy(true);
      setError(null);
      try {
        const s = await rpc(fn, args);
        apply(s);
        return s;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [apply],
  );

  useEffect(() => {
    if (session) call("get_state");
    else {
      setState(null);
      setAutoState(null);
    }
  }, [session, call]);

  // Laço do farm automático (roda a cada segundo junto com o relógio)
  useEffect(() => {
    if (!auto || !state?.character || busy || autoBusy.current) return;
    const c = state.character;
    const exp = state.expedition;
    const serverNow = now + skew;
    if (exp) {
      if (new Date(exp.ends_at).getTime() + 800 > serverNow) return;
      autoBusy.current = true;
      call("claim_action").then((s) => {
        autoBusy.current = false;
        const r = s?.result;
        if (!s) return setAuto(null);
        if (!r) return;
        resultSound(r);
        setAuto({
          ...auto,
          cycles: auto.cycles + 1,
          xp: auto.xp + r.xp,
          gold: auto.gold + r.gold,
          items: auto.items + r.new_items.length,
          last: r.message + (r.new_items.length ? " + item novo!" : "") + (r.level_up ? " Subiu de nível!" : ""),
        });
      });
      return;
    }
    const info = ACTIONS.find((a) => a.id === auto.action)!;
    const energy = regen(c.energy, 100, c.energy_updated_at, ENERGY_TICK, serverNow).value;
    const hp = regen(c.hp, c.hp_max, c.hp_updated_at, HP_TICK, serverNow).value;
    if (energy < info.cost) return; // espera a energia recarregar
    if ((auto.action === "cacar" || auto.action === "guardiao") && hp < 20) return; // espera a vida
    autoBusy.current = true;
    call("start_auto", { p_action: auto.action, p_posture: auto.posture }).then((s) => {
      autoBusy.current = false;
      if (!s) setAuto(null); // erro (ex.: mochila cheia): para o automático e mostra o aviso
    });
  }, [auto, state, busy, now, skew, call, setAuto]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4500);
    return () => clearTimeout(t);
  }, [error]);

  if (!isConfigured) return <NotConfigured />;
  if (!authReady) return <Splash />;
  if (!session) return <Login />;
  if (!state) return <Splash />;

  const toast = error ? <div className="toast fade-in">{error}</div> : null;

  if (!state.character) {
    return (
      <>
        {toast}
        <CreateHero busy={busy} onCreate={(name, cls) => call("create_character", { p_name: name, p_class: cls })} />
      </>
    );
  }

  const serverNow = now + skew;
  const c = state.character;
  const energy = regen(c.energy, 100, c.energy_updated_at, ENERGY_TICK, serverNow);
  const hp = regen(c.hp, c.hp_max, c.hp_updated_at, HP_TICK, serverNow);
  const live = { energy, hp };

  return (
    <div className="app">
      {toast}
      {tab === "vale" && (
        <Vale
          state={state}
          live={live}
          go={setTab}
          info={(b) => (b === "taverna" && c.level >= BUILDINGS.taverna.level ? setTab("taverna") : setBuilding(b))}
        />
      )}
      {tab === "taverna" && (
        <Taverna
          state={state}
          live={live}
          busy={busy}
          back={() => setTab("vale")}
          swear={(l) => call("swear_lineage", { p_lineage: l })}
          challenge={(name, stake) => call("arena_challenge", { p_name: name, p_stake: stake })}
          respond={async (id, accept) => {
            const s = await call("arena_respond", { p_duel: id, p_accept: accept });
            if (s?.fight) setFight(s.fight);
          }}
          cancel={(id) => call("arena_cancel", { p_duel: id })}
        />
      )}
      {tab === "mapa" && <Mapa state={state} live={live} go={setTab} />}
      {tab === "floresta" && (
        <Floresta
          state={state}
          live={live}
          serverNow={serverNow}
          busy={busy}
          go={setTab}
          start={(a, p) => {
            audio.play("start");
            call("start_action", { p_action: a, p_posture: p });
          }}
          claim={async () => {
            const s = await call("claim_action");
            resultSound(s?.result);
            return s;
          }}
          auto={auto}
          startAuto={(a, p) => {
            audio.play("auto_on");
            setAuto({ action: a, posture: p, cycles: 0, xp: 0, gold: 0, items: 0, last: null });
          }}
          stopAuto={() => {
            audio.play("auto_off");
            setAuto(null);
          }}
          attack={async (id) => {
            const s = await call("pvp_attack", { p_target: id });
            if (s?.fight) setFight(s.fight);
            return !!s;
          }}
        />
      )}
      {tab === "mochila" && (
        <Mochila
          state={state}
          live={live}
          busy={busy}
          back={() => setTab("vale")}
          equip={(id, slot) => call("equip_item", { p_item: id, p_slot: slot })}
          unequip={(slot) => call("unequip_item", { p_slot: slot })}
          sell={(id) => call("sell_item", { p_item: id })}
        />
      )}
      {tab === "perfil" && (
        <Perfil
          state={state}
          live={live}
          busy={busy}
          back={() => setTab("vale")}
          spend={(a1, a2, a3, auto) => call("spend_points", { p_a1: a1, p_a2: a2, p_a3: a3, p_auto: auto })}
        />
      )}
      {fight && <FightModal fight={fight} close={() => setFight(null)} />}
      <TabBar tab={tab} go={setTab} feira={() => setBuilding("feira")} />
      {building && <BuildingInfo id={building} level={c.level} close={() => setBuilding(null)} />}
    </div>
  );
}


/* ------------------------------------------------------------------ */

function NotConfigured() {
  return (
    <div className="app">
      <div className="screen" style={{ justifyContent: "center" }}>
        <div className="display h1">Talvera</div>
        <div className="card muted">
          O jogo ainda não está ligado ao banco de dados. Preencha <b>NEXT_PUBLIC_SUPABASE_URL</b> e{" "}
          <b>NEXT_PUBLIC_SUPABASE_ANON_KEY</b> nas variáveis de ambiente (veja o README).
        </div>
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div className="app">
      <div className="screen" style={{ justifyContent: "center", alignItems: "center" }}>
        <div className="display h1">Talvera</div>
        <div className="caps">as crônicas de Cordhan</div>
      </div>
    </div>
  );
}

function Login() {
  const [mode, setMode] = useState<"entrar" | "criar">("criar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchTo(m: "entrar" | "criar") {
    setMode(m);
    setMsg(null);
    setPassword2("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "criar" && password !== password2) {
      setMsg("As duas senhas não são iguais.");
      return;
    }
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    const res =
      mode === "criar"
        ? await sb.auth.signUp({ email, password })
        : await sb.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (res.error) {
      const m = res.error.message;
      setMsg(
        m.includes("Invalid login") ? "Email ou senha incorretos." :
        m.includes("already registered") ? "Esse email já tem conta. Use a aba Entrar." :
        m.includes("Password should") ? "A senha precisa ter pelo menos 6 caracteres." :
        m.includes("Signups not allowed") ? "Os cadastros estão fechados no momento. Tente mais tarde." :
        m.includes("Email not confirmed") ? "Confirme seu email pelo link que enviamos antes de entrar." :
        m,
      );
    } else if (mode === "criar" && !res.data.session) {
      setMsg("Conta criada! Confirme pelo link que enviamos ao seu email e depois use a aba Entrar.");
      setMode("entrar");
    }
  }

  return (
    <div className="app">
      <form className="screen fade-in" style={{ justifyContent: "center" }} onSubmit={submit}>
        <div>
          <div className="caps" style={{ color: "var(--vale)" }}>as crônicas de Cordhan</div>
          <div className="display" style={{ fontSize: 72, color: "var(--cream)" }}>Talvera</div>
          <p className="muted">Escolha sua vocação, explore a Floresta Sussurrante e forje sua lenda.</p>
        </div>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "entrar"} className={mode === "entrar" ? "on" : ""} onClick={() => switchTo("entrar")}>
            Entrar
          </button>
          <button type="button" role="tab" aria-selected={mode === "criar"} className={mode === "criar" ? "on" : ""} onClick={() => switchTo("criar")}>
            Criar conta
          </button>
        </div>
        <div className="field">
          <label className="caps">Email</label>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label className="caps">Senha</label>
          <input
            className="input"
            type="password"
            autoComplete={mode === "criar" ? "new-password" : "current-password"}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {mode === "criar" && (
          <div className="field">
            <label className="caps">Confirmar senha</label>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
            />
          </div>
        )}
        {msg && <div className="card small" style={{ color: "var(--cream)" }}>{msg}</div>}
        <button className="btn" disabled={busy}>{busy ? "Aguarde…" : mode === "criar" ? "Criar conta e começar" : "Entrar"}</button>
      </form>
    </div>
  );
}

function CreateHero({ busy, onCreate }: { busy: boolean; onCreate: (name: string, cls: ClassId) => void }) {
  const [cls, setCls] = useState<ClassId>("cavaleiro");
  const [name, setName] = useState("");
  return (
    <div className="app">
      <div className="screen fade-in">
        <div className="display h1" style={{ marginTop: 18 }}>Escolha sua vocação</div>
        <p className="muted" style={{ margin: 0 }}>
          A classe define seus 3 atributos nativos. A Linhagem (Honra ou Infâmia) é jurada no nível 10.
        </p>
        {(Object.keys(CLASSES) as ClassId[]).map((id) => {
          const k = CLASSES[id];
          const sel = id === cls;
          return (
            <button key={id} className={`card classcard ${sel ? "sel" : ""}`} onClick={() => setCls(id)}>
              <div className="icon-box" style={{ background: sel ? "#3d4524" : "var(--bg-surface-2)", color: sel ? "var(--vale)" : "var(--text-2)" }}>
                <Icon name={k.icon} />
              </div>
              <div>
                <div className="display h2">{k.name}</div>
                <div className="small" style={{ color: "var(--text-2)", marginTop: 2 }}>{k.role}</div>
                <div className="small" style={{ color: sel ? "var(--vale)" : "var(--muted)", marginTop: 4 }}>
                  {k.stats.map((s) => STAT_LABEL[s]).join(" · ")}
                </div>
              </div>
            </button>
          );
        })}
        <div className="card" style={{ marginTop: "auto" }}>
          <div className="caps">Nome do herói</div>
          <input
            className="input"
            style={{ border: "none", padding: "6px 0 0", background: "transparent", fontSize: 18 }}
            placeholder="Sir Guerreiro"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button className="btn" disabled={busy || name.trim().length < 3} onClick={() => onCreate(name.trim(), cls)}>
          Jurar como {CLASSES[cls].name}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function BuildingInfo({ id, level, close }: { id: BuildingId; level: number; close: () => void }) {
  const b = BUILDINGS[id];
  const ready = level >= b.level;
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <div className="display h2">{b.name}</div>
          <span className="tag" style={{ background: ready ? "#3d4524" : "#3a2c14", color: ready ? "var(--vale)" : "var(--xp)" }}>
            Libera no nível {b.level}
          </span>
        </div>
        <div className="muted">{b.detail}</div>
        <div className="card small" style={{ color: ready ? "var(--vale)" : "var(--text-2)" }}>
          {ready
            ? `Você já está no nível ${level}! ${b.name} chega numa próxima atualização do jogo. Fique de olho no sino do Diário.`
            : `Você está no nível ${level}. Faltam ${b.level - level} ${b.level - level === 1 ? "nível" : "níveis"} para entrar. Cace na Floresta Sussurrante para subir.`}
        </div>
        <div className="caps">Próximas liberações</div>
        <ul className="log">
          {(Object.keys(BUILDINGS) as BuildingId[])
            .sort((a, z) => BUILDINGS[a].level - BUILDINGS[z].level)
            .map((k) => (
              <li key={k} className="row between">
                <span style={{ color: k === id ? "var(--text)" : undefined }}>{BUILDINGS[k].name}</span>
                <b style={{ color: level >= BUILDINGS[k].level ? "var(--vale)" : "var(--text-2)" }}>Nv. {BUILDINGS[k].level}</b>
              </li>
            ))}
        </ul>
        <button className="btn small" onClick={close}>Entendi</button>
      </div>
    </div>
  );
}

function TabBar({ tab, go, feira }: { tab: Tab; go: (t: Tab) => void; feira: () => void }) {
  const items: { id: Tab | "feira"; label: string; icon: React.ReactNode }[] = [
    { id: "vale", label: "Vale", icon: <House size={22} /> },
    { id: "mapa", label: "Mapa", icon: <MapIcon size={22} /> },
    { id: "perfil", label: "Atributos", icon: <Sparkles size={22} /> },
    { id: "mochila", label: "Mochila", icon: <Backpack size={22} /> },
    { id: "feira", label: "Feira", icon: <Store size={22} /> },
  ];
  return (
    <nav className="tabbar">
      {items.map((it) => {
        const on = it.id === tab || (it.id === "mapa" && tab === "floresta");
        return (
          <button
            key={it.id}
            className={`tab ${on ? "on" : ""}`}
            onClick={() => {
              audio.play("click");
              if (it.id === "feira") feira();
              else go(it.id);
            }}
            title={it.id === "feira" ? `Libera no nível ${BUILDINGS.feira.level}` : undefined}
          >
            {it.id === "feira" && <span className="dot">!</span>}
            {it.icon}
            {it.label}
          </button>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ */

function Vale({ state, live, go, info }: { state: GameState; live: Live; go: (t: Tab) => void; info: (b: BuildingId) => void }) {
  const c = state.character!;
  const exp = state.expedition;
  const npcs: { id: BuildingId; icon: React.ReactNode; bg: string; fg: string }[] = [
    { id: "ferreiro", icon: <Hammer size={22} />, bg: "#3a2e1c", fg: "#e0a15a" },
    { id: "alquimia", icon: <FlaskConical size={22} />, bg: "#173431", fg: "#2fb59a" },
    { id: "taverna", icon: <Beer size={22} />, bg: "#3a321a", fg: "#e0b84b" },
    { id: "artesao", icon: <Hammer size={22} />, bg: "#2c2f22", fg: "#9aaf55" },
  ];
  return (
    <div className="screen fade-in">
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row">
          <div className="hero-avatar"><Icon name={CLASSES[c.class].icon} size={26} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{c.name}</div>
            <div className="small" style={{ color: "var(--honra)" }}>{CLASSES[c.class].name} · {title(c.level, c.lineage)}</div>
          </div>
          <SoundButton />
          <button className="back" style={{ width: 34, height: 34, flexShrink: 0 }} onClick={() => supabase().auth.signOut()} aria-label="Sair" title="Sair"><LogOut size={16} /></button>
          <div className="gold"><Coins size={18} color="var(--xp)" />{c.gold.toLocaleString("pt-BR")}</div>
        </div>
        <div className="row between small"><span className="row" style={{ gap: 6 }}><Heart size={14} color="var(--hp)" />Vida</span><b>{live.hp.value}/{c.hp_max}</b></div>
        <Bar value={live.hp.value} max={c.hp_max} color="var(--hp)" track="var(--hp-track)" />
        <div className="row between small">
          <span className="row" style={{ gap: 6 }}><Zap size={14} color="var(--energy)" />Energia</span>
          <span>
            {live.energy.nextIn > 0 && <span style={{ color: "var(--muted)", marginRight: 8 }}>+1 em {fmtTime(live.energy.nextIn)}</span>}
            <b>{live.energy.value}/100</b>
          </span>
        </div>
        <Bar value={live.energy.value} max={100} color="var(--energy)" track="var(--energy-track)" />
      </div>

      <div className="zone">
        <div className="icon-box" style={{ background: "#9aaf55", color: "#1b1f0c" }}><House size={24} /></div>
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="caps" style={{ color: "#d6deb0" }}>Você está em</span>
            <span className="tag" style={{ background: "#4b5a28", color: "#cfe08a" }}>Zona segura</span>
          </div>
          <div className="display" style={{ fontSize: 40, color: "var(--vale)" }}>Vale Central</div>
        </div>
      </div>

      {exp && (
        <button className="card progress-card row" style={{ color: "var(--text)", textAlign: "left" }} onClick={() => go("floresta")}>
          <Clock size={18} color="var(--xp)" />
          <span style={{ flex: 1 }}>
            {exp.auto ? "Farm automático: " : ""}{ACTIONS.find((a) => a.id === exp.action)?.name} na Floresta
            {!!exp.loot_cut && exp.ganked_by_name && (
              <span className="small" style={{ display: "block", color: "#ff8f86" }}>Emboscado por {exp.ganked_by_name}</span>
            )}
          </span>
          <span className="small" style={{ color: "var(--xp)" }}>ver →</span>
        </button>
      )}

      <div className="grid2">
        {npcs.map((n) => {
          const b = BUILDINGS[n.id];
          const ready = c.level >= b.level;
          return (
            <button key={n.id} className="card npc" onClick={() => { audio.play("click"); info(n.id); }} aria-label={`${b.name}: libera no nível ${b.level}`}>
              <span className={`balloon ${ready ? "ready" : ""}`}>
                {n.id === "taverna" && ready && (state.pvp?.duels ?? []).some((d) => !d.mine) ? (state.pvp?.duels ?? []).filter((d) => !d.mine).length : "!"}
              </span>
              <span className="tag soon" style={{ background: ready ? "#3d4524" : "#2c2c2c", color: ready ? "var(--vale)" : "var(--muted)" }}>
                Nv. {b.level}
              </span>
              <div className="icon-box" style={{ background: n.bg, color: n.fg, opacity: 0.8 }}>{n.icon}</div>
              <div className="display" style={{ fontSize: 24 }}>{b.name}</div>
              <div className="small" style={{ color: "var(--text-2)" }}>{b.desc}</div>
            </button>
          );
        })}
      </div>

      <Diario log={state.log} />

      <div className="row">
        <div style={{ width: 34, height: 34, transform: "rotate(45deg)", background: "var(--xp)", borderRadius: 6, display: "grid", placeItems: "center", flexShrink: 0 }}>
          <span className="display" style={{ transform: "rotate(-45deg)", color: "#2a1c05", fontSize: 22 }}>{c.level}</span>
        </div>
        <div style={{ flex: 1 }}>
          <div className="row between small" style={{ marginBottom: 4 }}><span>Experiência</span><b>{c.xp}/{c.xp_needed}</b></div>
          <Bar value={c.xp} max={c.xp_needed} color="var(--xp)" track="#3a2c14" />
        </div>
      </div>
      {c.free_points > 0 && (
        <button className="btn small" onClick={() => go("perfil")}>{c.free_points} pontos para distribuir</button>
      )}
    </div>
  );
}

function Mapa({ state, live, go }: { state: GameState; live: Live; go: (t: Tab) => void }) {
  const zones = [
    { name: "Floresta Sussurrante", desc: "Nv. 1–20 · madeira, ervas, criaturas · PvP aberto", open: true },
    { name: "Ponte de Gorvak", desc: "Mega-boss do Nv. 10", open: false },
    { name: "Planícies", desc: "Nv. 11–20", open: false },
    { name: "Pedreiras de Ferro", desc: "Nv. 21–30", open: false },
    { name: "Minas Profundas", desc: "Nv. 31–50", open: false },
  ];
  return (
    <div className="screen fade-in">
      <TopBar name="Mapa" back={() => go("vale")} state={state} live={live} />
      <p className="muted" style={{ margin: 0 }}>
        Cordhan se abre conforme você avança. Neste protótipo, a Floresta Sussurrante está liberada.
        Fora do Vale Central o PvP é aberto: quem farma Exposto pode ser emboscado por outros jogadores.
      </p>
      {zones.map((z) => (
        <button
          key={z.name}
          className="card action"
          disabled={!z.open}
          onClick={() => z.open && go("floresta")}
          style={z.open ? { borderColor: "#2c6b5d", background: "#152623" } : undefined}
        >
          <div className="icon-box" style={{ background: z.open ? "#12302a" : "var(--bg-surface-2)", color: z.open ? "var(--forest)" : "var(--muted)" }}>
            {z.open ? <TreePine size={22} /> : <Lock size={20} />}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{z.name}</div>
            <div className="small" style={{ color: "var(--text-2)" }}>{z.desc}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

function Floresta({
  state, live, serverNow, busy, go, start, claim, auto, startAuto, stopAuto, attack,
}: {
  state: GameState; live: Live; serverNow: number; busy: boolean; go: (t: Tab) => void;
  start: (a: ActionId, p: Posture) => void; claim: () => Promise<GameState | null>;
  auto: AutoFarm | null; startAuto: (a: ActionId, p: Posture) => void; stopAuto: () => void;
  attack: (id: string) => Promise<boolean>;
}) {
  const [hunting, setHunting] = useState(false);
  const [posture, setPosture] = useState<Posture>(auto?.posture ?? "exposto");
  const [autoArmed, setAutoArmed] = useState(false);
  const [result, setResult] = useState<GameState["result"] | null>(null);
  const c = state.character!;
  const exp = state.expedition;
  const total = exp ? (new Date(exp.ends_at).getTime() - new Date(exp.started_at).getTime()) / 1000 : 0;
  const left = exp ? (new Date(exp.ends_at).getTime() - serverNow) / 1000 : 0;
  const done = exp && left <= 0;
  const running = !!exp && !done;
  const newItems = useMemo(
    () => (result ? state.items.filter((i) => result.new_items.includes(i.id)) : []),
    [result, state.items],
  );

  // Sons da ação em andamento: golpes da classe, machado, folhas…
  const expAction = exp?.action;
  useEffect(() => {
    if (!running || !expAction) return;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      audio.actionTick(expAction, c.class);
      t = setTimeout(tick, 1500 + Math.random() * 1800);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [running, expAction, c.class]);

  const autoInfo = auto ? ACTIONS.find((a) => a.id === auto.action)! : null;
  let autoStatus = "";
  if (auto && autoInfo) {
    if (exp) autoStatus = done ? "Coletando recompensa…" : `${autoInfo.name} · ${fmtTime(left)}`;
    else if (live.energy.value < autoInfo.cost) autoStatus = `Esperando energia (${live.energy.value}/${autoInfo.cost}, +1 em ${fmtTime(live.energy.nextIn)})`;
    else if ((auto.action === "cacar" || auto.action === "guardiao") && live.hp.value < 20) autoStatus = "Esperando a vida recarregar para lutar";
    else autoStatus = "Começando a próxima rodada…";
  }

  return (
    <div className="screen fade-in">
      <TopBar name="Floresta" back={() => go("mapa")} state={state} live={live} />
      <div className="forest-head">
        <div className="row between">
          <div className="row" style={{ gap: 8 }}>
            <TreePine size={22} color="var(--forest)" />
            <span className="display" style={{ fontSize: 24 }}>Floresta Sussurrante</span>
          </div>
          <span className="tag" style={{ background: "#3a1416", color: "#ff8f86", border: "1px solid #6b2328" }}>
            PvP aberto
          </span>
        </div>
        <div className="caps" style={{ margin: "12px 0 8px" }}>Postura</div>
        <div className="row">
          <button className={`posture ${posture === "oculto" ? "on" : ""}`} onClick={() => setPosture("oculto")} disabled={!!exp || !!auto}>
            <div className="row" style={{ gap: 6, fontWeight: 700 }}><EyeOff size={16} />Oculto</div>
            <div className="small" style={{ color: "var(--text-2)" }}>Rende {FARM_RATE.oculto * 100}% · imune a gank</div>
          </button>
          <button className={`posture ${posture === "exposto" ? "on" : ""}`} onClick={() => setPosture("exposto")} disabled={!!exp || !!auto}>
            <div className="row" style={{ gap: 6, fontWeight: 700 }}><Eye size={16} />Exposto</div>
            <div className="small" style={{ color: "var(--text-2)" }}>Rende {FARM_RATE.exposto * 100}% · pode levar gank</div>
          </button>
        </div>
      </div>

      {exp && (
        <div className="card progress-card fade-in">
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="row" style={{ gap: 8, fontWeight: 700 }}>
              <Clock size={18} color="var(--xp)" />
              {ACTIONS.find((a) => a.id === exp.action)?.name} ({exp.auto ? "automático" : exp.posture})
            </div>
            <b style={{ color: "var(--xp)" }}>{done ? "pronto!" : fmtTime(left)}</b>
          </div>
          <Bar value={total - Math.max(0, left)} max={total} color="var(--xp)" track="#3a2c14" />
          {!!exp.loot_cut && exp.ganked_by_name && (
            <div className="small" style={{ color: "#ff8f86", marginTop: 8 }}>
              {exp.ganked_by_name} te emboscou e vai levar {Math.round(exp.loot_cut * 100)}% desta rodada. Vingue-se em “Caçar jogadores”.
            </div>
          )}
          {!exp.loot_cut && exp.ganked_by && (
            <div className="small" style={{ color: "var(--vale)", marginTop: 8 }}>Você repeliu uma emboscada. Está protegido até o fim da rodada.</div>
          )}
          {done && auto ? (
            <div className="small" style={{ color: "var(--vale)", marginTop: 8 }}>O farm automático vai coletar sozinho.</div>
          ) : done ? (
            <button
              className="btn"
              style={{ marginTop: 12 }}
              disabled={busy}
              onClick={async () => {
                const s = await claim();
                if (s?.result) setResult(s.result);
              }}
            >
              Coletar recompensa
            </button>
          ) : (
            <div className="small" style={{ color: "var(--muted)", marginTop: 8 }}>
              {auto
                ? "Quando terminar, o farm automático coleta e recomeça sozinho."
                : "Você pode fechar o jogo; a ação continua no servidor."}
            </div>
          )}
        </div>
      )}

      {auto && autoInfo ? (
        <div className="card auto-card running fade-in" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row between">
            <div className="row" style={{ gap: 8, fontWeight: 700 }}>
              <Repeat size={18} color="var(--vale)" className="spin" />
              Farm automático ligado
            </div>
            <span className="tag" style={{ background: "#3d4524", color: "var(--vale)" }}>Rende {FARM_RATE.auto * 100}%</span>
          </div>
          <div className="small" style={{ color: "var(--text-2)" }}>{autoStatus}</div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className="tag" style={{ background: "#2c2c2c", color: "var(--text)" }}>{auto.cycles} rodadas</span>
            <span className="tag" style={{ background: "#3a2c14", color: "var(--xp)" }}>+{auto.xp} XP</span>
            <span className="tag" style={{ background: "#3a2c14", color: "var(--honra)" }}>+{auto.gold} ouro</span>
            <span className="tag" style={{ background: "#2a2440", color: "#b9a8ff" }}>{auto.items} itens</span>
          </div>
          {auto.last && <div className="small" style={{ color: "var(--muted)" }}>Última: {auto.last}</div>}
          <button className="btn danger small" onClick={stopAuto}>
            <span className="row" style={{ gap: 6, justifyContent: "center" }}><Square size={14} />Parar farm automático</span>
          </button>
          <div className="small" style={{ color: "var(--muted)" }}>Deixe o jogo aberto (pode ser em outra aba do Talvera). Os itens vão direto para a mochila.</div>
        </div>
      ) : (
        <div className={`card auto-card ${autoArmed ? "running" : ""}`} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="row between">
            <div className="row" style={{ gap: 8, fontWeight: 700 }}>
              <Repeat size={18} color="var(--vale)" />
              Farm automático
            </div>
            <button
              className={`switch ${autoArmed ? "on" : ""}`}
              role="switch"
              aria-checked={autoArmed}
              aria-label="Farm automático"
              onClick={() => { audio.play("click"); setAutoArmed(!autoArmed); }}
            >
              <span />
            </button>
          </div>
          <div className="small" style={{ color: "var(--text-2)" }}>
            {autoArmed
              ? "Agora escolha uma ação abaixo: o herói repete sozinho, coleta a recompensa e guarda na mochila."
              : `Rende ${FARM_RATE.auto * 100}%. O herói farma sozinho em loop enquanto o jogo estiver aberto. Conta como Exposto (pode levar gank).`}
          </div>
        </div>
      )}

      <button className="card action" style={{ borderColor: "#6b2328", background: "#1f1213" }} disabled={busy} onClick={() => { audio.play("click"); setHunting(true); }}>
        <div className="icon-box" style={{ background: "#3a1416", color: "#ff8f86" }}><Crosshair size={22} /></div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Caçar jogadores</div>
          <div className="small" style={{ color: "var(--text-2)" }}>
            Embosque quem está Exposto aqui (até {PVP.levelGap} níveis de diferença) e leve {PVP.cut * 100}% do loot da rodada
          </div>
        </div>
        <div className="cost"><Zap size={14} />{PVP.gankCost}</div>
      </button>

      <div className="row" style={{ justifyContent: "center", gap: 12, margin: "4px 0" }}>
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
        <span className="display" style={{ fontSize: 24, letterSpacing: 6 }}>Ações</span>
        <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
      </div>

      {ACTIONS.map((a) => {
        const locked = a.minLevel !== undefined && c.level < a.minLevel;
        const noEnergy = live.energy.value < a.cost;
        return (
          <button
            key={a.id}
            className="card action"
            disabled={busy || !!auto || (!!exp && !autoArmed) || locked || (noEnergy && !autoArmed)}
            onClick={() => {
              if (autoArmed) {
                setAutoArmed(false);
                startAuto(a.id, posture);
              } else start(a.id, posture);
            }}
          >
            <div className="icon-box" style={{ background: a.id === "guardiao" ? "#2a2440" : "#2c2f22", color: a.id === "guardiao" ? "#b9a8ff" : "var(--vale)" }}>
              <Icon name={a.icon} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{a.name}</div>
              <div className="small" style={{ color: "var(--text-2)" }}>
                {locked ? `Libera no nível ${a.minLevel}` : `${a.desc} · ${a.secs}s`}
              </div>
            </div>
            <div className="cost"><Zap size={14} />{a.cost}</div>
          </button>
        );
      })}

      <div className="card small" style={{ color: "var(--text-2)" }}>
        Materiais: <b style={{ color: "var(--text)" }}>{c.materials.madeira}</b> madeira ·{" "}
        <b style={{ color: "var(--text)" }}>{c.materials.ervas}</b> ervas ·{" "}
        <b style={{ color: "var(--text)" }}>{c.materials.minerio}</b> minério
      </div>

      {hunting && (
        <CacaModal
          state={state}
          live={live}
          serverNow={serverNow}
          busy={busy}
          close={() => setHunting(false)}
          attack={async (id) => {
            if (await attack(id)) setHunting(false);
          }}
        />
      )}

      {result && (
        <div className="modal-bg" onClick={() => setResult(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="display h2" style={{ color: result.won ? "var(--cream)" : "#ff8f86" }}>
              {result.level_up ? "Subiu de nível!" : result.won ? "Missão cumprida" : "Você recuou"}
            </div>
            <div className="muted">{result.message}</div>
            <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
              <span className="tag" style={{ background: "#3a2c14", color: "var(--xp)" }}>+{result.xp} XP</span>
              {result.gold > 0 && <span className="tag" style={{ background: "#3a2c14", color: "var(--honra)" }}>+{result.gold} ouro</span>}
              {result.damage > 0 && <span className="tag" style={{ background: "var(--hp-track)", color: "#ff8f86" }}>−{result.damage} vida</span>}
              {result.material && <span className="tag" style={{ background: "#173431", color: "var(--forest)" }}>+{result.qty} {result.material}</span>}
              {result.stolen && (
                <span className="tag" style={{ background: "#3a1416", color: "#ff8f86" }}>
                  <Swords size={11} /> {result.stolen.by} levou {Math.round(result.stolen.cut * 100)}%
                </span>
              )}
            </div>
            {newItems.map((it) => (
              <div key={it.id} className="card row" style={{ borderColor: RARITY[it.rarity].color }}>
                <div className="icon-box" style={{ border: `2px solid ${RARITY[it.rarity].color}`, color: RARITY[it.rarity].color }}>
                  <Icon name={it.icon} />
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>{it.name}</div>
                  <div className="small" style={{ color: RARITY[it.rarity].color }}>{RARITY[it.rarity].label} · Poder {it.power}</div>
                </div>
              </div>
            ))}
            <div className="row">
              {newItems.length > 0 && <button className="btn ghost small" onClick={() => go("mochila")}>Ver mochila</button>}
              <button className="btn small" onClick={() => setResult(null)}>Continuar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Perfil({
  state, live, busy, back, spend,
}: {
  state: GameState; live: Live; busy: boolean; back: () => void;
  spend: (a1: number, a2: number, a3: number, auto: boolean) => void;
}) {
  const c = state.character!;
  const k = CLASSES[c.class];
  const [add, setAdd] = useState([0, 0, 0]);
  const used = add[0] + add[1] + add[2];
  const left = c.free_points - used;
  const base = [c.attr1, c.attr2, c.attr3];
  return (
    <div className="screen fade-in">
      <TopBar name="Atributos" back={back} state={state} live={live} />
      <div className="card row">
        <div className="hero-avatar"><Icon name={k.icon} size={26} /></div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{c.name}</div>
          <div className="small" style={{ color: "var(--honra)" }}>{k.name} · Nível {c.level}{c.lineage ? ` · ${title(c.level, c.lineage)}` : ""}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="caps">Poder</div>
          <div className="display" style={{ fontSize: 32, color: "var(--honra)" }}>{c.power}</div>
        </div>
      </div>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="row between">
          <span className="caps">Pontos livres</span>
          <b style={{ color: left > 0 ? "var(--vale)" : "var(--muted)" }}>{left}</b>
        </div>
        {k.stats.map((s, i) => (
          <div key={s} className="row between">
            <span>{STAT_LABEL[s]}</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="back" style={{ width: 32, height: 32 }} disabled={add[i] === 0} onClick={() => setAdd(add.map((v, j) => (j === i ? v - 1 : v)))}>−</button>
              <b style={{ width: 44, textAlign: "center" }}>
                {base[i] + add[i]}
                {add[i] > 0 && <span style={{ color: "var(--vale)", fontSize: 11 }}> +{add[i]}</span>}
              </b>
              <button className="back" style={{ width: 32, height: 32 }} disabled={left <= 0} onClick={() => setAdd(add.map((v, j) => (j === i ? v + 1 : v)))}>+</button>
            </div>
          </div>
        ))}
        <div className="row">
          <button className="btn ghost small" disabled={busy || c.free_points === 0} onClick={() => { setAdd([0, 0, 0]); spend(0, 0, 0, true); }}>Auto (50/30/20)</button>
          <button className="btn small" disabled={busy || used === 0} onClick={() => { spend(add[0], add[1], add[2], false); setAdd([0, 0, 0]); }}>Confirmar</button>
        </div>
        <div className="small" style={{ color: "var(--muted)" }}>Você ganha 5 pontos a cada nível. Itens com afixos de {k.name} recebem bônus extras.</div>
      </div>
      <PvpHistory state={state} />
    </div>
  );
}
