import type { CSSProperties } from 'react';

/**
 * Task 44 — HUD avatar placeholder.
 *
 * The player asked for a plain white avatar in the HUD ("để avatar trắng đi"): a clean solid-white
 * user silhouette instead of any character art. It renders no character pixels and touches no
 * canvas/renderer, so it never re-bakes the LPC or chibi portrait.
 */
export function BlankAvatar({
  className,
  style,
  label = 'Ảnh đại diện',
}: {
  className?: string;
  style?: CSSProperties;
  label?: string;
}) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 32 32"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <circle cx="16" cy="11.5" r="5.5" fill="#ffffff" />
      <path d="M5 30c0-6.6 4.9-11 11-11s11 4.4 11 11z" fill="#ffffff" />
    </svg>
  );
}
