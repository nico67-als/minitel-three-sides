/** One steady tone. `freq` 0 is silence. */
export interface Segment {
  freq: number;
  seconds: number;
}

// V.23 uses 1300 Hz and 2100 Hz as its two line frequencies; 2100 Hz is also the answer tone.
const MARK = 1300;
const SPACE = 2100;
const BURST_STEPS = 40;
const BURST_SECONDS = 0.04;
const VOLUME = 0.15;

/** Handshake: answer tone, short gap, carrier, a burst of data (fixed pseudo-random bits), carrier. */
export function handshakeScript(): Segment[] {
  const segments: Segment[] = [
    { freq: SPACE, seconds: 1.3 },
    { freq: 0, seconds: 0.15 },
    { freq: MARK, seconds: 0.4 },
  ];
  let bits = 0x2f6b; // fixed seed: the same sound every time
  for (let i = 0; i < BURST_STEPS; i++) {
    bits = (bits * 75 + 74) % 65537;
    segments.push({ freq: bits & 1 ? SPACE : MARK, seconds: BURST_SECONDS });
  }
  segments.push({ freq: MARK, seconds: 0.5 });
  return segments;
}

export const totalSeconds = (segments: Segment[]): number => segments.reduce((t, s) => t + s.seconds, 0);

/**
 * Plays the handshake with Web Audio (no audio file). Resolves when it ends.
 * Resolves early if audio is missing or blocked, so connecting never hangs on sound.
 */
export async function playHandshake(): Promise<void> {
  const Ctx = typeof AudioContext === "undefined" ? undefined : AudioContext;
  if (!Ctx) return;
  const script = handshakeScript();
  const duration = totalSeconds(script);
  const ctx = new Ctx();
  try {
    await ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    let t = ctx.currentTime + 0.05;
    for (const seg of script) {
      osc.frequency.setValueAtTime(seg.freq || MARK, t);
      gain.gain.setTargetAtTime(seg.freq ? VOLUME : 0, t, 0.004); // short ramp: no clicks
      t += seg.seconds;
    }
    gain.gain.setTargetAtTime(0, t, 0.004);
    const ended = new Promise<void>((resolve) => {
      osc.onended = () => resolve();
    });
    osc.start();
    osc.stop(t + 0.05);
    // Safety net in case the context never advances.
    await Promise.race([ended, new Promise<void>((r) => setTimeout(r, (duration + 1) * 1000))]);
  } finally {
    void ctx.close().catch(() => undefined);
  }
}
