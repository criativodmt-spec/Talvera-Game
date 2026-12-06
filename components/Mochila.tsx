"use client";

import { useState } from "react";
import { CLASSES, RARITY, SLOTS, STAT_LABEL, affixValue, favoredClass, type ClassId, type GameState, type Item, type Slot } from "@/lib/game";
import { Icon } from "./Icon";
import { TopBar, type Live } from "./TopBar";

export default function Mochila({
  state, live, busy, back, equip, unequip, sell,
}: {
  state: GameState; live: Live; busy: boolean; back: () => void;
  equip: (id: string, slot: Slot | null) => void;
  unequip: (slot: Slot) => void;
  sell: (id: string) => void;
}) {
  const c = state.character!;
  const [open, setOpen] = useState<Item | null>(null);
  const equipped = new Map(state.items.filter((i) => i.equipped_slot).map((i) => [i.equipped_slot!, i]));
  const bag = state.items.filter((i) => !i.equipped_slot);
  const left: Slot[] = ["cabeca", "peito", "luvas", "botas"];
  const right: Slot[] = ["arma1", "arma2", "traje"];

  // Soma dos afixos equipados, para o painel de atributos
  const totals = new Map<string, number>();
  for (const it of equipped.values())
    for (const a of it.affixes) totals.set(a.stat, (totals.get(a.stat) ?? 0) + affixValue(it, a, c.class).value);

  const slotBtn = (s: Slot) => {
    const it = equipped.get(s);
    const def = SLOTS.find((x) => x.id === s)!;
    const color = it ? RARITY[it.rarity].color : undefined;
    return (
      <button key={s} className="slot" style={color ? { borderColor: color, color, background: `${color}14` } : undefined} onClick={() => it && setOpen(it)}>
        <span className="slabel">{def.label}</span>
        <Icon name={it ? it.icon : def.icon} size={24} color={it ? color : "#555"} />
        {it && <span className="lvl">+{it.refine}</span>}
      </button>
    );
  };

  // Mantém o detalhe aberto sincronizado com o estado novo depois de equipar/desequipar
  const current = open ? state.items.find((i) => i.id === open.id) ?? null : null;

  return (
    <div className="screen fade-in">
      <TopBar name="Inventário" back={back} state={state} live={live} />
      <div className="equip-grid">
        <div className="equip-col">{left.map(slotBtn)}</div>
        <div className="power-box">
          <Icon name={CLASSES[c.class].icon} size={44} color="var(--honra)" />
          <div className="display" style={{ fontSize: 30, color: "var(--honra)" }}>Poder {c.power}</div>
          <div className="small" style={{ color: "var(--text-2)" }}>{CLASSES[c.class].name} · Nv. {c.level}</div>
          <div className="caps" style={{ marginTop: 8 }}>{equipped.size}/7 slots</div>
        </div>
        <div className="equip-col">{right.map(slotBtn)}</div>
      </div>

      <div className="card" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px" }}>
        {CLASSES[c.class].stats.map((s) => (
          <div key={s} className="row between small">
            <span style={{ color: "var(--text-2)" }}>{STAT_LABEL[s]}</span>
            <b style={{ color: "var(--vale)" }}>+{totals.get(s) ?? 0}</b>
          </div>
        ))}
        {[...totals.entries()].filter(([s]) => !CLASSES[c.class].stats.includes(s)).slice(0, 3).map(([s, v]) => (
          <div key={s} className="row between small">
            <span style={{ color: "var(--muted)" }}>{STAT_LABEL[s]}</span>
            <b style={{ color: "var(--text-2)" }}>+{v}</b>
          </div>
        ))}
      </div>

      <div className="row between">
        <div className="display" style={{ fontSize: 28, letterSpacing: 4 }}>Na mochila</div>
        <span className="small" style={{ color: "var(--text-2)" }}>{bag.length} / 30</span>
      </div>
      {bag.length > 0 && (
        <div className="small row" style={{ color: "var(--text-2)", gap: 6, flexWrap: "wrap", marginTop: -6 }}>
          O selinho no canto mostra a classe que o item favorece.
          <span style={{ color: "var(--vale)", fontWeight: 700 }}>Verde = bom para {CLASSES[c.class].name}.</span>
        </div>
      )}
      {bag.length === 0 ? (
        <div className="card muted">Mochila vazia. Vá caçar na Floresta Sussurrante para encontrar equipamentos.</div>
      ) : (
        <div className="bag">
          {bag.map((it) => {
            const color = RARITY[it.rarity].color;
            const fav = favoredClass(it);
            const mine = fav === c.class;
            const blocked = !!it.weapon_class && it.weapon_class !== c.class;
            return (
              <button
                key={it.id}
                className={`slot fade-in ${mine ? "mine" : ""} ${blocked ? "blocked" : ""}`}
                style={{ borderColor: color, color, background: `${color}14` }}
                onClick={() => setOpen(it)}
              >
                <Icon name={it.icon} size={22} color={color} />
                <span className="lvl">{it.power}</span>
                {fav && <ClassBadge cls={fav} mine={mine} />}
              </button>
            );
          })}
        </div>
      )}
      <div className="card small" style={{ color: "var(--text-2)" }}>
        Materiais: <b style={{ color: "var(--text)" }}>{c.materials.madeira}</b> madeira ·{" "}
        <b style={{ color: "var(--text)" }}>{c.materials.ervas}</b> ervas ·{" "}
        <b style={{ color: "var(--text)" }}>{c.materials.minerio}</b> minério
      </div>

      {current && (
        <ItemDetail
          item={current}
          state={state}
          busy={busy}
          close={() => setOpen(null)}
          equip={(slot) => equip(current.id, slot)}
          unequip={() => current.equipped_slot && unequip(current.equipped_slot)}
          sell={() => { sell(current.id); setOpen(null); }}
        />
      )}
    </div>
  );
}

const CLASS_COLOR: Record<ClassId, string> = {
  cavaleiro: "#e0a15a",
  mago: "#b9a8ff",
  arqueiro: "#7fd48a",
  assassino: "#ff8f86",
};

function ClassBadge({ cls, mine }: { cls: ClassId; mine: boolean }) {
  return (
    <span className="class-badge" style={{ background: mine ? "var(--vale)" : "#2a2a2a", color: mine ? "#1b1f0c" : CLASS_COLOR[cls] }} title={CLASSES[cls].name}>
      <Icon name={CLASSES[cls].icon} size={10} />
    </span>
  );
}

function ItemDetail({
  item, state, busy, close, equip, unequip, sell,
}: {
  item: Item; state: GameState; busy: boolean; close: () => void;
  equip: (slot: Slot | null) => void; unequip: () => void; sell: () => void;
}) {
  const c = state.character!;
  const r = RARITY[item.rarity];
  const slotLabel = SLOTS.find((s) => s.id === (item.slot_type === "arma" ? "arma1" : item.slot_type))!.label;
  const natives = item.affixes.filter((a) => CLASSES[c.class].stats.includes(a.stat)).length;
  const fav = favoredClass(item);
  const blocked = !!item.weapon_class && item.weapon_class !== c.class;
  const compare = item.equipped_slot
    ? null
    : state.items.find((i) => i.equipped_slot === (item.slot_type === "arma" ? "arma1" : item.slot_type));
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <div className="icon-box" style={{ width: 64, height: 64, border: `2px solid ${r.color}`, color: r.color, background: `${r.color}14` }}>
            <Icon name={item.icon} size={30} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{item.name}{item.refine > 0 && ` +${item.refine}`}</div>
            <div className="small" style={{ color: r.color }}>{r.label} · {item.slot_type === "arma" ? "Arma" : slotLabel}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="caps">Poder</div>
            <div className="display" style={{ fontSize: 30, color: "var(--honra)" }}>{item.power}</div>
          </div>
        </div>
        {fav && (
          <div className="row" style={{ gap: 8 }}>
            <ClassBadge cls={fav} mine={fav === c.class} />
            <span className="small" style={{ color: blocked ? "#ff8f86" : fav === c.class ? "var(--vale)" : "var(--text-2)" }}>
              {item.weapon_class
                ? blocked
                  ? `Arma de ${CLASSES[item.weapon_class].name}: só ${CLASSES[item.weapon_class].name} pode equipar.`
                  : `Arma de ${CLASSES[item.weapon_class].name}: feita para a sua classe.`
                : fav === c.class
                  ? `Favorece ${CLASSES[fav].name}: bom para você.`
                  : `Favorece ${CLASSES[fav].name}. Serve para você, mas sem bônus nos afixos de outra classe.`}
            </span>
          </div>
        )}
        {compare && !blocked && (
          <div className="small" style={{ color: item.power >= compare.power ? "var(--vale)" : "#ff8f86" }}>
            {item.power >= compare.power ? "▲" : "▼"} {Math.abs(item.power - compare.power)} em relação ao equipado ({compare.name})
          </div>
        )}
        <div className="card" style={{ background: "#1a1a1a", display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="row between small"><span style={{ color: "var(--text-2)" }}>Poder base</span><b>{item.base_power}</b></div>
          {item.affixes.map((a) => {
            const v = affixValue(item, a, c.class);
            return (
              <div key={a.stat} className="row between small">
                <span style={{ color: v.native ? "var(--text)" : "var(--muted)" }}>
                  {STAT_LABEL[a.stat]} {v.native && <span style={{ color: "var(--vale)", fontSize: 10 }}>● nativo</span>}
                </span>
                <b style={{ color: v.native ? "var(--vale)" : "var(--text-2)" }}>
                  +{v.value}{v.value !== a.roll && <span style={{ color: "var(--muted)", fontWeight: 500 }}> (roll {a.roll})</span>}
                </b>
              </div>
            );
          })}
          {natives >= 3 && <div className="small" style={{ color: "var(--xp)" }}>God Roll! Os 3 afixos são da sua classe.</div>}
        </div>
        <div className="small" style={{ color: "var(--muted)" }}>
          Afixos nativos (da sua classe) recebem bônus de raridade, sinergia e refino.
        </div>
        {item.equipped_slot ? (
          <button className="btn ghost" disabled={busy} onClick={unequip}>Desequipar</button>
        ) : blocked ? (
          <button className="btn ghost" disabled>Só {CLASSES[item.weapon_class!].name} equipa</button>
        ) : item.slot_type === "arma" ? (
          <div className="row">
            <button className="btn small" disabled={busy} onClick={() => equip("arma1")}>Equipar 1ª</button>
            <button className="btn small" disabled={busy} onClick={() => equip("arma2")}>Equipar 2ª</button>
          </div>
        ) : (
          <button className="btn" disabled={busy} onClick={() => equip(null)}>Equipar</button>
        )}
        {!item.equipped_slot && (
          <button className="btn danger small" disabled={busy} onClick={sell}>Vender por {r.sell + item.refine * 10} ouro</button>
        )}
      </div>
    </div>
  );
}
