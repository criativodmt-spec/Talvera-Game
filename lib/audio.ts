// Som do Talvera: trilha sonora e efeitos gerados na hora pelo navegador
// (Web Audio API). Não usa nenhum arquivo de áudio, então não há música
// de terceiros nem licença para gerenciar: tudo aqui é composição própria.
//
// O navegador só deixa tocar som depois que o jogador toca/clica na página,
// então o motor fica "travado" até o primeiro toque e aí começa sozinho.

import type { ActionId, ClassId } from "./game";

export type Theme = "vale" | "floresta";
export type Sfx =
  | "click" | "start" | "coin" | "item" | "levelup" | "defeat" | "hurt"
  | "chop" | "rustle" | "auto_on" | "auto_off" | "notify";

export interface AudioSettings {
  musicOn: boolean;
  sfxOn: boolean;
  music: number; // 0..1
  sfx: number; // 0..1
}

const KEY = "talvera-audio";
const DEFAULTS: AudioSettings = { musicOn: true, sfxOn: true, music: 0.55, sfx: 0.8 };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/* ------------------------------------------------------------------ */
/* Composições                                                         */
/* ------------------------------------------------------------------ */

// Vale Central: Ré maior, alegre, alaúde dedilhado + flauta + pandeiro.
// I – V – vi – IV – I – IV – V – I
const VALE = {
  bpm: 108,
  chords: [
    [62, 66, 69], [69, 73, 76], [71, 74, 78], [67, 71, 74],
    [62, 66, 69], [67, 71, 74], [69, 73, 76], [62, 66, 69],
  ],
  // melodia de flauta (um compasso por acorde, 8 colcheias; 0 = pausa)
  melody: [
    [78, 0, 76, 74, 76, 0, 78, 81],
    [76, 0, 73, 0, 76, 78, 76, 73],
    [74, 0, 78, 0, 83, 81, 78, 0],
    [79, 78, 76, 0, 74, 0, 71, 74],
    [78, 0, 81, 0, 78, 76, 74, 0],
    [79, 0, 83, 81, 79, 0, 78, 79],
    [81, 0, 79, 78, 76, 0, 73, 76],
    [74, 0, 0, 0, 0, 0, 0, 0],
  ],
};

// Floresta / combate: Ré menor, mais rápida e densa, cordas em ostinato,
// tambores graves e metais nos tempos fortes. i – VI – VII – i – iv – VI – V – V
const FLORESTA = {
  bpm: 138,
  chords: [
    [50, 53, 57], [46, 50, 53], [48, 52, 55], [50, 53, 57],
    [43, 46, 50], [46, 50, 53], [45, 49, 52], [45, 49, 52],
  ],
  // tambores em 16 semicolcheias: 2 = forte, 1 = fraco
  drums: [2, 0, 0, 1, 0, 0, 2, 0, 2, 0, 0, 1, 0, 1, 1, 1],
  // linha aguda que entra a cada duas voltas
  melody: [
    [74, 0, 0, 0, 72, 0, 74, 0, 77, 0, 0, 0, 76, 0, 74, 0],
    [70, 0, 0, 0, 0, 0, 69, 0, 70, 0, 72, 0, 74, 0, 0, 0],
    [72, 0, 0, 0, 76, 0, 0, 0, 79, 0, 77, 0, 76, 0, 72, 0],
    [74, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 0, 70, 0, 74, 0, 79, 0, 0, 0, 77, 0, 74, 0],
    [77, 0, 0, 0, 74, 0, 0, 0, 70, 0, 72, 0, 74, 0, 0, 0],
    [73, 0, 0, 0, 76, 0, 0, 0, 79, 0, 0, 0, 81, 0, 0, 0],
    [76, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 69, 0, 0, 0],
  ],
};

/* ------------------------------------------------------------------ */

class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private noise: AudioBuffer | null = null;
  private settings: AudioSettings = DEFAULTS;
  private theme: Theme = "vale";
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTime = 0;
  private step = 0; // semicolcheia global
  private listeners = new Set<() => void>();
  private loaded = false;

  /* ---------- configuração ---------- */

  get(): AudioSettings {
    this.load();
    return this.settings;
  }

  set(patch: Partial<AudioSettings>) {
    this.load();
    this.settings = { ...this.settings, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch {}
    this.applyVolumes();
    if (this.settings.musicOn) this.startMusic(); else this.stopMusic();
    this.listeners.forEach((l) => l());
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private load() {
    if (this.loaded || typeof window === "undefined") return;
    this.loaded = true;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.settings = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {}
  }

  /** Liga o áudio no primeiro toque do jogador (regra de autoplay dos navegadores). */
  install() {
    if (typeof window === "undefined") return;
    this.load();
    const unlock = () => {
      this.ensure();
      if (this.ctx?.state === "running") {
        window.removeEventListener("pointerdown", unlock, true);
        window.removeEventListener("keydown", unlock, true);
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }

  private ensure() {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;
      const master = ctx.createDynamicsCompressor();
      master.threshold.value = -14;
      master.ratio.value = 4;
      master.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(master);
      this.sfxBus.connect(master);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this.makeImpulse(2.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      this.reverb.connect(wet).connect(master);
      this.noise = this.makeNoise();
      this.applyVolumes();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    if (this.settings.musicOn) this.startMusic();
    return this.ctx;
  }

  private applyVolumes() {
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    const m = this.settings.musicOn ? this.settings.music * 0.5 : 0;
    const s = this.settings.sfxOn ? this.settings.sfx : 0;
    this.musicBus.gain.setTargetAtTime(m, t, 0.15);
    this.sfxBus.gain.setTargetAtTime(s, t, 0.05);
  }

  /* ---------- música ---------- */

  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    // troca suave: abaixa, recomeça do início da nova música, sobe
    if (this.ctx && this.musicBus && this.settings.musicOn) {
      const t = this.ctx.currentTime;
      const target = this.settings.music * 0.5;
      this.musicBus.gain.cancelScheduledValues(t);
      this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
      this.musicBus.gain.linearRampToValueAtTime(0, t + 0.6);
      this.musicBus.gain.linearRampToValueAtTime(target, t + 1.6);
      this.nextTime = t + 0.7;
      this.step = 0;
    }
  }

  private startMusic() {
    if (!this.ctx || this.timer) return;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  private stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    while (this.nextTime < ctx.currentTime + 0.15) {
      if (this.theme === "vale") this.valeStep(this.step, this.nextTime);
      else this.florestaStep(this.step, this.nextTime);
      const bpm = this.theme === "vale" ? VALE.bpm : FLORESTA.bpm;
      this.nextTime += 60 / bpm / 4;
      this.step++;
    }
  }

  private valeStep(step: number, t: number) {
    const s16 = 60 / VALE.bpm / 4;
    const bar = Math.floor(step / 16) % VALE.chords.length;
    const pass = Math.floor(step / 16 / VALE.chords.length);
    const i = step % 16;
    const chord = VALE.chords[bar];
    const bus = this.musicBus!;

    // baixo: tempos 1 e 3
    if (i === 0 || i === 8) this.tone(bus, "triangle", mtof(chord[0] - 24), t, s16 * 6, 0.32, 0.005, 900);
    if (i === 14 && bar % 2 === 1) this.tone(bus, "triangle", mtof(chord[2] - 24), t, s16 * 2, 0.22, 0.005, 900);
    // alaúde dedilhado em colcheias
    if (i % 2 === 0) {
      const pat = [0, 1, 2, 1, 0, 2, 1, 2];
      const n = chord[pat[i / 2]] + (i === 6 || i === 14 ? 12 : 0);
      this.pluck(bus, mtof(n), t, 0.09);
    }
    // pandeiro / chocalho
    if (i % 4 === 2) this.noiseHit(bus, t, 0.05, 0.08, "highpass", 7000);
    if (i % 4 === 0) this.noiseHit(bus, t, 0.03, 0.035, "highpass", 9000);
    if (i === 4 || i === 12) this.drum(bus, t, 180, 0.14, 0.12);
    // flauta a partir da segunda volta
    if (pass >= 1 && i % 2 === 0) {
      const n = VALE.melody[bar][i / 2];
      if (n) this.lead(bus, mtof(n), t, s16 * 2.6, 0.09);
    }
  }

  private florestaStep(step: number, t: number) {
    const s16 = 60 / FLORESTA.bpm / 4;
    const bar = Math.floor(step / 16) % FLORESTA.chords.length;
    const pass = Math.floor(step / 16 / FLORESTA.chords.length);
    const i = step % 16;
    const chord = FLORESTA.chords[bar];
    const bus = this.musicBus!;

    // drone grave
    if (i === 0) this.pad(bus, chord.map((n) => mtof(n - 12)), t, s16 * 16, 0.07);
    // cordas em ostinato de semicolcheias
    const ost = [0, 0, 2, 0, 1, 0, 2, 0, 0, 0, 2, 0, 1, 2, 1, 2];
    this.strings(bus, mtof(chord[ost[i]] + 12), t, s16 * 0.9, i % 4 === 0 ? 0.11 : 0.07);
    // baixo marcando
    if (i % 4 === 0 || i === 6 || i === 14) this.tone(bus, "sawtooth", mtof(chord[0] - 12), t, s16 * 1.6, 0.18, 0.004, 420);
    // tambores (taiko) e caixa
    const d = FLORESTA.drums[i];
    if (d) this.drum(bus, t, d === 2 ? 95 : 140, d === 2 ? 0.5 : 0.25, d === 2 ? 0.55 : 0.3);
    if (i === 4 || i === 12) this.noiseHit(bus, t, 0.14, 0.2, "bandpass", 1800);
    if (i % 2 === 1) this.noiseHit(bus, t, 0.025, 0.04, "highpass", 8000);
    // metais nos tempos fortes de compassos pares
    if (i === 0 && bar % 2 === 0) this.brass(bus, chord.map((n) => mtof(n + 12)), t, s16 * 6, 0.07);
    // linha aguda dramática nas voltas ímpares
    if (pass % 2 === 1) {
      const n = FLORESTA.melody[bar][i];
      if (n) this.lead(bus, mtof(n), t, s16 * 3.5, 0.08, "sawtooth");
    }
  }

  /* ---------- instrumentos ---------- */

  private env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private tone(dest: AudioNode, type: OscillatorType, f: number, t: number, dur: number, vol: number, attack = 0.01, cutoff = 4000) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = f;
    lp.frequency.value = cutoff;
    this.env(g, t, vol, attack, dur);
    o.connect(lp).connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private pluck(dest: AudioNode, f: number, t: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(600, t + 0.35);
    this.env(g, t, vol, 0.004, 0.55);
    for (const [type, mul] of [["triangle", 1], ["square", 1.003]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mul;
      const og = ctx.createGain();
      og.gain.value = type === "square" ? 0.25 : 1;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + 0.6);
    }
    lp.connect(g).connect(dest);
    if (this.reverb) g.connect(this.reverb);
  }

  private lead(dest: AudioNode, f: number, t: number, dur: number, vol: number, type: OscillatorType = "sine") {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = f;
    lfo.frequency.value = 5.5;
    lfoG.gain.value = f * 0.006;
    lfo.connect(lfoG).connect(o.frequency);
    lp.frequency.value = type === "sine" ? 5000 : 1800;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(dest);
    if (this.reverb) g.connect(this.reverb);
    o.start(t); lfo.start(t);
    o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }

  private strings(dest: AudioNode, f: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = 1500;
    lp.Q.value = 2;
    this.env(g, t, vol, 0.008, dur);
    for (const d of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    lp.connect(g).connect(dest);
  }

  private pad(dest: AudioNode, fs: number[], t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.5);
    g.gain.setValueAtTime(vol, t + dur - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    for (const f of fs) for (const d of [-8, 8]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.3);
    }
    lp.connect(g).connect(dest);
    if (this.reverb) g.connect(this.reverb);
  }

  private brass(dest: AudioNode, fs: number[], t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.exponentialRampToValueAtTime(2400, t + 0.08);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const f of fs) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    lp.connect(g).connect(dest);
    if (this.reverb) g.connect(this.reverb);
  }

  private drum(dest: AudioNode, t: number, f: number, vol: number, dur: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.4, t + dur);
    this.env(g, t, vol, 0.003, dur);
    o.connect(g).connect(dest);
    if (this.reverb && f < 120) g.connect(this.reverb);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseHit(dest: AudioNode, t: number, vol: number, dur: number, type: BiquadFilterType, f: number, fEnd?: number, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    const g = ctx.createGain();
    this.env(g, t, vol, Math.min(0.01, dur / 3), dur);
    src.connect(fl).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return g;
  }

  /** Som metálico (lâmina batendo): parciais inarmônicos com decaimento. */
  private metal(dest: AudioNode, t: number, f: number, vol: number, dur: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    this.env(g, t, vol, 0.002, dur);
    for (const r of [1, 2.76, 5.4, 8.93]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f * r;
      const og = ctx.createGain();
      og.gain.value = 1 / r;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    g.connect(dest);
    if (this.reverb) g.connect(this.reverb);
  }

  private sweep(dest: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, vol, 0.01, dur);
    o.connect(g).connect(dest);
    if (this.reverb) g.connect(this.reverb);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /* ---------- efeitos ---------- */

  /** Golpe típico de cada classe. */
  attack(cls: ClassId) {
    const ctx = this.ensure();
    if (!ctx || !this.settings.sfxOn) return;
    const t = ctx.currentTime + 0.01;
    const bus = this.sfxBus!;
    const v = 0.9 + Math.random() * 0.2; // pequena variação para não cansar
    switch (cls) {
      case "cavaleiro": // brandir de espada + choque de lâmina
        this.noiseHit(bus, t, 0.5, 0.22, "bandpass", 500 * v, 2600 * v, 1.5);
        this.metal(bus, t + 0.16, 560 * v, 0.28, 0.5);
        this.drum(bus, t + 0.16, 160, 0.3, 0.12);
        break;
      case "mago": // magia: carga subindo + explosão arcana
        this.sweep(bus, "sine", 260 * v, 1300 * v, t, 0.35, 0.18);
        this.sweep(bus, "triangle", 390 * v, 1950 * v, t, 0.35, 0.08);
        this.noiseHit(bus, t, 0.12, 0.35, "highpass", 4000, 9000);
        this.noiseHit(bus, t + 0.33, 0.45, 0.45, "lowpass", 2400, 200);
        this.drum(bus, t + 0.33, 110, 0.4, 0.35);
        this.metal(bus, t + 0.33, 1400 * v, 0.06, 0.8);
        break;
      case "arqueiro": // corda do arco + flecha cortando o ar + impacto
        this.tone(bus, "triangle", 150 * v, t, 0.18, 0.35, 0.002, 1200);
        this.tone(bus, "square", 300 * v, t, 0.06, 0.06, 0.002, 2000);
        this.noiseHit(bus, t + 0.04, 0.3, 0.28, "bandpass", 3500 * v, 1200, 3);
        this.noiseHit(bus, t + 0.32, 0.35, 0.08, "lowpass", 900);
        this.drum(bus, t + 0.32, 200, 0.25, 0.08);
        break;
      case "assassino": // dois cortes rápidos de adaga
        this.noiseHit(bus, t, 0.35, 0.1, "bandpass", 2500 * v, 6000, 2);
        this.metal(bus, t + 0.06, 1500 * v, 0.1, 0.18);
        this.noiseHit(bus, t + 0.14, 0.35, 0.1, "bandpass", 3000 * v, 7000, 2);
        this.metal(bus, t + 0.2, 1700 * v, 0.1, 0.18);
        break;
    }
  }

  /** Inimigo acertando o herói. */
  enemyHit() {
    const ctx = this.ensure();
    if (!ctx || !this.settings.sfxOn) return;
    const t = ctx.currentTime + 0.01;
    this.drum(this.sfxBus!, t, 120, 0.5, 0.2);
    this.noiseHit(this.sfxBus!, t, 0.3, 0.15, "lowpass", 1200, 300);
    this.sweep(this.sfxBus!, "sawtooth", 140, 70, t + 0.02, 0.25, 0.06);
  }

  /** Som ambiente de uma ação em andamento (para tocar em intervalos). */
  actionTick(action: ActionId, cls: ClassId) {
    if (action === "madeira") return this.play("chop");
    if (action === "ervas") return this.play("rustle");
    if (Math.random() < 0.3) this.enemyHit(); else this.attack(cls);
  }

  play(name: Sfx) {
    const ctx = this.ensure();
    if (!ctx || !this.settings.sfxOn) return;
    const t = ctx.currentTime + 0.01;
    const bus = this.sfxBus!;
    switch (name) {
      case "click":
        this.tone(bus, "triangle", 900, t, 0.05, 0.12, 0.002);
        break;
      case "start": // corneta curta
        this.brass(bus, [mtof(62), mtof(69)], t, 0.25, 0.12);
        this.brass(bus, [mtof(67), mtof(74)], t + 0.18, 0.4, 0.12);
        break;
      case "coin":
        this.tone(bus, "square", mtof(88), t, 0.08, 0.08, 0.002, 6000);
        this.tone(bus, "square", mtof(95), t + 0.07, 0.25, 0.08, 0.002, 6000);
        break;
      case "item":
        [84, 88, 91, 96].forEach((n, k) => this.tone(bus, "sine", mtof(n), t + k * 0.06, 0.35, 0.12, 0.004));
        this.noiseHit(bus, t, 0.08, 0.4, "highpass", 6000, 10000);
        break;
      case "levelup":
        [62, 66, 69, 74].forEach((n, k) => this.brass(bus, [mtof(n), mtof(n + 12)], t + k * 0.12, 0.3, 0.1));
        this.brass(bus, [mtof(74), mtof(78), mtof(81)], t + 0.5, 0.9, 0.12);
        break;
      case "defeat":
        [69, 65, 62, 57].forEach((n, k) => this.tone(bus, "sawtooth", mtof(n), t + k * 0.18, 0.3, 0.07, 0.01, 1500));
        break;
      case "hurt":
        this.enemyHit();
        break;
      case "chop": // machado na madeira
        this.noiseHit(bus, t, 0.45, 0.09, "bandpass", 900, 500, 2);
        this.drum(bus, t, 260, 0.35, 0.09);
        this.tone(bus, "triangle", 420, t, 0.06, 0.1, 0.002);
        break;
      case "rustle": // folhas
        for (let k = 0; k < 4; k++) this.noiseHit(bus, t + k * 0.06 + Math.random() * 0.03, 0.12, 0.09, "bandpass", 3000 + Math.random() * 2500, undefined, 0.8);
        break;
      case "auto_on":
        this.tone(bus, "triangle", mtof(74), t, 0.1, 0.15, 0.003);
        this.tone(bus, "triangle", mtof(81), t + 0.09, 0.18, 0.15, 0.003);
        break;
      case "notify": // sininho
        this.metal(bus, t, 1320, 0.12, 0.9);
        this.metal(bus, t + 0.14, 1760, 0.1, 1.1);
        break;
      case "auto_off":
        this.tone(bus, "triangle", mtof(81), t, 0.1, 0.15, 0.003);
        this.tone(bus, "triangle", mtof(74), t + 0.09, 0.18, 0.15, 0.003);
        break;
    }
  }

  /* ---------- buffers ---------- */

  private makeNoise() {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private makeImpulse(secs: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }
}

export const audio = new AudioEngine();
