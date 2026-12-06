/**
 * sound.ts: a quiet, low "mouse click" when you click buttons.
 *
 * Synthesised with the Web Audio API, so there's no audio file to download.
 * Each click is a ~10 ms burst of band-passed noise (the sharp "tick" of the
 * switch, around 2 kHz) layered with a soft low "thock" (a sine falling from
 * ~160 Hz to ~90 Hz over ~30 ms). It's deliberately very quiet, and anyone can
 * switch it off with the speaker button. The choice is remembered.
 */
const KEY = "cartex:sound";
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

export const soundEnabled = (): boolean => localStorage.getItem(KEY) !== "off";

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

export function playClick(): void {
  if (!soundEnabled()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;

    // (a) the tick: ~10 ms of random noise, created once and cached
    if (!noise) {
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.01), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2000; // brighter, less muffled
    band.Q.value = 0.8;
    const tickGain = ctx.createGain();
    tickGain.gain.setValueAtTime(0.08, t);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    src.connect(band).connect(tickGain).connect(ctx.destination);
    src.start(t);

    // (b) the thock: a soft low sine dropping 160 -> 90 Hz
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.03);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.04, t + 0.003); // lighter body
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    osc.connect(bodyGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
  } catch {
    /* audio unavailable: stay silent */
  }
}

const CLICKABLE = "button, a[href], summary, select, input[type=checkbox], input[type=radio], [role=button]";

/** One listener for the whole page: any clickable element ticks. */
export function installClickSounds(): void {
  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (ev.button !== 0) return;
      const target = (ev.target as Element | null)?.closest?.(CLICKABLE) as HTMLButtonElement | null;
      if (target && !target.disabled) playClick();
    },
    { capture: true, passive: true },
  );
}

const ICON_ON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18.5 7a8 8 0 0 1 0 10"/></svg>`;
const ICON_OFF = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>`;

export function mountSoundToggle(btn: HTMLElement): void {
  const sync = () => {
    const on = soundEnabled();
    btn.innerHTML = on ? ICON_ON : ICON_OFF; // constant SVG only
    btn.setAttribute("aria-pressed", String(on));
    btn.title = on ? "Click sounds: on" : "Click sounds: off";
  };
  btn.setAttribute("aria-label", "Click sounds");
  btn.addEventListener("click", () => {
    setSoundEnabled(!soundEnabled());
    sync();
  });
  sync();
}
