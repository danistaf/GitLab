import { clone, createWorld, execute, type World } from '../engine';
import type { CheckCtx, Lesson, SolveAction } from './types';

export function lessonWorld(lesson: Lesson): World {
  const w = createWorld(lesson.world ?? { dir: 'proyecto' });
  lesson.setup?.(w);
  return w;
}

export function challengeWorld(lesson: Lesson, current: World): World {
  const ch = lesson.challenge;
  if (!ch?.setup && !ch?.world) return current;
  const w = createWorld(ch.world ?? lesson.world ?? { dir: 'proyecto' });
  ch.setup?.(w);
  return w;
}

/** Aplica acciones de solución; devuelve el mundo final y los comandos usados. */
export function applySolve(world: World, actions: SolveAction[], ctx: CheckCtx): { world: World; lines: string[] } {
  let w = world;
  const lines: string[] = [];
  for (const a of actions) {
    if (typeof a === 'string') {
      const r = execute(w, a);
      w = r.world;
      ctx.commands.push(a);
      lines.push(...r.lines.map((l) => l.text));
    } else {
      const c = clone(w);
      a.apply(c);
      w = c;
      ctx.commands.push(`# ${a.label}`);
    }
  }
  return { world: w, lines };
}

export function solveLabel(a: SolveAction) {
  return typeof a === 'string' ? a : `(${a.label})`;
}
