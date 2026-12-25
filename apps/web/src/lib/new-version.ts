import { useEffect, useState } from 'react';
import { useUi } from './store';

/** The built script a page starts from; its name changes with every release. Null on a development page. */
export const buildOf = (html: string): string | null => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;

const EVERY_MS = 5 * 60_000;

/** True once the server hands out another build than the one this tab is running. */
export function useNewVersion(): boolean {
  const [fresh, setFresh] = useState(false);
  const connection = useUi((s) => s.connection);
  useEffect(() => {
    const mine = buildOf(document.documentElement.innerHTML);
    if (!mine || fresh) return;
    const look = async () => {
      if (document.hidden) return;
      const page = await fetch('/', { cache: 'no-store' })
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => '');
      const served = buildOf(page);
      if (served && served !== mine) setFresh(true);
    };
    // A release restarts the servers, so coming back online is when a new build is most likely.
    if (connection === 'online') void look();
    document.addEventListener('visibilitychange', look);
    const timer = setInterval(look, EVERY_MS);
    return () => {
      document.removeEventListener('visibilitychange', look);
      clearInterval(timer);
    };
  }, [connection, fresh]);
  return fresh;
}
