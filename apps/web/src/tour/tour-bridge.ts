/**
 * Lightweight 2D-game -> 3D-tour navigation bridge.
 * Deliberately imports ZERO Three.js or React modules so the 2D Phaser bundle never pulls in `three`.
 */

export const VIETPRODEV_TOUR_ROUTE = '/tour?from=game&room=mat-tien-cong-ty';
export const DNTU_TOUR_ROUTE = '/tour/dntu?from=game&room=cong-chinh';
export const DNTU_HORROR_ROUTE = '/horror/dntu?from=game';

export const VIETPRODEV_MANIFEST_URL = '/tour/manifest.json';
export const DNTU_MANIFEST_URL = '/tour-dntu/manifest.json';

/**
 * Resolves the static client-side tour manifest URL for `/tour` routes.
 * Defaults cleanly to VietProDev (`/tour/manifest.json`).
 */
export function resolveTourManifestUrl(pathname: string, search = ''): string {
  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '');
  if (normalizedPath === '/tour/dntu' || normalizedPath.startsWith('/tour/dntu/')) {
    return DNTU_MANIFEST_URL;
  }
  const sp = new URLSearchParams(search);
  if (sp.get('site')?.trim().toLowerCase() === 'dntu') {
    return DNTU_MANIFEST_URL;
  }
  return VIETPRODEV_MANIFEST_URL;
}

/**
 * Maps a 2D Town interaction zone ID to an external client-side React Router path when applicable.
 * Returns `null` for standard Colyseus 2D scenes/panels.
 */
export function resolveZoneExternalRoute(zoneId: string | null | undefined): string | null {
  if (zoneId === 'vietprodev') {
    return VIETPRODEV_TOUR_ROUTE;
  }
  if (zoneId === 'dntu') {
    return DNTU_TOUR_ROUTE;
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
