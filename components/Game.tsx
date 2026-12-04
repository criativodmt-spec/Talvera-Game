"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowLeft,
  Backpack,
  Beer,
  Bell,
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
} from "lucide-react";
import { isConfigured, rpc, supabase } from "@/lib/supabase";
import {
  ACTIONS,
  CLASSES,
  ENERGY_TICK,
  HP_TICK,
  RARITY,
  STAT_LABEL,
  fmtTime,
  regen,
  title,
  type ActionId,
  type ClassId,
  type GameState,
  type Posture,
} from "@/lib/game";
import { Icon } from "./Icon";
import Mochila from "./Mochila";
import { Bar, TopBar, type Live } from "./TopBar";

type Tab = "vale" | "mapa" | "floresta" | "perfil" | "mochila";

export default function Game() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [state, setState] = useState<GameState | null>(null);
  const [tab, setTab] = useState<Tab>("vale");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [skew, setSkew] = useState(0); // diferença entre o relógio do servidor e o do navegador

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
    else setState(null);
  }, [session, call]);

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
      {tab === "vale" && <Vale state={state} live={live} go={setTab} />}
      {tab === "mapa" && <Mapa state={state} live={live} go={setTab} />}
      {tab === "floresta" && (
        <Floresta
          state={state}
          live={live}
          serverNow={serverNow}
          busy={busy}
          go={setTab}
          start={(a, p) => call("start_action", { p_action: a, p_posture: p })}
          claim={() => call("claim_action")}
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
      <TabBar tab={tab} go={setTab} />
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

function TabBar({ tab, go }: { tab: Tab; go: (t: Tab) => void }) {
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
            disabled={it.id === "feira"}
            onClick={() => it.id !== "feira" && go(it.id)}
            title={it.id === "feira" ? "Em breve" : undefined}
          >
            {it.icon}
            {it.label}
          </button>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ */

function Vale({ state, live, go }: { state: GameState; live: Live; go: (t: Tab) => void }) {
  const c = state.character!;
  const exp = state.expedition;
  const npcs = [
    { name: "Ferreiro", desc: "Forjar e refinar", icon: <Hammer size={22} />, bg: "#3a2e1c", fg: "#e0a15a" },
    { name: "Alquimia", desc: "Poções e elixires", icon: <FlaskConical size={22} />, bg: "#173431", fg: "#2fb59a" },
    { name: "Taverna", desc: "Contratos e grupos", icon: <Beer size={22} />, bg: "#3a321a", fg: "#e0b84b" },
    { name: "Artesão", desc: "Arcos, couro, tecido", icon: <Hammer size={22} />, bg: "#2c2f22", fg: "#9aaf55" },
  ];
  return (
    <div className="screen fade-in">
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row">
          <div className="hero-avatar"><Icon name={CLASSES[c.class].icon} size={26} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{c.name}</div>
            <div className="small" style={{ color: "var(--honra)" }}>{CLASSES[c.class].name} · {title(c.level)}</div>
          </div>
          <button className="back" onClick={() => supabase().auth.signOut()} aria-label="Sair" title="Sair"><LogOut size={16} /></button>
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
          <span style={{ flex: 1 }}>{ACTIONS.find((a) => a.id === exp.action)?.name} na Floresta</span>
          <span className="small" style={{ color: "var(--xp)" }}>ver →</span>
        </button>
      )}

      <div className="grid2">
        {npcs.map((n) => (
          <div key={n.name} className="card npc" style={{ opacity: 0.75 }}>
            <span className="tag soon" style={{ background: "#2c2c2c", color: "var(--muted)" }}>em breve</span>
            <div className="icon-box" style={{ background: n.bg, color: n.fg }}>{n.icon}</div>
            <div className="display" style={{ fontSize: 24 }}>{n.name}</div>
            <div className="small" style={{ color: "var(--text-2)" }}>{n.desc}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 6 }}><Bell size={16} color="var(--text-2)" /><span className="caps">Diário do herói</span></div>
        <ul className="log">
          {state.log.slice(0, 5).map((l, i) => <li key={i}>{l.text}</li>)}
        </ul>
      </div>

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
    { name: "Floresta Sussurrante", desc: "Nv. 1–20 · madeira, ervas, criaturas", open: true },
    { name: "Ponte de Gorvak", desc: "Mega-boss do Nv. 10", open: false },
    { name: "Planícies", desc: "Nv. 11–20", open: false },
    { name: "Pedreiras de Ferro", desc: "Nv. 21–30", open: false },
    { name: "Minas Profundas", desc: "Nv. 31–50", open: false },
  ];
  return (
    <div className="screen fade-in">
      <TopBar name="Mapa" back={() => go("vale")} state={state} live={live} />
      <p className="muted" style={{ margin: 0 }}>Cordhan se abre conforme você avança. Neste protótipo, a Floresta Sussurrante está liberada.</p>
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
  state, live, serverNow, busy, go, start, claim,
}: {
  state: GameState; live: Live; serverNow: number; busy: boolean; go: (t: Tab) => void;
  start: (a: ActionId, p: Posture) => void; claim: () => Promise<GameState | null>;
}) {
  const [posture, setPosture] = useState<Posture>("exposto");
  const [result, setResult] = useState<GameState["result"] | null>(null);
  const c = state.character!;
  const exp = state.expedition;
  const total = exp ? (new Date(exp.ends_at).getTime() - new Date(exp.started_at).getTime()) / 1000 : 0;
  const left = exp ? (new Date(exp.ends_at).getTime() - serverNow) / 1000 : 0;
  const done = exp && left <= 0;
  const newItems = useMemo(
    () => (result ? state.items.filter((i) => result.new_items.includes(i.id)) : []),
    [result, state.items],
  );

  return (
    <div className="screen fade-in">
      <TopBar name="Floresta" back={() => go("mapa")} state={state} live={live} />
      <div className="forest-head">
        <div className="row between">
          <div className="row" style={{ gap: 8 }}>
            <TreePine size={22} color="var(--forest)" />
            <span className="display" style={{ fontSize: 24 }}>Floresta Sussurrante</span>
          </div>
          <span className="tag" style={{ background: "#12302a", color: "var(--forest)", border: "1px solid #2c6b5d" }}>
            {posture === "oculto" ? "Furtiva" : "Aberta"}
          </span>
        </div>
        <div className="caps" style={{ margin: "12px 0 8px" }}>Postura</div>
        <div className="row">
          <button className={`posture ${posture === "oculto" ? "on" : ""}`} onClick={() => setPosture("oculto")} disabled={!!exp}>
            <div className="row" style={{ gap: 6, fontWeight: 700 }}><EyeOff size={16} />Oculto</div>
            <div className="small" style={{ color: "var(--text-2)" }}>−30% XP · −25% drop · seguro</div>
          </button>
          <button className={`posture ${posture === "exposto" ? "on" : ""}`} onClick={() => setPosture("exposto")} disabled={!!exp}>
            <div className="row" style={{ gap: 6, fontWeight: 700 }}><Eye size={16} />Exposto</div>
            <div className="small" style={{ color: "var(--text-2)" }}>100% XP e drop</div>
          </button>
        </div>
      </div>

      {exp && (
        <div className="card progress-card fade-in">
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="row" style={{ gap: 8, fontWeight: 700 }}>
              <Clock size={18} color="var(--xp)" />
              {ACTIONS.find((a) => a.id === exp.action)?.name} ({exp.posture})
            </div>
            <b style={{ color: "var(--xp)" }}>{done ? "pronto!" : fmtTime(left)}</b>
          </div>
          <Bar value={total - Math.max(0, left)} max={total} color="var(--xp)" track="#3a2c14" />
          {done ? (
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
              Você pode fechar o jogo; a ação continua no servidor.
            </div>
          )}
        </div>
      )}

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
            disabled={busy || !!exp || locked || noEnergy}
            onClick={() => start(a.id, posture)}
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
          <div className="small" style={{ color: "var(--honra)" }}>{k.name} · Nível {c.level}</div>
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
    </div>
  );
}
