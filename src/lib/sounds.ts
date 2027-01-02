/**
 * Web Audio API synthesized sounds — no external mp3 files.
 * Short, pleasant chess game sounds.
 */

let audioCtx: AudioContext | null = null;
let enabled = true;

function getCtx(): AudioContext {
  if (!audioCtx) audioCtx = new AudioContext();
  return audioCtx;
}

export function setSoundsEnabled(v: boolean) { enabled = v; }
export function areSoundsEnabled(): boolean { return enabled; }

function play(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.15, delay = 0) {
  if (!enabled) return;
  try {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(volume, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  } catch { /* */ }
}

export function playMove() {
  play(600, 0.08, 'sine', 0.12);
}

export function playCapture() {
  play(200, 0.12, 'triangle', 0.15);
  play(150, 0.12, 'triangle', 0.1, 0.04);
}

export function playCastle() {
  play(500, 0.1, 'sine', 0.1);
  play(700, 0.1, 'sine', 0.1, 0.08);
}

export function playCheck() {
  play(800, 0.15, 'square', 0.1);
  play(600, 0.15, 'square', 0.1, 0.1);
}

export function playGameOver(win: boolean) {
  if (win) {
    play(523, 0.15, 'sine', 0.12);
    play(659, 0.15, 'sine', 0.12, 0.12);
    play(784, 0.25, 'sine', 0.12, 0.24);
  } else {
    play(400, 0.2, 'sine', 0.1);
    play(300, 0.3, 'sine', 0.1, 0.15);
  }
}

export function playClick() {
  play(1000, 0.04, 'sine', 0.05);
}

/** Short, clearly optional fun-mode sound; never used for game feedback. */
export function playChaos() {
  play(440, 0.09, 'square', 0.07);
  play(660, 0.09, 'square', 0.06, 0.1);
  play(880, 0.14, 'triangle', 0.07, 0.2);
}
