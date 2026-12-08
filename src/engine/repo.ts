import type { Commit, Files, Repo, World } from './types';
import { fail, hash40, isIgnored, parseIgnore, relativeTo, short } from './util';

export const AUTHOR_FALLBACK = { name: 'Alumno', email: 'alumno@ejemplo.com' };

/* ---------------- Localizar repos ---------------- */

export function findRepo(world: World, dir: string): Repo | null {
  let best: Repo | null = null;
  for (const root of Object.keys(world.repos)) {
    if (relativeTo(root, dir) !== null && (!best || root.length > best.root.length)) best = world.repos[root];
  }
  return best;
}

export function requireRepo(world: World): Repo {
  const repo = findRepo(world, world.cwd);
  if (!repo)
    fail(
      'fatal: not a git repository (or any of the parent directories): .git',
      'Esta carpeta no es un repositorio. Usa «git init» para crear uno o «cd» para ir a la carpeta del proyecto.',
    );
  return repo;
}

export function newRepo(root: string, branch: string): Repo {
  return {
    root,
    index: {},
    branches: {},
    head: { kind: 'branch', name: branch },
    tags: {},
    config: {},
    reflog: [],
    stash: [],
    remotes: {},
    remoteBranches: {},
    upstream: {},
    op: null,
    prevBranch: null,
    origHead: null,
  };
}

/* ---------------- Configuración ---------------- */

export function getConfig(world: World, repo: Repo | null, key: string): string | undefined {
  return repo?.config[key] ?? world.globalConfig[key];
}

export function identity(world: World, repo: Repo | null) {
  const name = getConfig(world, repo, 'user.name');
  const email = getConfig(world, repo, 'user.email');
  if (!name || !email)
    fail(
      [
        'Author identity unknown',
        '',
        '*** Please tell me who you are.',
        '',
        'Run',
        '',
        '  git config --global user.email "you@example.com"',
        '  git config --global user.name "Your Name"',
        '',
        'fatal: unable to auto-detect email address',
      ].join('\n'),
      'Git necesita saber quién firma los commits. Configura tu nombre y tu correo con git config --global.',
    );
  return { name, email };
}

/* ---------------- HEAD, ramas y commits ---------------- */

export function headId(repo: Repo): string | null {
  return repo.head.kind === 'branch' ? (repo.branches[repo.head.name] ?? null) : repo.head.id;
}

export function currentBranch(repo: Repo): string | null {
  return repo.head.kind === 'branch' ? repo.head.name : null;
}

export function getCommit(world: World, id: string): Commit {
  const c = world.objects[id];
  if (!c) fail(`fatal: bad object ${id}`);
  return c;
}

export function treeOf(world: World, id: string | null): Files {
  return id ? world.objects[id]?.tree ?? {} : {};
}

export function headTree(world: World, repo: Repo): Files {
  return treeOf(world, headId(repo));
}

export function firstLine(msg: string) {
  return msg.split('\n')[0];
}

export function createCommit(
  world: World,
  repo: Repo | null,
  data: { tree: Files; parents: string[]; message: string; author?: string; email?: string; time?: number },
): string {
  const who = data.author && data.email ? { name: data.author, email: data.email } : identity(world, repo);
  world.clock += 60 + (world.seq % 7) * 13;
  world.seq++;
  const time = data.time ?? world.clock;
  const id = hash40(JSON.stringify([data.parents, data.tree, data.message, who.name, time, world.seq]));
  world.objects[id] = {
    id,
    parents: [...data.parents],
    message: data.message,
    author: who.name,
    email: who.email,
    time,
    tree: { ...data.tree },
  };
  return id;
}

export function addReflog(repo: Repo, id: string, message: string) {
  repo.reflog.unshift({ id, message });
  if (repo.reflog.length > 200) repo.reflog.pop();
}

/** Avanza HEAD (y la rama actual, si la hay) a `id`. */
export function advanceHead(repo: Repo, id: string, reflogMsg: string) {
  if (repo.head.kind === 'branch') repo.branches[repo.head.name] = id;
  else repo.head = { kind: 'detached', id };
  addReflog(repo, id, reflogMsg);
}

/* ---------------- Grafo ---------------- */

export function reachable(world: World, starts: (string | null | undefined)[]): Set<string> {
  const seen = new Set<string>();
  const stack = starts.filter((s): s is string => !!s && !!world.objects[s]);
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const p of world.objects[id]?.parents ?? []) stack.push(p);
  }
  return seen;
}

/** ¿`a` es antecesor de `b` (o el mismo commit)? */
export function isAncestor(world: World, a: string, b: string): boolean {
  return reachable(world, [b]).has(a);
}

export function mergeBase(world: World, a: string, b: string): string | null {
  const ancA = reachable(world, [a]);
  const common = [...reachable(world, [b])].filter((id) => ancA.has(id));
  if (!common.length) return null;
  // El mejor antecesor común es el que no es antecesor de otro común
  const best = common.filter((c) => !common.some((o) => o !== c && isAncestor(world, c, o)));
  best.sort((x, y) => world.objects[y].time - world.objects[x].time);
  return best[0];
}

/** Commits ordenados del más reciente al más antiguo (los hijos siempre antes que los padres). */
export function sortCommits(world: World, ids: Iterable<string>): string[] {
  return [...ids].sort((x, y) => world.objects[y].time - world.objects[x].time || (x < y ? -1 : 1));
}

/** Todas las referencias de un repo, para el grafo y el reflog. */
export function repoRefTargets(world: World, repo: Repo): string[] {
  return [
    headId(repo),
    ...Object.values(repo.branches),
    ...Object.values(repo.remoteBranches),
    ...Object.values(repo.tags).map((t) => t.target),
    ...repo.stash.map((s) => s.base),
  ].filter((x): x is string => !!x && !!world.objects[x]);
}

export function decorations(repo: Repo): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (id: string | null | undefined, label: string) => {
    if (!id) return;
    if (!map.has(id)) map.set(id, []);
    map.get(id)!.push(label);
  };
  const hid = headId(repo);
  if (repo.head.kind === 'detached') add(hid, 'HEAD');
  for (const [name, id] of Object.entries(repo.branches)) {
    add(id, repo.head.kind === 'branch' && repo.head.name === name ? `HEAD -> ${name}` : name);
  }
  // Pon HEAD -> rama primero
  for (const labels of map.values()) labels.sort((x, y) => (y.startsWith('HEAD') ? 1 : 0) - (x.startsWith('HEAD') ? 1 : 0));
  for (const [name, id] of Object.entries(repo.remoteBranches)) add(id, name);
  for (const t of Object.values(repo.tags)) add(t.target, `tag: ${t.name}`);
  return map;
}

/* ---------------- Resolución de revisiones ---------------- */

export function resolveRef(world: World, repo: Repo, name: string): string | null {
  if (name === 'HEAD' || name === '@') return headId(repo);
  if (name === 'ORIG_HEAD') return repo.origHead;
  if (repo.branches[name]) return repo.branches[name];
  if (repo.tags[name]) return repo.tags[name].target;
  if (repo.remoteBranches[name]) return repo.remoteBranches[name];
  if (name.startsWith('refs/heads/') && repo.branches[name.slice(11)]) return repo.branches[name.slice(11)];
  if (name.startsWith('remotes/') && repo.remoteBranches[name.slice(8)]) return repo.remoteBranches[name.slice(8)];
  if (/^[0-9a-f]{4,40}$/.test(name)) {
    const visible = reachable(world, [...repoRefTargets(world, repo), ...repo.reflog.map((r) => r.id)]);
    const matches = Object.keys(world.objects).filter((id) => id.startsWith(name) && visible.has(id));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) fail(`error: short object ID ${name} is ambiguous`);
  }
  // HEAD@{n}
  const m = name.match(/^(HEAD|@)?@\{(\d+)\}$/);
  if (m) {
    const entry = repo.reflog[Number(m[2])];
    return entry ? entry.id : fail(`fatal: log for 'HEAD' only has ${repo.reflog.length} entries`);
  }
  return null;
}

/** Resuelve expresiones como HEAD~2, main^, abc1234, origin/main, v1.0^2. */
export function resolveRev(world: World, repo: Repo, rev: string): string {
  const m = rev.match(/^(.*?)((?:[~^]\d*)*)$/);
  const baseName = m && m[1] ? m[1] : rev;
  const suffix = m ? m[2] : '';
  let id = resolveRef(world, repo, baseName);
  if (!id) {
    if (baseName === 'HEAD' || baseName === '@')
      fail(
        `fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`,
        'Todavía no hay ningún commit: HEAD no apunta a nada.',
      );
    fail(
      `fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`,
      `No existe ninguna rama, etiqueta ni commit llamado «${baseName}».`,
    );
  }
  const re = /([~^])(\d*)/g;
  let part: RegExpExecArray | null;
  while ((part = re.exec(suffix))) {
    const n = part[2] === '' ? 1 : Number(part[2]);
    if (part[1] === '~') {
      for (let i = 0; i < n; i++) {
        const p: string | undefined = world.objects[id!].parents[0];
        if (!p) fail(`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`, 'Ese commit no tiene tantos antecesores.');
        id = p;
      }
    } else {
      if (n === 0) continue;
      const p: string | undefined = world.objects[id!].parents[n - 1];
      if (!p) fail(`fatal: ambiguous argument '${rev}': unknown revision or path not in the working tree.`);
      id = p;
    }
  }
  return id!;
}

export function tryResolve(world: World, repo: Repo, rev: string): string | null {
  try {
    return resolveRev(world, repo, rev);
  } catch {
    return null;
  }
}

/* ---------------- Directorio de trabajo ---------------- */

export function workdir(world: World, repo: Repo): Files {
  const out: Files = {};
  const nested = Object.keys(world.repos).filter((r) => r !== repo.root && relativeTo(repo.root, r) !== null);
  for (const [abs, content] of Object.entries(world.files)) {
    const rel = relativeTo(repo.root, abs);
    if (rel === null || rel === '') continue;
    if (nested.some((n) => relativeTo(n, abs) !== null)) continue;
    out[rel] = content;
  }
  return out;
}

export function absPath(repo: Repo, rel: string) {
  return repo.root === '/' ? '/' + rel : `${repo.root}/${rel}`;
}

export function setWork(world: World, repo: Repo, rel: string, content: string | undefined) {
  const abs = absPath(repo, rel);
  if (content === undefined) delete world.files[abs];
  else world.files[abs] = content;
}

export function ignoreMatcher(world: World, repo: Repo) {
  const rules = parseIgnore(world.files[absPath(repo, '.gitignore')]);
  return (rel: string) => isIgnored(rules, rel);
}

/* ---------------- Estado ---------------- */

export type ChangeKind = 'new' | 'modified' | 'deleted';
export interface FileChange {
  path: string;
  kind: ChangeKind;
}

export interface RepoStatus {
  staged: FileChange[];
  unstaged: FileChange[];
  untracked: string[];
  ignored: string[];
  conflicts: string[];
}

export function opConflicts(repo: Repo): string[] {
  return repo.op ? repo.op.conflicts : [];
}

export function computeStatus(world: World, repo: Repo): RepoStatus {
  const head = headTree(world, repo);
  const index = repo.index;
  const work = workdir(world, repo);
  const ignored = ignoreMatcher(world, repo);
  const conflicts = opConflicts(repo);
  const staged: FileChange[] = [];
  const unstaged: FileChange[] = [];
  const untracked: string[] = [];
  const ign: string[] = [];
  for (const p of [...new Set([...Object.keys(head), ...Object.keys(index)])].sort()) {
    if (conflicts.includes(p)) continue;
    if (!(p in head)) staged.push({ path: p, kind: 'new' });
    else if (!(p in index)) staged.push({ path: p, kind: 'deleted' });
    else if (head[p] !== index[p]) staged.push({ path: p, kind: 'modified' });
  }
  for (const p of [...new Set([...Object.keys(index), ...Object.keys(work)])].sort()) {
    if (conflicts.includes(p)) continue;
    if (p in index) {
      if (!(p in work)) unstaged.push({ path: p, kind: 'deleted' });
      else if (work[p] !== index[p]) unstaged.push({ path: p, kind: 'modified' });
    } else if (ignored(p)) ign.push(p);
    else untracked.push(p);
  }
  return { staged, unstaged, untracked, ignored: ign, conflicts: [...conflicts] };
}

export function isClean(st: RepoStatus) {
  return !st.staged.length && !st.unstaged.length && !st.conflicts.length;
}

/**
 * Cambia el directorio de trabajo y el índice al árbol `target`, conservando
 * los cambios locales que no entren en conflicto (como hace git switch).
 */
export function checkoutTree(world: World, repo: Repo, target: Files, verb = 'checkout') {
  const current = headTree(world, repo);
  const work = workdir(world, repo);
  const ignored = ignoreMatcher(world, repo);
  const changed = [...new Set([...Object.keys(current), ...Object.keys(target)])].filter(
    (p) => current[p] !== target[p],
  );
  const dirty = changed.filter(
    (p) => (p in current || p in repo.index) && (repo.index[p] !== current[p] || work[p] !== repo.index[p]),
  );
  if (dirty.length)
    fail(
      `error: Your local changes to the following files would be overwritten by ${verb}:\n${dirty
        .map((p) => '\t' + p)
        .join('\n')}\nPlease commit your changes or stash them before you switch branches.\nAborting`,
      'Tienes cambios sin guardar en archivos que cambiarían. Haz commit o usa git stash antes de cambiar.',
    );
  const untrackedClash = changed.filter(
    (p) => !(p in current) && !(p in repo.index) && p in work && p in target && work[p] !== target[p] && !ignored(p),
  );
  if (untrackedClash.length)
    fail(
      `error: The following untracked working tree files would be overwritten by ${verb}:\n${untrackedClash
        .map((p) => '\t' + p)
        .join('\n')}\nPlease move or remove them before you switch branches.\nAborting`,
    );
  for (const p of changed) {
    if (p in target) {
      repo.index[p] = target[p];
      setWork(world, repo, p, target[p]);
    } else {
      delete repo.index[p];
      setWork(world, repo, p, undefined);
    }
  }
}

/** Fuerza índice y directorio de trabajo (archivos con seguimiento) a `target`. */
export function hardReset(world: World, repo: Repo, target: Files) {
  const tracked = new Set([...Object.keys(repo.index), ...Object.keys(headTree(world, repo))]);
  for (const p of tracked) if (!(p in target)) setWork(world, repo, p, undefined);
  for (const [p, c] of Object.entries(target)) setWork(world, repo, p, c);
  repo.index = { ...target };
}

export function describeCommit(world: World, id: string) {
  return `${short(id)} ${firstLine(world.objects[id].message)}`;
}
