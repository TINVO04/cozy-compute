export const STORAGE_KEYS = {
  SESSION: 'cozy.session',
  LAST_EMAIL: 'cozy.last_email',
  AUTH_STATE: 'cozy.auth_state',
  RECONNECT: 'cozy.reconnect',
  MUTED: 'cozy.muted',
  NO_MUSIC: 'cozy.no-music',
  ZOOM: 'cozy.zoom',
  SKILL_KEYBINDS: 'cozy.skill_keybinds',
  GRAPHICS_QUALITY: 'cozy.graphics_quality',
  TOUCH_MODE: 'cozy.touch_mode',
  MOBILE_TAP_TO_MOVE: 'cozy.mobile_tap_to_move',
  MOBILE_HAPTICS: 'cozy.mobile_haptics',
  MOBILE_LOOK_SENS: 'cozy.mobile_look_sens',
} as const;

function readStorage(kind: 'local' | 'session', key: string): string | null {
  try {
    const store = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    if (!store) return null;
    return store.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(kind: 'local' | 'session', key: string, value: string): void {
  try {
    const store = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    store?.setItem(key, value);
  } catch {
    // Ignore storage quota or strict sandbox SecurityError.
  }
}

function removeStorage(kind: 'local' | 'session', key: string): void {
  try {
    const store = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    store?.removeItem(key);
  } catch {
    // Ignore storage access errors.
  }
}

export const localStore = {
  get: (key: string) => readStorage('local', key),
  set: (key: string, value: string) => writeStorage('local', key, value),
  remove: (key: string) => removeStorage('local', key),
};

export const sessionStore = {
  get: (key: string) => readStorage('session', key),
  set: (key: string, value: string) => writeStorage('session', key, value),
  remove: (key: string) => removeStorage('session', key),
};
