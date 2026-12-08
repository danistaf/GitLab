import { PHASE1 } from './phase1';
import { PHASE2 } from './phase2';
import { PHASE3 } from './phase3';
import { PHASE4 } from './phase4';
import { PHASE5 } from './phase5';
import { PHASE6 } from './phase6';
import { PHASE7 } from './phase7';
import { PHASE8 } from './phase8';
import { PHASE9 } from './phase9';
import { PHASE10 } from './phase10';
import type { Lesson, Phase } from './types';

export const PHASES: Phase[] = [
  { id: 1, title: 'Primeros pasos', summary: 'Qué es el control de versiones, Git frente a GitHub, instalación y configuración.', icon: '🚀' },
  { id: 2, title: 'Tu primer repositorio', summary: 'init, status, add, commit, log, diff y .gitignore.', icon: '📦' },
  { id: 3, title: 'Deshacer cambios', summary: 'restore, amend, reset y revert: cuándo usar cada uno.', icon: '↩️' },
  { id: 4, title: 'Ramas', summary: 'branch, switch, merge y resolución de conflictos.', icon: '🌿' },
  { id: 5, title: 'Herramientas avanzadas', summary: 'rebase, cherry-pick, stash y etiquetas.', icon: '🧰' },
  { id: 6, title: 'GitHub y remotos', summary: 'Crear un repositorio, remote, push, pull, fetch y clone.', icon: '☁️' },
  { id: 7, title: 'Colaboración', summary: 'Forks, pull requests, revisiones e issues.', icon: '🤝' },
  { id: 8, title: 'Flujos y buenas prácticas', summary: 'GitHub Flow, buenos commits y un buen README.', icon: '🧭' },
  { id: 9, title: 'Publicar y automatizar', summary: 'GitHub Pages y una introducción a GitHub Actions.', icon: '🌐' },
  { id: 10, title: 'Rescate', summary: 'reflog y cómo salir de los apuros más típicos.', icon: '🛟' },
];

export const LESSONS: Lesson[] = [...PHASE1, ...PHASE2, ...PHASE3, ...PHASE4, ...PHASE5, ...PHASE6, ...PHASE7, ...PHASE8, ...PHASE9, ...PHASE10];

export function lessonById(id: string) {
  return LESSONS.find((l) => l.id === id);
}

export function lessonsOfPhase(phase: number) {
  return LESSONS.filter((l) => l.phase === phase);
}

export function neighbours(id: string) {
  const i = LESSONS.findIndex((l) => l.id === id);
  return { prev: LESSONS[i - 1], next: LESSONS[i + 1], index: i };
}
