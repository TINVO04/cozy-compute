let watch: ResizeObserver | undefined;

/** A ref for the row of buttons at home: what stands above it needs to know how many lines it takes. */
export function measureHomeBar(bar: HTMLElement | null): void {
  watch?.disconnect();
  watch = undefined;
  const { style } = document.documentElement;
  if (!bar || typeof ResizeObserver === 'undefined') return void style.removeProperty('--home-bar');
  watch = new ResizeObserver(() => style.setProperty('--home-bar', `${bar.offsetHeight}px`));
  watch.observe(bar);
}
