// Tipos e textos do jogo. As REGRAS ficam no servidor (supabase/schema.sql);
// aqui só existe o que a tela precisa para mostrar as coisas.

export type ClassId = "cavaleiro" | "mago" | "arqueiro" | "assassino";
export type Rarity = "basico" | "intermediario" | "raro" | "epico" | "lendario";
export type Slot = "cabeca" | "peito" | "luvas" | "botas" | "traje" | "arma1" | "arma2";
export type Posture = "oculto" | "exposto";
export type ActionId = "cacar" | "madeira" | "ervas" | "guardiao";

export interface Character {
  id: string;
  name: string;
  class: ClassId;
  level: number;
  xp: number;
  xp_needed: number;
  gold: number;
  hp: number;
  hp_max: number;
  hp_updated_at: string;
  energy: number;
  energy_updated_at: string;
  attr1: number;
  attr2: number;
  attr3: number;
  free_points: number;
  power: number;
  materials: { madeira: number; ervas: number; minerio: number };
  lineage?: Lineage | null;
  honor?: number;
  infamy?: number;
  pvp_wins?: number;
  pvp_losses?: number;
  arena_points?: number;
}

export type Lineage = "honra" | "infamia";

export interface Affix {
  stat: string;
  roll: number;
}

export interface Item {
  id: string;
  template_id: string;
  name: string;
  slot_type: "cabeca" | "peito" | "luvas" | "botas" | "traje" | "arma";
  icon: string;
  base_power: number;
  weapon_class?: ClassId | null; // arma de uma classe só (null = serve para todas)
  rarity: Rarity;
  affixes: Affix[];
  refine: number;
  equipped_slot: Slot | null;
  power: number;
}

export interface Expedition {
  action: ActionId;
  posture: Posture;
  started_at: string;
  ends_at: string;
  auto?: boolean;
  map?: string;
  loot_cut?: number; // parte da rodada que um emboscador vai levar (0 = nada)
  ganked_by?: string | null;
  ganked_by_name?: string | null;
}

export interface ActionResult {
  action: ActionId;
  posture: Posture;
  auto?: boolean;
  rate?: number;
  won: boolean;
  monster: string | null;
  damage: number;
  xp: number;
  gold: number;
  material: string | null;
  qty: number;
  new_items: string[];
  level_up: boolean;
  message: string;
  stolen?: { by: string; cut: number; gold: number; qty: number; xp: number } | null;
}

/* ---------------- PvP (v1.0.3) ---------------- */

export interface Fighter {
  name: string;
  class: ClassId;
  level: number;
  power: number;
  hp_start: number;
  hp_end: number;
  hp_max: number;
}

export interface Fight {
  id: number;
  kind: "gank" | "arena";
  winner: "a" | "b";
  a: Fighter;
  b: Fighter;
  turns: { by: "a" | "b"; dmg: number; crit: boolean; a_hp: number; b_hp: number }[];
  won: boolean;
  me?: "a" | "b"; // na Arena quem aceita o desafio é o "b"
  revenge?: boolean;
  cut?: number;
  xp?: number;
  gold?: number;
  energy?: number;
  stake?: number;
  level_up?: boolean;
  lineage?: Lineage | null;
}

export interface PvpTarget {
  id: string;
  name: string;
  class: ClassId;
  level: number;
  power: number;
  lineage: Lineage | null;
  action: ActionId;
  auto: boolean;
  ends_at: string;
  revenge: boolean;
  cooldown_until: string | null;
}

export interface PvpInfo {
  fights: { id: number; kind: "gank" | "arena"; attacker: boolean; won: boolean; other: string; other_class: ClassId; at: string }[];
  duels: { id: number; mine: boolean; stake: number; at: string; other: string; other_class: ClassId; other_level: number }[];
}

export interface RankRow {
  name: string;
  class: ClassId;
  level: number;
  lineage: Lineage | null;
  points: number;
  wins: number;
  losses: number;
}

/** Regras de PvP (iguais às do servidor, só para mostrar na tela). */
export const PVP = {
  gankCost: 8,
  minHp: 20,
  levelGap: 3,
  cooldownMin: 15,
  cut: 0.3,
  cutInfamia: 0.4,
  arenaLevel: 10,
  lineageLevel: 10,
} as const;

export const LINEAGES: Record<Lineage, { name: string; color: string; bg: string; motto: string; perks: string[] }> = {
  honra: {
    name: "Honra",
    color: "#e0b84b",
    bg: "#3a321a",
    motto: "Protege quem farma e cobra caro de quem embosca.",
    perks: [
      "Repelir uma emboscada dá ouro extra e +1 de Honra.",
      "Vingança (emboscar quem te emboscou nas últimas 24 h) dá ouro extra e +2 de Honra.",
    ],
  },
  infamia: {
    name: "Infâmia",
    color: "#e0605a",
    bg: "#3a1416",
    motto: "Vive de emboscadas. Quanto mais gank, mais fama.",
    perks: [
      `Emboscada vencida leva ${PVP.cutInfamia * 100}% do loot da rodada (os outros levam ${PVP.cut * 100}%).`,
      "Cada emboscada vencida dá ouro extra na hora e +1 de Infâmia.",
    ],
  },
};

export interface GameState {
  character: Character | null;
  items: Item[];
  expedition: Expedition | null;
  log: { text: string; at: string }[];
  server_time: string;
  result?: ActionResult;
  pvp?: PvpInfo;
  fight?: Fight;
}

export const CLASSES: Record<
  ClassId,
  { name: string; role: string; stats: [string, string, string]; icon: string }
> = {
  cavaleiro: { name: "Cavaleiro", role: "Tanque de desgaste", stats: ["resiliencia", "determinacao", "retaliacao"], icon: "shield" },
  mago: { name: "Mago", role: "Canhão arcano / suporte", stats: ["arcanismo", "fluxo_mana", "poder_cura"], icon: "sparkles" },
  arqueiro: { name: "Arqueiro", role: "Controle e dano à distância", stats: ["precisao", "mobilidade", "impeto"], icon: "target" },
  assassino: { name: "Assassino", role: "Predador das sombras", stats: ["letalidade", "furtividade", "pericia_furto"], icon: "eyeoff" },
};

export const STAT_LABEL: Record<string, string> = {
  resiliencia: "Resiliência",
  determinacao: "Determinação",
  retaliacao: "Retaliação",
  arcanismo: "Arcanismo",
  fluxo_mana: "Fluxo de Mana",
  poder_cura: "Poder de Cura",
  precisao: "Precisão",
  mobilidade: "Mobilidade",
  impeto: "Ímpeto",
  letalidade: "Letalidade",
  furtividade: "Furtividade",
  pericia_furto: "Perícia em Furto",
};

export const RARITY: Record<Rarity, { label: string; color: string; sell: number }> = {
  basico: { label: "Básico", color: "#9a9a9a", sell: 5 },
  intermediario: { label: "Intermediário", color: "#4fbf6a", sell: 15 },
  raro: { label: "Raro", color: "#3d8bff", sell: 40 },
  epico: { label: "Épico", color: "#b062f5", sell: 120 },
  lendario: { label: "Lendário", color: "#f59e0b", sell: 400 },
};

export const SLOTS: { id: Slot; label: string; icon: string }[] = [
  { id: "cabeca", label: "Cabeça", icon: "crown" },
  { id: "peito", label: "Peito", icon: "shield" },
  { id: "luvas", label: "Luvas", icon: "hand" },
  { id: "botas", label: "Botas", icon: "footprints" },
  { id: "traje", label: "Traje", icon: "shirt" },
  { id: "arma1", label: "Arma 1ª", icon: "sword" },
  { id: "arma2", label: "Arma 2ª", icon: "sword" },
];

export const ACTIONS: {
  id: ActionId;
  name: string;
  desc: string;
  cost: number;
  secs: number;
  icon: string;
  minLevel?: number;
}[] = [
  { id: "cacar", name: "Caçar criaturas", desc: "+35 XP · ouro · drops de equipamento", cost: 10, secs: 45, icon: "sword" },
  { id: "madeira", name: "Talhar madeira", desc: "Madeira ×3–6 · às vezes minério", cost: 6, secs: 20, icon: "tree" },
  { id: "ervas", name: "Colher ervas", desc: "Ervas medicinais ×2–4", cost: 6, secs: 20, icon: "flask" },
  { id: "guardiao", name: "Guardião da Mata", desc: "Semi-boss · item garantido, chance de Raro+", cost: 25, secs: 90, icon: "skull", minLevel: 3 },
];

/** Rendimento de cada modo de farm (XP, ouro, materiais e chance de drop). */
export const FARM_RATE = { exposto: 1, oculto: 0.5, auto: 0.25 } as const;

/** Classe que o item favorece: a dona da arma, ou a classe com mais afixos no item. */
export function favoredClass(item: Item): ClassId | null {
  if (item.weapon_class) return item.weapon_class;
  const count = new Map<ClassId, number>();
  for (const a of item.affixes) {
    const cls = (Object.keys(CLASSES) as ClassId[]).find((k) => CLASSES[k].stats.includes(a.stat));
    if (cls) count.set(cls, (count.get(cls) ?? 0) + 1);
  }
  let best: ClassId | null = null;
  for (const [k, v] of count) if (!best || v > count.get(best)!) best = k;
  return best;
}

/** Prédios do Vale e o nível em que cada um libera. */
export type BuildingId = "ferreiro" | "alquimia" | "taverna" | "artesao" | "feira";
export const BUILDINGS: Record<BuildingId, { name: string; level: number; desc: string; detail: string }> = {
  alquimia: { name: "Alquimia", level: 3, desc: "Poções e elixires", detail: "Transforme as ervas que você colhe em poções de vida e elixires de energia." },
  ferreiro: { name: "Ferreiro", level: 5, desc: "Forjar e refinar", detail: "Use madeira e minério para refinar seus equipamentos (+1, +2…) e deixar os afixos mais fortes." },
  artesao: { name: "Artesão", level: 7, desc: "Arcos, couro, tecido", detail: "Fabrique arcos, armaduras de couro e trajes com os materiais da Floresta." },
  feira: { name: "Feira", level: 8, desc: "Comprar e vender", detail: "Compre e venda itens com outros jogadores." },
  taverna: { name: "Taverna", level: 10, desc: "Linhagem e Arena X1", detail: "Jure sua Linhagem (Honra ou Infâmia) e desafie outros heróis para um X1 na Arena, valendo ouro ou só ranking." },
};

export const ENERGY_TICK = 300; // 1 ponto a cada 5 minutos
export const HP_TICK = 30; // 1 ponto de vida a cada 30 segundos

/** Mesma fórmula do servidor, só para mostrar o valor final de cada afixo. */
export function affixValue(item: Item, affix: Affix, cls: ClassId): { value: number; native: boolean } {
  const natives = CLASSES[cls].stats;
  const native = natives.includes(affix.stat);
  if (!native) return { value: affix.roll, native };
  const nNatives = item.affixes.filter((a) => natives.includes(a.stat)).length;
  const r = { raro: 0.1, epico: 0.15, lendario: 0.2 }[item.rarity as "raro"] ?? 0;
  const high = ["raro", "epico", "lendario"].includes(item.rarity);
  const s = high ? (nNatives >= 3 ? 0.15 : nNatives === 2 ? 0.05 : 0) : 0;
  return { value: Math.round(affix.roll * (1 + r + s + 0.04 * item.refine)), native };
}

/** Recarga calculada no navegador entre uma resposta do servidor e outra (só visual). */
export function regen(value: number, max: number, updatedAt: string, tick: number, nowMs: number) {
  if (value >= max) return { value: max, nextIn: 0 };
  const elapsed = Math.max(0, (nowMs - new Date(updatedAt).getTime()) / 1000);
  const ticks = Math.floor(elapsed / tick);
  const v = Math.min(max, value + ticks);
  const nextIn = v >= max ? 0 : Math.ceil(tick - (elapsed - ticks * tick));
  return { value: v, nextIn };
}

export function fmtTime(secs: number) {
  const s = Math.max(0, Math.ceil(secs));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function title(level: number, lineage?: Lineage | null) {
  if (lineage) return `Linhagem da ${LINEAGES[lineage].name}`;
  return level >= 10 ? "Pronto para jurar Linhagem" : "Aspirante do Vale";
}
