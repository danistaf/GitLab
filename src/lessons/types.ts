import type { World, WorldOptions } from '../engine';

export type Panel = 'graph' | 'areas' | 'github' | 'remote';

export interface CheckCtx {
  /** comandos escritos por el alumno en esta lección (en orden) */
  commands: string[];
}

export type CheckFn = (w: World, ctx: CheckCtx) => boolean;

/** Acción de solución: un comando de terminal o una acción sobre el mundo (p. ej. en GitHub). */
export type SolveAction = string | { label: string; apply: (w: World) => void };

export interface GuidedStep {
  /** instrucción en markdown ligero */
  text: string;
  /** comando sugerido (se puede insertar en la terminal con un clic) */
  command?: string;
  check: CheckFn;
  /** cómo resolver el paso si no basta con `command` */
  solve?: SolveAction[];
  /** explicación que aparece al completar el paso */
  done?: string;
}

export interface Check {
  label: string;
  test: CheckFn;
}

export interface Challenge {
  prompt: string;
  /** prepara un escenario nuevo para el reto (si no, continúa el de los pasos) */
  setup?: (w: World) => void;
  world?: WorldOptions;
  checks: Check[];
  hints: string[];
  solution: SolveAction[];
}

export interface QuizQuestion {
  q: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface Lesson {
  id: string;
  phase: number;
  title: string;
  minutes: number;
  /** qué vas a aprender, una frase */
  goal: string;
  theory: string;
  world?: WorldOptions;
  setup?: (w: World) => void;
  panels?: Panel[];
  steps: GuidedStep[];
  challenge?: Challenge;
  quiz: QuizQuestion[];
  trainer: { objectives: string[]; mistakes: string[]; tips?: string };
}

export interface Phase {
  id: number;
  title: string;
  summary: string;
  icon: string;
}
