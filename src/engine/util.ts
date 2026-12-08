import type { Files } from './types';

/** Error controlado de un comando: se muestra en rojo y, opcionalmente, con una pista en español. */
export class GitError extends Error {
  hint?: string;
  constructor(message: string, hint?: string) {
    super(message);
    this.hint = hint;
  }
}

export function fail(message: string, hint?: string): never {
  throw new GitError(message, hint);
}

function fnv(str: string, seed: number): number {
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Hash de 40 caracteres hexadecimales, determinista (no es SHA-1 real). */
export function hash40(input: string): string {
  let out = '';
  for (let i = 0; i < 5; i++) out += fnv(input, i * 0x9e3779b1).toString(16).padStart(8, '0');
  return out;
}

export const short = (id: string) => id.slice(0, 7);

export function clone<T>(v: T): T {
  return structuredClone(v);
}

/* ---------------- Rutas ---------------- */

export function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const p of path.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return '/' + parts.join('/');
}

export function resolvePath(cwd: string, home: string, p: string): string {
  if (p === '~') return home;
  if (p.startsWith('~/')) return normalizePath(home + '/' + p.slice(2));
  if (p.startsWith('/')) return normalizePath(p);
  return normalizePath(cwd + '/' + p);
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}

export function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

/** Ruta relativa de `abs` dentro de `root` o null si está fuera. */
export function relativeTo(root: string, abs: string): string | null {
  if (abs === root) return '';
  if (root === '/') return abs.slice(1);
  if (abs.startsWith(root + '/')) return abs.slice(root.length + 1);
  return null;
}

export function prettyPath(home: string, p: string): string {
  if (p === home) return '~';
  if (p.startsWith(home + '/')) return '~' + p.slice(home.length);
  return p;
}

/* ---------------- Globs ---------------- */

export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if ('.+^$(){}|[]\\'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}

export function hasGlob(s: string): boolean {
  return /[*?]/.test(s);
}

/* ---------------- .gitignore ---------------- */

interface IgnoreRule {
  re: RegExp;
  negate: boolean;
  dirOnly: boolean;
  anchored: boolean;
}

export function parseIgnore(text: string | undefined): IgnoreRule[] {
  if (!text) return [];
  const rules: IgnoreRule[] = [];
  for (let raw of text.split('\n')) {
    raw = raw.trim();
    if (!raw || raw.startsWith('#')) continue;
    let negate = false;
    if (raw.startsWith('!')) {
      negate = true;
      raw = raw.slice(1);
    }
    let dirOnly = false;
    if (raw.endsWith('/')) {
      dirOnly = true;
      raw = raw.slice(0, -1);
    }
    const anchored = raw.includes('/');
    if (raw.startsWith('/')) raw = raw.slice(1);
    rules.push({ re: globToRegExp(raw), negate, dirOnly, anchored });
  }
  return rules;
}

/** ¿Está ignorada la ruta relativa `path` según las reglas? */
export function isIgnored(rules: IgnoreRule[], path: string): boolean {
  if (!rules.length) return false;
  const segs = path.split('/');
  let ignored = false;
  for (const r of rules) {
    let match = false;
    // Comprueba cada prefijo de directorio y la ruta completa
    for (let i = 1; i <= segs.length; i++) {
      const isDir = i < segs.length;
      if (r.dirOnly && !isDir) continue;
      const candidate = segs.slice(0, i).join('/');
      if (r.anchored ? r.re.test(candidate) : r.re.test(segs[i - 1])) {
        match = true;
        break;
      }
    }
    if (match) ignored = !r.negate;
  }
  return ignored;
}

/* ---------------- Fechas ---------------- */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function gitDate(t: number): string {
  const d = new Date(t * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(
    d.getUTCMinutes(),
  )}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} +0100`;
}

export function relativeTime(now: number, t: number): string {
  const s = Math.max(0, now - t);
  if (s < 60) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} días`;
}

/* ---------------- Ficheros ---------------- */

export function filesEqual(a: Files, b: Files): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k in b && a[k] === b[k]);
}

export function sortedKeys(o: object): string[] {
  return Object.keys(o).sort();
}

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Distancia de edición para sugerir comandos parecidos. */
export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
