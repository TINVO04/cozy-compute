import { useEffect, useState } from 'react';

/**
 * Callback ref + one-shot visibility flag for lazy canvas work.
 *
 * A wardrobe/shop grid can mount 60-89 cards; rendering every thumbnail immediately freezes the
 * main thread. Attach the returned `ref` to the card element and gate expensive work on `inView`:
 * it flips to `true` the first time the element scrolls within `rootMargin` of the viewport, then
 * the observer disconnects. Environments without `IntersectionObserver` (SSR, unit tests) resolve
 * as visible immediately so cards never stay permanently blank.
 */
export function useInViewOnce<T extends HTMLElement>(rootMargin = '256px') {
  const [element, setElement] = useState<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (inView || !element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, inView, rootMargin]);

  return { ref: setElement, inView };
}
