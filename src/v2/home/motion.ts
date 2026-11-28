/*
 * The home's two timed moments, framework-free: the headline's load fade and the selection ripple (DESIGN_V2
 * "Motion"). Live, they run on the Web Animations API with no fill afterwards. Frozen (`?freeze=<s>`), they are
 * drawn at that second and stay.
 */
import { clamp01 } from '../motion/easing';
import {
  EASE_OUT_CSS,
  easeOut,
  LOAD_FADE_MS,
  LOAD_HEADLINE_DELAY_MS,
  REDUCED_CROSSFADE_MS,
  RIPPLE_MS,
  RIPPLE_OPACITY_FROM,
  RIPPLE_OPACITY_TO,
  RIPPLE_RADIUS_FROM_PX,
  RIPPLE_RADIUS_TO_PX,
} from '../motion/tokens';

const canAnimate = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement && typeof el.animate === 'function';

/**
 * Page load: the headline and the search fade in (`--ease-out`, after `LOAD_HEADLINE_DELAY_MS`). The map does not
 * move or fade (PLAN_V2_1 C1). Reduced motion: the same fade over the 150 ms crossfade.
 */
export function playLoad(lead: HTMLElement | null, freezeS: number | null, reduced: boolean) {
  const ms = reduced ? REDUCED_CROSSFADE_MS : LOAD_FADE_MS;
  if (freezeS !== null) {
    const pl = easeOut(clamp01((freezeS * 1000 - LOAD_HEADLINE_DELAY_MS) / ms));
    if (lead && pl < 1) lead.style.opacity = String(pl);
    return;
  }
  if (canAnimate(lead)) {
    lead.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: ms,
      delay: LOAD_HEADLINE_DELAY_MS,
      easing: EASE_OUT_CSS,
      fill: 'backwards',
    });
  }
}

/** The ring's diameter at the end of the ripple, px. */
export const RIPPLE_DIAMETER_PX = RIPPLE_RADIUS_TO_PX * 2;

/** One ring from the mine: radius 0 to 28px, opacity 0.5 to 0, 700 ms, once. Not under reduced motion. */
export function playRipple(el: HTMLElement | null, x: number, y: number): void {
  if (!canAnimate(el)) return;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.getAnimations().forEach((a) => a.cancel());
  const scaleFrom = RIPPLE_RADIUS_FROM_PX / RIPPLE_RADIUS_TO_PX;
  el.animate(
    [
      { opacity: RIPPLE_OPACITY_FROM, transform: `translate(-50%, -50%) scale(${scaleFrom})` },
      { opacity: RIPPLE_OPACITY_TO, transform: 'translate(-50%, -50%) scale(1)' },
    ],
    { duration: RIPPLE_MS, easing: EASE_OUT_CSS },
  );
}
