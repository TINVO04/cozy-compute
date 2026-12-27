import { useEffect, type RefObject } from 'react';

const REACHABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Keeps Tab going round inside a dialog that covers the rest, and gives the focus back to whoever
 * had it once the dialog is gone. Call it before anything that moves the focus into the dialog.
 */
export function useFocusKept(box: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !box.current) return;
      const at = document.activeElement;
      // Another dialog lies on top and looks after its own.
      if (at && at !== document.body && !box.current.contains(at)) return;
      const nodes = [...box.current.querySelectorAll<HTMLElement>(REACHABLE)].filter(
        (n) => n.tabIndex >= 0 && !n.hasAttribute('disabled'),
      );
      const [first, last] = [nodes[0], nodes[nodes.length - 1]];
      if (!first || !last) return e.preventDefault();
      const outside = !at || at === document.body || at === box.current;
      if (e.shiftKey ? !outside && at !== first : !outside && at !== last) return;
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      before?.focus?.({ preventScroll: true });
    };
  }, [box]);
}
