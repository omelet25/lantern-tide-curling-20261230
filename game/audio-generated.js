// Generated sound only: stone clicks, sweeping scrub, release and score
// chimes from WebAudio. Nothing loads, nothing autoplays before a gesture.

export const GENERATED_HARBOUR_SOUND = {
  muted: false,
  context: null,
  sweepNodes: null,
};

export function ensureAudio() {
  const state = GENERATED_HARBOUR_SOUND;
  if (state.context) {
    if (state.context.state === "suspended") state.context.resume();
    return state.context;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  state.context = new AudioCtor();
  return state.context;
}

export function setMuted(muted) {
  GENERATED_HARBOUR_SOUND.muted = muted;
  if (muted) stopSweepSound();
}

function tone(freq, seconds, gainValue, type = "sine", delay = 0) {
  const state = GENERATED_HARBOUR_SOUND;
  if (state.muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(gainValue, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

export function playRelease() {
  tone(180, 0.18, 0.05, "triangle");
  tone(90, 0.24, 0.04, "sine", 0.03);
}

export function playCollision(strength) {
  const s = Math.max(0.08, Math.min(1, strength));
  tone(1400 + 900 * s, 0.07, 0.05 + 0.13 * s, "square");
  tone(320, 0.12, 0.04 + 0.08 * s, "triangle", 0.01);
}

export function playButton() {
  tone(660, 0.06, 0.04, "triangle");
}

export function playScore(points, good) {
  const base = good ? [523, 659, 784] : [392, 330, 262];
  const notes = base.slice(0, Math.min(3, 1 + points));
  notes.forEach((freq, i) => tone(freq, 0.34, 0.07, "triangle", i * 0.13));
}

export function startSweepSound() {
  const state = GENERATED_HARBOUR_SOUND;
  if (state.muted || state.sweepNodes) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const length = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2400;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5.2;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.02;
  lfo.connect(lfoGain).connect(gain.gain);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
  lfo.start();
  state.sweepNodes = { source, lfo, gain };
}

export function stopSweepSound() {
  const state = GENERATED_HARBOUR_SOUND;
  if (!state.sweepNodes) return;
  try {
    state.sweepNodes.source.stop();
    state.sweepNodes.lfo.stop();
  } catch (err) {
    // Already stopped; sound must never break the game.
  }
  state.sweepNodes = null;
}
