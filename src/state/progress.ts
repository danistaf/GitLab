import { useSyncExternalStore } from 'react';
import { createStore } from './storage';

export interface LessonProgress {
  steps: number;
  challenge: boolean;
  quiz: boolean;
  done: boolean;
  completedAt?: number;
}

export interface Progress {
  lessons: Record<string, LessonProgress>;
  lastLesson?: string;
}

export const progressStore = createStore<Progress>('gitlab.progress.v1', { lessons: {} });

export function useProgress() {
  return useSyncExternalStore(progressStore.subscribe, progressStore.get);
}

export function updateLesson(id: string, patch: Partial<LessonProgress>) {
  progressStore.set((p) => {
    const prev = p.lessons[id] ?? { steps: 0, challenge: false, quiz: false, done: false };
    const next = { ...prev, ...patch };
    if (next.done && !prev.done) next.completedAt = Date.now();
    return { ...p, lastLesson: id, lessons: { ...p.lessons, [id]: next } };
  });
}

export function resetProgress() {
  progressStore.set({ lessons: {} });
}

export function importProgress(data: unknown): boolean {
  if (!data || typeof data !== 'object' || !('lessons' in data)) return false;
  progressStore.set(data as Progress);
  return true;
}
