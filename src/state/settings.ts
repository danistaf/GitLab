import { useSyncExternalStore } from 'react';
import { createStore } from './storage';

export interface Settings {
  theme: 'dark' | 'light';
  trainer: boolean;
  present: boolean;
  reduceMotion: boolean;
}

const prefersLight = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches;

export const settingsStore = createStore<Settings>('gitlab.settings.v1', {
  theme: prefersLight ? 'light' : 'dark',
  trainer: false,
  present: false,
  reduceMotion: false,
});

export function applySettings(s: Settings) {
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.present = String(s.present);
  root.dataset.motion = s.reduceMotion ? 'reduce' : 'full';
}

export function useSettings() {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
}

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set((s) => ({ ...s, ...patch }));
  applySettings(settingsStore.get());
}
