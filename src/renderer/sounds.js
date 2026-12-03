// Subtle interface sounds, synthesized live with Web Audio (no audio files).
// Character: soft mechanical clicks and short metallic chimes, like ship hardware.
let ctx = null, master = null, volume = 0.35, enabled = true;

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = volume; }
export function setEnabled(on) { enabled = !!on; }

function tone({ f = 440, f2 = null, t = 0, dur = 0.08, type = 'sine', gain = 0.2, attack = 0.004, q = null }) {
  const a = ac(), now = a.currentTime + t;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  let node = o;
  if (q) { const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; o.connect(bp); node = bp; }
  node.connect(g); g.connect(master);
  o.start(now); o.stop(now + dur + 0.02);
}
function noise({ t = 0, dur = 0.03, gain = 0.12, freq = 3000, q = 1.2 }) {
  const a = ac(), now = a.currentTime + t;
  const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = a.createBufferSource(); src.buffer = buf;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(bp); bp.connect(g); g.connect(master); src.start(now);
}

const SOUNDS = {
  click: () => { noise({ dur: 0.018, gain: 0.09, freq: 4200, q: 2 }); tone({ f: 1800, dur: 0.025, type: 'triangle', gain: 0.03 }); },
  nav: () => { noise({ dur: 0.02, gain: 0.07, freq: 2600 }); tone({ f: 620, f2: 700, dur: 0.05, type: 'sine', gain: 0.04 }); },
  on: () => { tone({ f: 520, dur: 0.05, type: 'triangle', gain: 0.07 }); tone({ f: 780, t: 0.045, dur: 0.07, type: 'triangle', gain: 0.07 }); },
  off: () => { tone({ f: 700, dur: 0.05, type: 'triangle', gain: 0.06 }); tone({ f: 470, t: 0.045, dur: 0.07, type: 'triangle', gain: 0.06 }); },
  open: () => { noise({ dur: 0.09, gain: 0.05, freq: 1400, q: 0.7 }); tone({ f: 300, f2: 520, dur: 0.12, type: 'sine', gain: 0.05 }); },
  close: () => { tone({ f: 480, f2: 300, dur: 0.1, type: 'sine', gain: 0.04 }); },
  success: () => { tone({ f: 880, dur: 0.16, type: 'sine', gain: 0.08 }); tone({ f: 1318.5, t: 0.08, dur: 0.24, type: 'sine', gain: 0.07 }); tone({ f: 2637, t: 0.08, dur: 0.2, type: 'sine', gain: 0.012 }); },
  error: () => { tone({ f: 180, f2: 140, dur: 0.18, type: 'square', gain: 0.035, q: 3 }); tone({ f: 150, t: 0.11, dur: 0.16, type: 'square', gain: 0.03, q: 3 }); },
  launch: () => {
    noise({ dur: 0.06, gain: 0.16, freq: 900, q: 0.8 });                       // lever clunk
    tone({ f: 90, f2: 60, dur: 0.18, type: 'sine', gain: 0.22 });
    tone({ f: 220, f2: 660, t: 0.12, dur: 0.5, type: 'sawtooth', gain: 0.025, q: 4 }); // spin-up
    tone({ f: 660, t: 0.55, dur: 0.35, type: 'sine', gain: 0.06 });
  },
  startup: () => {
    tone({ f: 110, f2: 220, dur: 0.6, type: 'sawtooth', gain: 0.02, q: 5 });
    tone({ f: 523.25, t: 0.35, dur: 0.3, type: 'sine', gain: 0.05 });
    tone({ f: 784, t: 0.5, dur: 0.45, type: 'sine', gain: 0.05 });
    noise({ t: 0.32, dur: 0.02, gain: 0.06, freq: 5000 });
  },
};
export function play(name) {
  if (!enabled || volume <= 0 || !SOUNDS[name]) return;
  try { SOUNDS[name](); } catch { /* audio unavailable */ }
}
