import type { World } from './types';
import { findRepo } from './repo';

export const HOME = '/home/alumno';

export interface WorldOptions {
  /** user.name y user.email ya configurados */
  configured?: boolean;
  /** Git instalado (por defecto sí) */
  installed?: boolean;
  /** carpeta inicial (relativa a HOME); se crea si no existe */
  dir?: string;
}

export function createWorld(opts: WorldOptions = {}): World {
  const w: World = {
    home: HOME,
    cwd: HOME,
    files: {},
    dirs: [HOME],
    repos: {},
    objects: {},
    globalConfig: {},
    clock: Date.UTC(2026, 0, 12, 9, 0, 0) / 1000,
    seq: 0,
    github: { user: 'alumno', repos: {} },
    installed: opts.installed ?? true,
  };
  if (opts.configured ?? true) {
    w.globalConfig['user.name'] = 'Alumno';
    w.globalConfig['user.email'] = 'alumno@ejemplo.com';
  }
  if (opts.dir) {
    const d = `${HOME}/${opts.dir}`;
    w.dirs.push(d);
    w.cwd = d;
  }
  return w;
}

/** Repositorio de la carpeta actual (o null). */
export function currentRepo(w: World) {
  return findRepo(w, w.cwd);
}
