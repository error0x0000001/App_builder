import { useSyncExternalStore } from 'react';

/**
 * Studio mode (admins edit the pages they see) is one switch for the whole app: it lives in the account menu and every page reads it.
 * Remembered per browser; tabs stay in sync through the `storage` event.
 */
const KEY = 'studio-mode';
const listeners = new Set();
const read = () => { try { return localStorage.getItem(KEY) === 'true'; } catch { return false; } };
let current = read();
const emit = () => listeners.forEach((l) => l());
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { current = read(); emit(); } });

export const setStudioMode = (on) => {
  current = Boolean(on);
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage unavailable: still works for this tab */ }
  emit();
};
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

/** [on, setOn] */
export const useStudioMode = () => [useSyncExternalStore(subscribe, () => current, () => false), setStudioMode];
