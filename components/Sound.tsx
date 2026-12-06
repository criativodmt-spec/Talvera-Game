"use client";

import { useState, useSyncExternalStore } from "react";
import { Music, Volume2, VolumeX } from "lucide-react";
import { audio, type AudioSettings } from "@/lib/audio";

const SERVER: AudioSettings = { musicOn: true, sfxOn: true, music: 0.55, sfx: 0.8 };

export function useAudioSettings() {
  return useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.get(),
    () => SERVER,
  );
}

/** Liga/desliga a música com um toque. */
export function MusicToggle({ size = 40 }: { size?: number }) {
  const s = useAudioSettings();
  return (
    <button
      className={`back sound-btn ${s.musicOn ? "on" : ""}`}
      style={{ width: size, height: size, flexShrink: 0 }}
      onClick={() => audio.set({ musicOn: !s.musicOn })}
      aria-label={s.musicOn ? "Desligar música" : "Ligar música"}
      title={s.musicOn ? "Desligar música" : "Ligar música"}
    >
      {s.musicOn ? <Music size={17} /> : <span className="off"><Music size={17} /></span>}
    </button>
  );
}

/** Dois botões: o da nota liga/desliga a música; o do alto-falante abre o volume. */
export function SoundButton({ size = 34 }: { size?: number }) {
  const s = useAudioSettings();
  const [open, setOpen] = useState(false);
  return (
    <>
      <MusicToggle size={size} />
      <button className="back" style={{ width: size, height: size, flexShrink: 0 }} onClick={() => setOpen(true)} aria-label="Volume" title="Volume">
        {s.sfxOn || s.musicOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
      {open && <SoundPanel close={() => setOpen(false)} />}
    </>
  );
}

function SoundPanel({ close }: { close: () => void }) {
  const s = useAudioSettings();
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="display h2">Som</div>
        <Row
          label="Música"
          on={s.musicOn}
          value={s.music}
          toggle={() => audio.set({ musicOn: !s.musicOn })}
          change={(v) => audio.set({ music: v, musicOn: v > 0 })}
        />
        <Row
          label="Efeitos (golpes, magias, loot)"
          on={s.sfxOn}
          value={s.sfx}
          toggle={() => { audio.set({ sfxOn: !s.sfxOn }); audio.play("click"); }}
          change={(v) => { audio.set({ sfx: v, sfxOn: v > 0 }); }}
          onRelease={() => audio.play("coin")}
        />
        <div className="small" style={{ color: "var(--muted)" }}>
          Trilha e efeitos compostos para o Talvera e gerados pelo próprio navegador. A música do Vale é leve e
          animada; nos mapas de caça ela fica mais rápida e dramática.
        </div>
        <button className="btn small" onClick={close}>Fechar</button>
      </div>
    </div>
  );
}

function Row({
  label, on, value, toggle, change, onRelease,
}: {
  label: string; on: boolean; value: number; toggle: () => void; change: (v: number) => void; onRelease?: () => void;
}) {
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row between">
        <b>{label}</b>
        <button className={`switch ${on ? "on" : ""}`} onClick={toggle} role="switch" aria-checked={on} aria-label={label}>
          <span />
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round((on ? value : 0) * 100)}
        onChange={(e) => change(Number(e.target.value) / 100)}
        onPointerUp={onRelease}
        className="range"
        aria-label={`Volume: ${label}`}
      />
    </div>
  );
}
