import { getBienHoaTime, PHASE_LABELS, type WeatherTelemetry } from '@cozy/game-data';
import { api } from '../lib/api';
import { getCooldownRemainingMs } from '../lib/cooldown';
import { useUi } from '../lib/store';

let snapshot: WeatherTelemetry | null = null;
let receivedAt = 0;
let lastPushAt = 0;

export function acceptWorldWeather(weather: WeatherTelemetry, fromRealtime = true) {
  snapshot = weather;
  receivedAt = performance.now();
  if (fromRealtime) lastPushAt = Date.now();
  useUi.getState().setWeatherTelemetry(weather);
}

export function startWeatherSync() {
  let stopped = false;
  const sync = async (initial = false) => {
    if (stopped) return;
    if (!initial && typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (getCooldownRemainingMs('http:global') > 0) return;
    // Skip redundant HTTP polling if WebSocket already delivered a fresh weather push recently.
    if (!initial && useUi.getState().connection === 'online' && Date.now() - lastPushAt < 55_000) return;
    try {
      const weather = await api<WeatherTelemetry>('/world/weather');
      if (!stopped) acceptWorldWeather(weather, false);
    } catch {
      /* Keep the last server snapshot during brief disconnects. */
    }
  };
  // Defer initial HTTP weather fetch briefly so WebSocket room join push (`weather:updated`)
  // wins without triggering a duplicate HTTP burst on `/` mount or `/admin -> /` return!
  const needsInitial = !snapshot || Date.now() - lastPushAt > 30_000;
  const initialTimer = needsInitial
    ? window.setTimeout(() => {
        if (!stopped && Date.now() - lastPushAt > 15_000) {
          void sync(true);
        }
      }, 900)
    : undefined;
  const poll = window.setInterval(() => void sync(false), 60_000);
  let lastPublishedMinute = '';
  let lastPublishedPhase = '';
  let lastPublishedHourBucket = -1;
  const clock = window.setInterval(() => {
    if (!snapshot) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const hour = snapshot.timeFrozen
      ? snapshot.solarHour
      : (snapshot.solarHour + (performance.now() - receivedAt) / 3_600_000) % 24;
    const time = getBienHoaTime(hour);
    const hourBucket = Math.floor(hour * 100);
    // Avoid re-rendering WorldHud every single second when the visible HH:MM clock, phase, and lighting bucket have not changed.
    if (
      time.timeString === lastPublishedMinute &&
      time.phase === lastPublishedPhase &&
      hourBucket === lastPublishedHourBucket
    ) {
      return;
    }
    lastPublishedMinute = time.timeString;
    lastPublishedPhase = time.phase;
    lastPublishedHourBucket = hourBucket;
    useUi.getState().setWeatherTelemetry({
      ...snapshot,
      solarHour: hour,
      timeString: time.timeString,
      secondsString: time.secondsString,
      timePhase: time.phase,
      phaseLabelVi: PHASE_LABELS[time.phase],
    });
  }, 1000);
  return () => {
    stopped = true;
    if (initialTimer !== undefined) window.clearTimeout(initialTimer);
    window.clearInterval(poll);
    window.clearInterval(clock);
  };
}
