"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Sparkles } from "lucide-react";
import { audio } from "@/lib/audio";
import { UPDATES, type UpdateNote } from "@/lib/updates";

type Entry = { text: string; at: string };
type Seen = { logAt: string | null; versions: string[] };

const KEY = "talvera-diario-visto";

function loadSeen(log: Entry[]): Seen {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  // Primeira vez neste aparelho: o histórico antigo conta como lido,
  // mas a nota de update mais nova aparece como novidade.
  const first: Seen = { logAt: log[0]?.at ?? null, versions: UPDATES.slice(1).map((u) => u.version) };
  saveSeen(first);
  return first;
}

function saveSeen(s: Seen) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

const isNew = (e: Entry, seen: Seen | null) =>
  !!seen && (!seen.logAt || new Date(e.at).getTime() > new Date(seen.logAt).getTime());

export function Diario({ log }: { log: Entry[] }) {
  const [seen, setSeen] = useState<Seen | null>(null);
  const [open, setOpen] = useState(false);
  const [shake, setShake] = useState(0);
  const prevUnread = useRef<number | null>(null);

  useEffect(() => { setSeen(loadSeen(log)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const newLog = log.filter((e) => isNew(e, seen));
  const newUpdates = seen ? UPDATES.filter((u) => !seen.versions.includes(u.version)) : [];
  const unread = newLog.length + newUpdates.length;

  // Sino balança (e toca) sempre que o número de novidades sobe
  useEffect(() => {
    if (!seen) return;
    if (prevUnread.current === null || unread > prevUnread.current) {
      if (unread > 0) {
        setShake((k) => k + 1);
        if (prevUnread.current !== null) audio.play("notify");
      }
    }
    prevUnread.current = unread;
  }, [unread, seen]);

  function openAll() {
    audio.play("click");
    setOpen(true);
    const s: Seen = { logAt: log[0]?.at ?? seen?.logAt ?? null, versions: UPDATES.map((u) => u.version) };
    saveSeen(s);
    setSeen(s);
    prevUnread.current = 0;
  }

  return (
    <div className="card">
      <button className="diario-head" onClick={openAll} aria-label={`Diário do herói${unread ? `, ${unread} novidades` : ""}`}>
        <span key={shake} className={`bell ${shake > 0 && unread > 0 ? "ring" : ""}`}>
          <Bell size={16} color={unread ? "var(--xp)" : "var(--text-2)"} />
          {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
        </span>
        <span className="caps">Diário do herói</span>
        <span className="small" style={{ marginLeft: "auto", color: "var(--muted)" }}>ver tudo →</span>
      </button>
      <ul className="log">
        {newUpdates.slice(0, 1).map((u) => (
          <li key={u.version} className="log-update" onClick={openAll}>
            <Sparkles size={13} /> <b>Atualização {u.version}:</b> {u.title}
          </li>
        ))}
        {log.slice(0, 5).map((l, i) => (
          <li key={i} className={isNew(l, seen) ? "log-new" : ""}>{l.text}</li>
        ))}
      </ul>
      {open && <DiarioModal log={log} close={() => setOpen(false)} />}
    </div>
  );
}

function DiarioModal({ log, close }: { log: Entry[]; close: () => void }) {
  const [tab, setTab] = useState<"diario" | "updates">("diario");
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="display h2">Diário do herói</div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "diario"} className={tab === "diario" ? "on" : ""} onClick={() => setTab("diario")}>Diário</button>
          <button role="tab" aria-selected={tab === "updates"} className={tab === "updates" ? "on" : ""} onClick={() => setTab("updates")}>Novidades do jogo</button>
        </div>
        {tab === "diario" ? (
          <ul className="log">
            {log.length === 0 && <li>Nada por aqui ainda.</li>}
            {log.map((l, i) => (
              <li key={i} className="row between" style={{ alignItems: "flex-start" }}>
                <span>{l.text}</span>
                <span style={{ color: "var(--muted)", flexShrink: 0, fontSize: 11 }}>
                  {new Date(l.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          UPDATES.map((u) => <Note key={u.version} u={u} />)
        )}
        <button className="btn small" onClick={close}>Fechar</button>
      </div>
    </div>
  );
}

function Note({ u }: { u: UpdateNote }) {
  const [y, m, d] = u.date.split("-");
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div className="row between">
        <span className="tag" style={{ background: "#3d4524", color: "var(--vale)" }}>v{u.version}</span>
        <span className="small" style={{ color: "var(--muted)" }}>{d}/{m}/{y}</span>
      </div>
      <b>{u.title}</b>
      <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
        {u.items.map((it, i) => <li key={i} className="small" style={{ color: "var(--text-2)" }}>{it}</li>)}
      </ul>
    </div>
  );
}
