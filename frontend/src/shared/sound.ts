/**
 * sound.ts: a quiet, soft "tick" when you click buttons.
 *
 * The sound is synthesised with the Web Audio API (a short, low-passed
 * blip), so there's no audio file to download. It's deliberately very
 * quiet, and anyone can switch it off with the speaker button. The
 * choice is remembered.
 */
const KEY = "cartex:sound";
let ctx: AudioContext | null = null;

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

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.035);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.004); // soft: 5% volume
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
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
