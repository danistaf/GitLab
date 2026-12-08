import { describe, expect, it } from 'vitest';
import { LESSONS } from '..';
import { applySolve, challengeWorld, lessonWorld } from '../runtime';
import type { CheckCtx } from '../types';

describe.each(LESSONS.map((l) => [l.id, l] as const))('lección %s', (_id, lesson) => {
  it('se puede completar siguiendo los pasos y la solución', () => {
    const ctx: CheckCtx = { commands: [] };
    let w = lessonWorld(lesson);
    lesson.steps.forEach((step, i) => {
      expect(step.check(w, ctx), `el paso ${i + 1} no debería estar hecho antes de empezar`).toBe(false);
      const actions = step.solve ?? (step.command ? [step.command] : []);
      w = applySolve(w, actions, ctx).world;
      expect(step.check(w, ctx), `paso ${i + 1}: ${step.text}`).toBe(true);
    });
    if (lesson.challenge) {
      const ch = lesson.challenge;
      w = challengeWorld(lesson, w);
      const chCtx: CheckCtx = { commands: [] };
      expect(ch.checks.every((c) => c.test(w, chCtx)), 'el reto no debe estar resuelto de entrada').toBe(false);
      const res = applySolve(w, ch.solution, chCtx);
      for (const c of ch.checks) expect(c.test(res.world, chCtx), `reto: ${c.label}\n${res.lines.join('\n')}`).toBe(true);
    }
  });

  it('tiene preguntas bien formadas', () => {
    expect(lesson.quiz.length).toBeGreaterThanOrEqual(2);
    for (const q of lesson.quiz) {
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
    }
  });
});

it('los identificadores son únicos', () => {
  expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
});
