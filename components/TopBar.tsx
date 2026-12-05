"use client";

import { ArrowLeft, Coins, Heart, Zap } from "lucide-react";
import type { GameState } from "@/lib/game";
import { MusicToggle } from "./Sound";

export type Live = { energy: { value: number; nextIn: number }; hp: { value: number; nextIn: number } };

export function Bar({ value, max, color, track }: { value: number; max: number; color: string; track: string }) {
  return (
    <div className="bar" style={{ background: track }}>
      <div style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} />
    </div>
  );
}

export function TopBar({ name, back, state, live }: { name: string; back: () => void; state: GameState; live: Live }) {
  const c = state.character!;
  return (
    <div className="topbar">
      <button className="back" onClick={back} aria-label="Voltar"><ArrowLeft size={20} /></button>
      <div className="display" style={{ fontSize: 30 }}>{name}</div>
      <div className="minibars">
        <div className="minibar"><Heart size={12} color="var(--hp)" /><Bar value={live.hp.value} max={c.hp_max} color="var(--hp)" track="var(--hp-track)" />{live.hp.value}</div>
        <div className="minibar"><Zap size={12} color="var(--energy)" /><Bar value={live.energy.value} max={100} color="var(--energy)" track="var(--energy-track)" />{live.energy.value}</div>
      </div>
      <div className="gold"><Coins size={18} color="var(--xp)" />{c.gold.toLocaleString("pt-BR")}</div>
      <MusicToggle size={34} />
    </div>
  );
}
