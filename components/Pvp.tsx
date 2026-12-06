"use client";

// PvP (v1.0.3): caçar jogadores nos mapas, a luta por turnos e a Taverna
// (Linhagem + Arena de X1). As regras ficam no servidor (supabase/schema.sql).

import { useEffect, useState } from "react";
import { Crosshair, Flame, RefreshCw, Shield, Swords, Trophy, X, Zap } from "lucide-react";
import { audio } from "@/lib/audio";
import { supabase } from "@/lib/supabase";
import {
  ACTIONS,
  CLASSES,
  LINEAGES,
  PVP,
  fmtTime,
  type Fight,
  type GameState,
  type Lineage,
  type PvpTarget,
  type RankRow,
} from "@/lib/game";
import { Icon } from "./Icon";
import { Bar, TopBar, type Live } from "./TopBar";

async function fetchJson<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

function LineageTag({ lineage }: { lineage: Lineage | null | undefined }) {
  if (!lineage) return null;
  const l = LINEAGES[lineage];
  return (
    <span className="tag" style={{ background: l.bg, color: l.color }}>
      {l.name}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Caçar jogadores (lista de alvos expostos no mesmo mapa)            */
/* ------------------------------------------------------------------ */

export function CacaModal({
  state,
  live,
  serverNow,
  busy,
  close,
  attack,
}: {
  state: GameState;
  live: Live;
  serverNow: number;
  busy: boolean;
  close: () => void;
  attack: (id: string) => void;
}) {
  const [targets, setTargets] = useState<PvpTarget[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const c = state.character!;
  const hidden = state.expedition && state.expedition.posture === "oculto" && !state.expedition.auto;

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      setTargets(await fetchJson<PvpTarget[]>("pvp_targets", { p_map: "floresta" }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <div className="row" style={{ gap: 8 }}>
            <Crosshair size={22} color="#ff8f86" />
            <div className="display h2">Caçar jogadores</div>
          </div>
          <button className="back" style={{ width: 34, height: 34 }} onClick={close} aria-label="Fechar"><X size={16} /></button>
        </div>
        <div className="muted">
          Aqui aparecem os heróis <b>Expostos</b> (ou no farm automático) na Floresta, com até {PVP.levelGap} níveis de diferença
          do seu. Quem vence a emboscada leva {PVP.cut * 100}% do loot da rodada do alvo. Cada ataque custa {PVP.gankCost} de energia.
        </div>
        {hidden && (
          <div className="card small" style={{ color: "var(--xp)" }}>
            Você está Oculto. Termine a ação escondida para poder caçar jogadores.
          </div>
        )}
        {live.hp.value < PVP.minHp && (
          <div className="card small" style={{ color: "#ff8f86" }}>
            Você está ferido demais para lutar ({live.hp.value} de vida). Espere a vida recarregar.
          </div>
        )}
        {err && <div className="card small" style={{ color: "#ff8f86" }}>{err}</div>}
        {targets === null && !err && <div className="muted">Procurando rastros na mata…</div>}
        {targets?.length === 0 && (
          <div className="card small" style={{ color: "var(--text-2)" }}>
            Ninguém exposto por perto agora. Tente de novo daqui a pouco.
          </div>
        )}
        {targets?.map((t) => {
          const cooldown = t.cooldown_until ? (new Date(t.cooldown_until).getTime() - serverNow) / 1000 : 0;
          const cost = t.revenge ? 0 : PVP.gankCost;
          const action = ACTIONS.find((a) => a.id === t.action)?.name ?? t.action;
          return (
            <div key={t.id} className="card row" style={{ gap: 10, borderColor: t.revenge ? "#6b2328" : undefined }}>
              <div className="icon-box" style={{ background: "var(--bg-surface-2)", color: "var(--text-2)" }}>
                <Icon name={CLASSES[t.class].icon} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <b>{t.name}</b>
                  <LineageTag lineage={t.lineage} />
                  {t.revenge && <span className="tag" style={{ background: "#3a1416", color: "#ff8f86" }}>Vingança</span>}
                </div>
                <div className="small" style={{ color: "var(--text-2)" }}>
                  {CLASSES[t.class].name} · Nv. {t.level} · Poder {t.power}
                  {t.power > c.power ? <span style={{ color: "#ff8f86" }}> (mais forte)</span> : null}
                </div>
                <div className="small" style={{ color: "var(--muted)" }}>
                  {t.auto ? "Farm automático" : "Exposto"} · {action}
                </div>
              </div>
              <button
                className="btn small danger"
                style={{ flex: "0 0 auto", width: "auto", minWidth: 84 }}
                disabled={busy || !!hidden || cooldown > 0 || live.energy.value < cost || live.hp.value < PVP.minHp}
                onClick={() => attack(t.id)}
              >
                {cooldown > 0 ? fmtTime(cooldown) : (
                  <span className="row" style={{ gap: 4 }}><Swords size={14} />{cost > 0 ? <><Zap size={12} />{cost}</> : "Grátis"}</span>
                )}
              </button>
            </div>
          );
        })}
        <button className="btn ghost small" disabled={loading} onClick={load}>
          <span className="row" style={{ gap: 6, justifyContent: "center" }}><RefreshCw size={14} />Procurar de novo</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Luta por turnos (mostra golpe a golpe)                              */
/* ------------------------------------------------------------------ */

export function FightModal({ fight, close, goMochila }: { fight: Fight; close: () => void; goMochila?: () => void }) {
  const me = fight.me ?? "a";
  const foe = me === "a" ? "b" : "a";
  const [shown, setShown] = useState(0);
  const done = shown >= fight.turns.length;

  useEffect(() => {
    if (done) {
      audio.play(fight.won ? (fight.level_up ? "levelup" : "coin") : "defeat");
      return;
    }
    const t = setTimeout(() => {
      const turn = fight.turns[shown];
      if (turn.by === me) audio.attack(fight[me].class);
      else audio.enemyHit();
      setShown(shown + 1);
    }, shown === 0 ? 500 : 650);
    return () => clearTimeout(t);
  }, [shown, done, fight, me]);

  const last = shown > 0 ? fight.turns[shown - 1] : null;
  const hp = (side: "a" | "b") => {
    if (done) return fight[side].hp_end;
    if (!last) return fight[side].hp_start;
    return Math.max(0, side === "a" ? last.a_hp : last.b_hp);
  };

  const Side = ({ side }: { side: "a" | "b" }) => {
    const f = fight[side];
    return (
      <div className="card" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
        <div className="hero-avatar" style={{ borderColor: side === me ? "var(--honra)" : "#ff8f86", color: side === me ? "var(--honra)" : "#ff8f86" }}>
          <Icon name={CLASSES[f.class].icon} size={24} />
        </div>
        <b style={{ textAlign: "center" }}>{f.name}</b>
        <div className="small" style={{ color: "var(--text-2)" }}>{CLASSES[f.class].name} · Nv. {f.level}</div>
        <div style={{ width: "100%" }}>
          <Bar value={hp(side)} max={f.hp_max} color="var(--hp)" track="var(--hp-track)" />
        </div>
        <div className="small"><b>{hp(side)}</b>/{f.hp_max}</div>
      </div>
    );
  };

  const title = fight.kind === "arena" ? "X1 na Arena" : fight.revenge ? "Vingança!" : "Emboscada";

  return (
    <div className="modal-bg" onClick={done ? close : undefined}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <div className="display h2">{title}</div>
          <span className="tag" style={{ background: "#3a1416", color: "#ff8f86" }}>
            {fight.kind === "arena" ? "Arena" : "PvP · Floresta"}
          </span>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "stretch" }}>
          <Side side={me} />
          <div className="display" style={{ alignSelf: "center", fontSize: 28, color: "var(--muted)" }}>x</div>
          <Side side={foe} />
        </div>
        <ul className="log" style={{ maxHeight: 150, overflow: "auto" }}>
          {fight.turns.slice(0, shown).map((t, i) => {
            const mine = t.by === me;
            return (
              <li key={i} className="fade-in" style={{ color: mine ? "var(--text)" : "#ff8f86" }}>
                {mine ? "Você acerta" : `${fight[foe].name} acerta`} {t.dmg}
                {t.crit ? " (crítico!)" : ""}
              </li>
            );
          }).reverse()}
        </ul>
        {done && (
          <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="display h2" style={{ color: fight.won ? "var(--cream)" : "#ff8f86" }}>
              {fight.won ? "Vitória!" : "Derrota"}
            </div>
            <div className="muted">
              {fight.kind === "gank"
                ? fight.won
                  ? `Você levará ${Math.round((fight.cut ?? 0) * 100)}% do loot da rodada de ${fight[foe].name}. O saque chega quando a ação dessa rodada terminar.`
                  : `${fight[foe].name} se defendeu e ficou protegido pelo resto da rodada.`
                : fight.won
                  ? "Você venceu o X1 e ganhou 20 pontos de Arena."
                  : "Você perdeu o X1 e 10 pontos de Arena. Na Arena ninguém sai ferido."}
            </div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {!!fight.xp && <span className="tag" style={{ background: "#3a2c14", color: "var(--xp)" }}>+{fight.xp} XP</span>}
              {!!fight.gold && <span className="tag" style={{ background: "#3a2c14", color: "var(--honra)" }}>+{fight.gold} ouro</span>}
              {fight.kind === "gank" && fight[me].hp_start > fight[me].hp_end && (
                <span className="tag" style={{ background: "var(--hp-track)", color: "#ff8f86" }}>−{fight[me].hp_start - fight[me].hp_end} vida</span>
              )}
              {fight.revenge && <span className="tag" style={{ background: "#3a1416", color: "#ff8f86" }}>Vingança · XP em dobro</span>}
              {fight.level_up && <span className="tag" style={{ background: "#3d4524", color: "var(--vale)" }}>Subiu de nível!</span>}
            </div>
            <div className="row">
              {goMochila && fight.won && fight.kind === "arena" && !!fight.stake && (
                <button className="btn ghost small" onClick={goMochila}>Ver ouro</button>
              )}
              <button className="btn small" onClick={close}>Continuar</button>
            </div>
          </div>
        )}
        {!done && (
          <button className="btn ghost small" onClick={() => setShown(fight.turns.length)}>Pular luta</button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Taverna: Linhagem + Arena de X1                                      */
/* ------------------------------------------------------------------ */

export function Taverna({
  state,
  live,
  busy,
  back,
  swear,
  challenge,
  respond,
  cancel,
}: {
  state: GameState;
  live: Live;
  busy: boolean;
  back: () => void;
  swear: (l: Lineage) => void;
  challenge: (name: string, stake: number) => Promise<unknown>;
  respond: (id: number, accept: boolean) => void;
  cancel: (id: number) => void;
}) {
  const c = state.character!;
  const [pick, setPick] = useState<Lineage | null>(null);
  const [name, setName] = useState("");
  const [stake, setStake] = useState("0");
  const [ranking, setRanking] = useState<RankRow[] | null>(null);
  const duels = state.pvp?.duels ?? [];
  const fights = state.pvp?.fights ?? [];
  const incoming = duels.filter((d) => !d.mine);
  const outgoing = duels.filter((d) => d.mine);

  useEffect(() => {
    fetchJson<RankRow[]>("arena_ranking").then(setRanking).catch(() => setRanking([]));
  }, [fights.length, fights[0]?.id]);

  const stakeN = Math.max(0, Math.floor(Number(stake) || 0));

  return (
    <div className="screen fade-in">
      <TopBar name="Taverna" back={back} state={state} live={live} />

      {/* Linhagem */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row between">
          <div className="row" style={{ gap: 8 }}><Flame size={18} color="var(--honra)" /><b>Linhagem</b></div>
          {c.lineage && <LineageTag lineage={c.lineage} />}
        </div>
        {c.lineage ? (
          <>
            <div className="small" style={{ color: "var(--text-2)" }}>{LINEAGES[c.lineage].motto}</div>
            <ul className="log">
              {LINEAGES[c.lineage].perks.map((p) => <li key={p}>{p}</li>)}
            </ul>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span className="tag" style={{ background: LINEAGES.honra.bg, color: LINEAGES.honra.color }}>Honra {c.honor ?? 0}</span>
              <span className="tag" style={{ background: LINEAGES.infamia.bg, color: LINEAGES.infamia.color }}>Infâmia {c.infamy ?? 0}</span>
            </div>
          </>
        ) : (
          <>
            <div className="small" style={{ color: "var(--text-2)" }}>
              Escolha uma vez e para sempre. A Linhagem muda o que você ganha no PvP.
            </div>
            {(Object.keys(LINEAGES) as Lineage[]).map((k) => {
              const l = LINEAGES[k];
              const sel = pick === k;
              return (
                <button
                  key={k}
                  className="card"
                  style={{ textAlign: "left", color: "var(--text)", borderColor: sel ? l.color : undefined, background: sel ? l.bg : undefined }}
                  onClick={() => setPick(k)}
                >
                  <div className="display" style={{ fontSize: 26, color: l.color }}>{l.name}</div>
                  <div className="small" style={{ color: "var(--text-2)", marginBottom: 4 }}>{l.motto}</div>
                  {l.perks.map((p) => <div key={p} className="small">· {p}</div>)}
                </button>
              );
            })}
            <button className="btn" disabled={busy || !pick} onClick={() => pick && swear(pick)}>
              {pick ? `Jurar ${LINEAGES[pick].name} (definitivo)` : "Escolha uma Linhagem"}
            </button>
          </>
        )}
      </div>

      {/* Desafios recebidos */}
      {incoming.length > 0 && (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10, borderColor: "#6b2328" }}>
          <div className="row" style={{ gap: 8 }}><Swords size={18} color="#ff8f86" /><b>Desafios para você</b></div>
          {incoming.map((d) => (
            <div key={d.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div>
                <b>{d.other}</b>
                <div className="small" style={{ color: "var(--text-2)" }}>
                  {CLASSES[d.other_class].name} · Nv. {d.other_level} · {d.stake > 0 ? `aposta ${d.stake} ouro` : "só ranking"}
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn ghost small" disabled={busy} onClick={() => respond(d.id, false)}>Recusar</button>
                <button className="btn small" disabled={busy || c.gold < d.stake} onClick={() => respond(d.id, true)}>Lutar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Arena */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row between">
          <div className="row" style={{ gap: 8 }}><Shield size={18} color="var(--vale)" /><b>Arena de X1</b></div>
          <span className="tag" style={{ background: "#2c2c2c", color: "var(--text)" }}>{c.arena_points ?? 0} pts</span>
        </div>
        <div className="small" style={{ color: "var(--text-2)" }}>
          Desafie um herói de nível {PVP.arenaLevel}+ pelo nome. Os dois lutam com vida cheia e ninguém sai ferido.
          Quem vence leva a aposta inteira e +20 pontos; quem perde, −10.
        </div>
        <input className="input" placeholder="Nome do herói" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        <div className="row" style={{ gap: 8 }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 0 }}
            inputMode="numeric"
            placeholder="Aposta em ouro (0 = só ranking)"
            value={stake}
            onChange={(e) => setStake(e.target.value.replace(/\D/g, ""))}
          />
          <button
            className="btn small"
            style={{ flex: "0 0 auto", width: "auto" }}
            disabled={busy || name.trim().length < 3 || stakeN > c.gold}
            onClick={async () => {
              const ok = await challenge(name.trim(), stakeN);
              if (ok) { setName(""); setStake("0"); }
            }}
          >
            Desafiar
          </button>
        </div>
        {stakeN > c.gold && <div className="small" style={{ color: "#ff8f86" }}>Você só tem {c.gold} ouro.</div>}
        {outgoing.map((d) => (
          <div key={d.id} className="row small" style={{ gap: 8 }}>
            <span style={{ flex: 1, color: "var(--text-2)" }}>
              Esperando <b style={{ color: "var(--text)" }}>{d.other}</b> responder · {d.stake > 0 ? `${d.stake} ouro` : "só ranking"}
            </span>
            <button className="btn ghost small" style={{ flex: "0 0 auto", width: "auto" }} disabled={busy} onClick={() => cancel(d.id)}>Cancelar</button>
          </div>
        ))}
      </div>

      {/* Ranking */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="row" style={{ gap: 8 }}><Trophy size={18} color="var(--xp)" /><b>Ranking da Arena</b></div>
        {ranking === null && <div className="small muted">Carregando…</div>}
        {ranking?.length === 0 && <div className="small muted">Ninguém no nível {PVP.arenaLevel} ainda. Seja o primeiro!</div>}
        <ul className="log">
          {ranking?.map((r, i) => (
            <li key={r.name} className="row between" style={{ color: r.name === c.name ? "var(--vale)" : undefined }}>
              <span>{i + 1}. {r.name} <span style={{ color: "var(--muted)" }}>· {CLASSES[r.class].name} Nv. {r.level}</span></span>
              <b>{r.points} pts · {r.wins}V {r.losses}D</b>
            </li>
          ))}
        </ul>
      </div>

      <PvpHistory state={state} />
    </div>
  );
}

/** Últimas lutas contra jogadores (aparece na Taverna e nos Atributos). */
export function PvpHistory({ state }: { state: GameState }) {
  const c = state.character!;
  const fights = state.pvp?.fights ?? [];
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row between">
        <div className="row" style={{ gap: 8 }}><Swords size={18} color="#ff8f86" /><b>Lutas contra jogadores</b></div>
        <span className="tag" style={{ background: "#2c2c2c", color: "var(--text)" }}>{c.pvp_wins ?? 0}V · {c.pvp_losses ?? 0}D</span>
      </div>
      {fights.length === 0 ? (
        <div className="small muted">Nenhuma luta ainda. Na Floresta, use “Caçar jogadores”.</div>
      ) : (
        <ul className="log">
          {fights.map((f) => (
            <li key={f.id} style={{ color: f.won ? "var(--text)" : "#ff8f86" }}>
              {f.kind === "arena"
                ? `${f.won ? "Venceu" : "Perdeu"} X1 contra ${f.other}`
                : f.attacker
                  ? `${f.won ? "Emboscou" : "Tentou emboscar"} ${f.other}`
                  : `${f.won ? "Repeliu" : "Foi emboscado por"} ${f.other}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
