/**
 * Lightweight 2D-game -> 3D-tour navigation bridge.
 * Deliberately imports ZERO Three.js or React modules so the 2D Phaser bundle never pulls in `three`.
 */

export const VIETPRODEV_TOUR_ROUTE = '/tour?from=game&room=mat-tien-cong-ty';

/**
 * Maps a 2D Town interaction zone ID to an external client-side React Router path when applicable.
 * Returns `null` for standard Colyseus 2D scenes/panels.
 */
export function resolveZoneExternalRoute(zoneId: string | null | undefined): string | null {
  if (zoneId === 'vietprodev') {
    return VIETPRODEV_TOUR_ROUTE;
  }
  return null;
}

/**
 * Formats the back-navigation button label on `/tour` based on the `?from=` query parameter.
 */
export function getTourBackLabel(search: string): string {
  const sp = new URLSearchParams(search);
  return sp.get('from') === 'game' ? 'Quay lại Thị trấn 2D' : 'Quay lại game';
}
