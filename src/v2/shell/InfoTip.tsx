import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './infotip.css';

export interface InfoTipProps {
  /** The tip's text, or a node. */
  children: ReactNode;
  /** What the button is called for a screen reader, for example "What is the run-out year?". */
  label: string;
  className?: string;
}

/** Gap between the button and its popover, and the least distance the popover keeps from the screen edge. */
const GAP_PX = 6;
const EDGE_PX = 8;

/**
 * A small superscript info mark (a 20px target around an 11px icon) with a popover (`role="tooltip"`). The popover opens on click, focus and hover, and
 * closes on Esc and on a click outside it (PLAN_V2_1 A4). Esc is taken here, so it does not also close the view
 * the tip sits in.
 */
export function InfoTip({ children, label, className }: InfoTipProps) {
  const id = useId();
  const tipId = `${id}-tip`;
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;

  const close = useCallback(() => {
    setHover(false);
    setFocus(false);
    setPinned(false);
  }, []);

  // Keep the popover on screen: fixed, under the button, nudged in from the right and left edges.
  useLayoutEffect(() => {
    const b = button.current;
    const t = tip.current;
    if (!open || !b || !t) return;
    const r = b.getBoundingClientRect();
    const w = t.offsetWidth;
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, EDGE_PX), Math.max(EDGE_PX, window.innerWidth - w - EDGE_PX));
    t.style.left = `${left}px`;
    t.style.top = `${r.bottom + GAP_PX}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // the view behind the tip keeps its own Esc for the next press
      close();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && (button.current?.contains(e.target) || tip.current?.contains(e.target))) return;
      close();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, close]);

  return (
    <span className={['v2-infotip', className].filter(Boolean).join(' ')}>
      <button
        ref={button}
        type="button"
        className="v2-infotip-btn"
        aria-label={label}
        aria-describedby={tipId}
        aria-expanded={open}
        onClick={() => setPinned((p) => !p)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2">
          <circle cx="6" cy="6" r="5.2" />
          <path d="M6 5.3v3.2" strokeLinecap="round" />
          <circle cx="6" cy="3.5" r="0.45" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <span
        ref={tip}
        id={tipId}
        role="tooltip"
        className="v2-infotip-pop"
        hidden={!open}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        {children}
      </span>
    </span>
  );
}
