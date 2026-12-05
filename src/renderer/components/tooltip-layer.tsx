import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Inkdrop v6 replaced the system tooltip, which appears late and flickers,
// with its own. This layer does the same for every element with a `title`,
// plugins included: while hovered, the title moves aside so the system one
// stays hidden, and comes back afterwards.

const delay = 500;

interface Shown {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

function titled(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest<HTMLElement>('[title]');
  return element?.title.trim() ? element : null;
}

export function TooltipLayer() {
  const [shown, setShown] = useState<Shown | null>(null);
  const current = useRef<{ element: HTMLElement; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const restore = () => {
      window.clearTimeout(timer.current);
      const active = current.current;
      current.current = null;
      setShown(null);
      if (!active) return;
      const { element, text } = active;
      // React may have put the title back itself while it was hidden.
      if (!element.hasAttribute('title')) element.setAttribute('title', text);
      if (element.dataset.tooltipLabel === 'true') {
        element.removeAttribute('aria-label');
        delete element.dataset.tooltipLabel;
      }
    };
    const over = (event: MouseEvent) => {
      // Moving within the hovered control keeps its tooltip.
      if (
        event.target instanceof Node &&
        current.current?.element.contains(event.target)
      )
        return;
      const element = titled(event.target);
      if (!element || element === current.current?.element) return;
      restore();
      const text = element.title.trim();
      // Keep the accessible name the title gives an icon-only control.
      if (
        !element.textContent?.trim() &&
        !element.hasAttribute('aria-label') &&
        !element.hasAttribute('aria-labelledby')
      ) {
        element.setAttribute('aria-label', text);
        element.dataset.tooltipLabel = 'true';
      }
      element.removeAttribute('title');
      current.current = { element, text };
      timer.current = window.setTimeout(() => {
        const box = element.getBoundingClientRect();
        const above = box.bottom + 32 > window.innerHeight;
        setShown({
          text,
          x: box.left + box.width / 2,
          y: above ? box.top - 6 : box.bottom + 6,
          above,
        });
      }, delay);
    };
    const out = (event: MouseEvent) => {
      const active = current.current;
      if (!active) return;
      const next = event.relatedTarget;
      if (next instanceof Node && active.element.contains(next)) return;
      restore();
    };
    const hide = () => {
      window.clearTimeout(timer.current);
      setShown(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('mouseout', out);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('keydown', key);
    window.addEventListener('blur', restore);
    window.addEventListener('scroll', hide, true);
    return () => {
      restore();
      document.removeEventListener('mouseover', over);
      document.removeEventListener('mouseout', out);
      document.removeEventListener('mousedown', hide, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('blur', restore);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!shown) return null;
  return createPortal(
    <div
      className="app-tooltip"
      role="tooltip"
      data-placement={shown.above ? 'top' : 'bottom'}
      style={{ left: shown.x, top: shown.y }}
    >
      {shown.text}
    </div>,
    document.body,
  );
}
