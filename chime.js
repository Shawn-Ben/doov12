// The focus timer's ringtone: soft bells over a warm chord, made with Web Audio (no sound file, works offline).
// Phones only allow sound after a tap, so the timer calls arm() when it starts and ring() when it reaches 0.
const NOTE = { D4: 293.66, G4: 392, A4: 440, D5: 587.33, E5: 659.26, Fs5: 739.99, G5: 783.99, A5: 880, B5: 987.77, D6: 1174.66 };
// [second, note, loudness]
const BELLS = [
  [0, 'D5', .8], [.3, 'Fs5', .75], [.6, 'A5', .8], [1.05, 'D6', .9], [1.65, 'B5', .7], [2.1, 'A5', .7],
  [3, 'G5', .75], [3.3, 'B5', .75], [3.6, 'D6', .85], [4.2, 'A5', .75], [4.65, 'Fs5', .7], [5.25, 'D5', .85]];
const CHORDS = [[0, ['D4', 'A4'], 3.2], [3, ['G4', 'D5'], 2.2], [5.1, ['D4', 'A4'], 3.2]];
export const LENGTH = 8.6;

// Writes the ringtone into any audio context, starting at t0
export function play(ctx, dest, t0) {
  const soft = ctx.createBiquadFilter(), echo = ctx.createDelay(1), back = ctx.createGain(), wet = ctx.createGain();
  soft.type = 'lowpass'; soft.frequency.value = 3200; soft.Q.value = .3;
  echo.delayTime.value = .27; back.gain.value = .3; wet.gain.value = .22;
  soft.connect(dest); soft.connect(echo); echo.connect(back); back.connect(echo); echo.connect(wet); wet.connect(dest);
  const tone = (freq, at, peak, rise, len) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(soft);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + rise);
    g.gain.setTargetAtTime(0, at + rise, len / 5); // fades smoothly, no click at the end
    o.start(at); o.stop(at + rise + len * 1.6);
  };
  for (const [s, n, v] of BELLS) { const f = NOTE[n]; tone(f, t0 + s, v * .3, .012, 1.7); tone(f * 2, t0 + s, v * .06, .008, .8); tone(f * 3, t0 + s, v * .02, .005, .35); }
  for (const [s, ns, len] of CHORDS) for (const n of ns) tone(NOTE[n], t0 + s, .06, .35, len);
}

let ac = null, out = null, timer = 0, idle = true;
// Get sound ready while a tap still counts as permission
export function arm() {
  idle = false;
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== 'running') ac.resume()?.catch(() => {});
  } catch {}
}
// The timer isn't running: let the audio hardware sleep (unless it's ringing)
export function rest() { idle = true; if (ac && !out) ac.suspend()?.catch(() => {}); }

// Fade out; any tap or key does this
export function hush() {
  if (!out) return;
  const g = out; out = null; clearTimeout(timer);
  removeEventListener('pointerdown', hush, true); removeEventListener('keydown', hush, true);
  try { g.gain.setTargetAtTime(0, ac.currentTime, .08); } catch {}
  setTimeout(() => { g.disconnect(); if (idle) rest(); }, 600);
}

export async function ring() {
  arm(); if (!ac) return;
  hush();
  const g = out = ac.createGain(); g.connect(ac.destination);
  const asked = Date.now();
  if (ac.state !== 'running') await ac.resume().catch(() => {});
  // The phone held the sound back until a later tap: too late to ring
  if (out !== g || ac.state !== 'running' || Date.now() - asked > 3000) { if (out === g) hush(); return; }
  play(ac, g, ac.currentTime + .05);
  addEventListener('pointerdown', hush, true); addEventListener('keydown', hush, true);
  timer = setTimeout(hush, LENGTH * 1000);
}
