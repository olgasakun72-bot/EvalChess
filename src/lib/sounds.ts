/**
 * Board SoundManager — zero-latency cached Web Audio API sound engine with
 * drop-in audio file support (`public/sounds/*.mp3|ogg|wav`) and automatic
 * procedural Web Audio API fallback so every sound works out of the box.
 *
 * Move sound priority: game-end > check > castle > capture > move.
 * Anti-spam cooldown: ~60ms to prevent overlap on rapid moves / history scrub.
 */

export type SoundEvent =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'game-end'
  | 'illegal'
  | 'premove'
  | 'clock-tick'
  | 'click'
  | 'chaos';

export interface MoveSoundContext {
  isGameOver?: boolean;
  isCheck?: boolean;
  isCastle?: boolean;
  isCapture?: boolean;
  isWin?: boolean;
}

const STORAGE_KEY = 'evalchess_sounds';
const ANTI_SPAM_COOLDOWN_MS = 60;

const AUDIO_FILE_EVENTS: SoundEvent[] = [
  'move',
  'capture',
  'castle',
  'check',
  'game-end',
  'illegal',
  'premove',
  'clock-tick',
];

function readSavedEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private enabled: boolean = readSavedEnabled();
  private bufferCache = new Map<SoundEvent, AudioBuffer | null>();
  private loadingPromises = new Map<SoundEvent, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private lastPlayedAt = 0;
  private lastEventAt = new Map<SoundEvent, number>();
  private preloaded = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { /* waits for user gesture */ });
    }
    return this.ctx;
  }

  setEnabled(value: boolean): void {
    this.enabled = Boolean(value);
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch { /* storage disabled */ }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Lazily preload optional audio files from `public/sounds/{event}.mp3` once. */
  preload(): void {
    if (this.preloaded || typeof fetch === 'undefined') return;
    this.preloaded = true;
    for (const ev of AUDIO_FILE_EVENTS) {
      void this.loadBuffer(ev);
    }
  }

  private getSoundBaseUrl(): string {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    return `${base}sounds/`;
  }

  private loadBuffer(event: SoundEvent): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(event)) {
      return Promise.resolve(this.bufferCache.get(event) ?? null);
    }
    const existing = this.loadingPromises.get(event);
    if (existing) return existing;

    const promise = (async () => {
      const ctx = this.ensureContext();
      if (!ctx || typeof fetch === 'undefined') {
        this.bufferCache.set(event, null);
        return null;
      }
      const base = this.getSoundBaseUrl();
      for (const ext of ['mp3', 'ogg', 'wav']) {
        try {
          const res = await fetch(`${base}${event}.${ext}`, { cache: 'force-cache' });
          if (!res.ok) continue;
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('text/html')) continue; // SPA fallback guard
          const arr = await res.arrayBuffer();
          if (arr.byteLength < 64) continue;
          const decoded = await ctx.decodeAudioData(arr.slice(0));
          this.bufferCache.set(event, decoded);
          return decoded;
        } catch {
          /* fall through to next extension or procedural synth */
        }
      }
      this.bufferCache.set(event, null);
      return null;
    })();

    this.loadingPromises.set(event, promise);
    return promise;
  }

  /**
   * Play a single sound event with anti-spam (~60ms cooldown) and overlap prevention.
   * Uses cached file buffer from `public/sounds/` if available, otherwise crisp Web Audio synth.
   */
  play(event: SoundEvent, opts: { win?: boolean; bypassGlobalCooldown?: boolean } = {}): void {
    if (!this.enabled) return;

    const now = performance.now();
    // Anti-spam protection: prevent rapid overlap when scrubbing history or fast inputs
    if (!opts.bypassGlobalCooldown && event !== 'game-end' && now - this.lastPlayedAt < ANTI_SPAM_COOLDOWN_MS) {
      return;
    }
    const lastSame = this.lastEventAt.get(event) || 0;
    if (now - lastSame < ANTI_SPAM_COOLDOWN_MS) return;

    this.lastPlayedAt = now;
    this.lastEventAt.set(event, now);

    const ctx = this.ensureContext();
    if (!ctx) return;

    // Trigger background preload of optional audio files on first user interaction
    if (!this.preloaded) this.preload();

    const cached = this.bufferCache.get(event);
    if (cached) {
      this.playBuffer(ctx, cached, event === 'clock-tick' ? 0.55 : 0.85);
      return;
    }

    // Immediate zero-latency procedural Web Audio fallback
    this.playProcedural(ctx, event, opts.win);
  }

  /**
   * Play strictly ONE highest-priority sound for a chess move:
   *   game-end > check > castle > capture > move
   */
  playMoveByPriority(ctx: MoveSoundContext): SoundEvent {
    let chosen: SoundEvent = 'move';
    if (ctx.isGameOver) chosen = 'game-end';
    else if (ctx.isCheck) chosen = 'check';
    else if (ctx.isCastle) chosen = 'castle';
    else if (ctx.isCapture) chosen = 'capture';

    this.play(chosen, { win: ctx.isWin });
    return chosen;
  }

  private playBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number): void {
    try {
      if (this.activeSource) {
        try { this.activeSource.stop(); } catch { /* already stopped */ }
        this.activeSource = null;
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffer;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        if (this.activeSource === src) this.activeSource = null;
      };
      this.activeSource = src;
      src.start(ctx.currentTime);
    } catch { /* ignore audio errors */ }
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    freqEnd?: number,
  ): void {
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (typeof freqEnd === 'number') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
      }
      gain.gain.setValueAtTime(Math.max(0.0001, volume), start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    } catch { /* */ }
  }

  private noiseBurst(ctx: AudioContext, duration: number, volume: number, delay = 0, filterFreq = 1200): void {
    try {
      const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      filter.Q.value = 1.2;
      const gain = ctx.createGain();
      const start = ctx.currentTime + delay;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
    } catch { /* */ }
  }

  private playProcedural(ctx: AudioContext, event: SoundEvent, isWin?: boolean): void {
    switch (event) {
      case 'move':
        // Crisp wooden piece tap
        this.noiseBurst(ctx, 0.045, 0.14, 0, 1100);
        this.tone(ctx, 290, 0.065, 'triangle', 0.15, 0, 145);
        break;
      case 'capture':
        // Heavier wood impact + sharp snap
        this.noiseBurst(ctx, 0.07, 0.24, 0, 820);
        this.tone(ctx, 230, 0.11, 'triangle', 0.2, 0, 92);
        this.tone(ctx, 160, 0.09, 'sine', 0.12, 0.03, 75);
        break;
      case 'castle':
        // Double wooden tap (king + rook)
        this.noiseBurst(ctx, 0.04, 0.12, 0, 1050);
        this.tone(ctx, 310, 0.065, 'triangle', 0.14, 0, 160);
        this.noiseBurst(ctx, 0.045, 0.14, 0.085, 1300);
        this.tone(ctx, 390, 0.075, 'triangle', 0.15, 0.085, 210);
        break;
      case 'check':
        // Alert metallic/bell double chime
        this.tone(ctx, 880, 0.12, 'triangle', 0.16, 0, 740);
        this.tone(ctx, 660, 0.16, 'sine', 0.14, 0.075, 520);
        break;
      case 'game-end':
        if (isWin === false) {
          this.tone(ctx, 392, 0.18, 'triangle', 0.13, 0);
          this.tone(ctx, 330, 0.22, 'triangle', 0.12, 0.14);
          this.tone(ctx, 262, 0.34, 'sine', 0.12, 0.28);
        } else {
          this.tone(ctx, 523.25, 0.14, 'triangle', 0.13, 0);
          this.tone(ctx, 659.25, 0.14, 'triangle', 0.13, 0.11);
          this.tone(ctx, 783.99, 0.28, 'sine', 0.15, 0.22);
        }
        break;
      case 'illegal':
        // Low muted buzz indicating invalid move
        this.tone(ctx, 165, 0.09, 'sawtooth', 0.09, 0, 115);
        this.tone(ctx, 130, 0.1, 'sawtooth', 0.08, 0.06, 95);
        break;
      case 'premove':
        // Light crisp click
        this.tone(ctx, 520, 0.05, 'sine', 0.1, 0, 680);
        break;
      case 'clock-tick':
        // Subtle mechanical chess clock tick (last 10s only)
        this.noiseBurst(ctx, 0.02, 0.08, 0, 2600);
        this.tone(ctx, 1150, 0.032, 'sine', 0.085, 0, 900);
        break;
      case 'click':
        this.tone(ctx, 980, 0.035, 'sine', 0.05);
        break;
      case 'chaos':
        this.tone(ctx, 440, 0.09, 'square', 0.07, 0);
        this.tone(ctx, 660, 0.09, 'square', 0.06, 0.1);
        this.tone(ctx, 880, 0.14, 'triangle', 0.07, 0.2);
        break;
    }
  }
}

export const soundManager = new SoundManager();

export function setSoundsEnabled(v: boolean) { soundManager.setEnabled(v); }
export function areSoundsEnabled(): boolean { return soundManager.isEnabled(); }
export function playMove() { soundManager.play('move'); }
export function playCapture() { soundManager.play('capture'); }
export function playCastle() { soundManager.play('castle'); }
export function playCheck() { soundManager.play('check'); }
export function playGameOver(win = true) { soundManager.play('game-end', { win }); }
export function playIllegal() { soundManager.play('illegal'); }
export function playPremove() { soundManager.play('premove'); }
export function playClockTick() { soundManager.play('clock-tick', { bypassGlobalCooldown: true }); }
export function playClick() { soundManager.play('click'); }
export function playChaos() { soundManager.play('chaos'); }
export function playMoveSoundByPriority(ctx: MoveSoundContext): SoundEvent {
  return soundManager.playMoveByPriority(ctx);
}
