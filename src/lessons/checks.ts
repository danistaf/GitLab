import {
  computeStatus,
  currentRepo,
  findRepo,
  headId,
  HOME,
  isAncestor,
  reachable,
  relativeTo,
  type Repo,
  type World,
} from '../engine';
import type { CheckCtx } from './types';

/** Repositorio en ~/<dir> o, si no se indica, el de la carpeta actual. */
export function repoOf(w: World, dir?: string): Repo | null {
  if (dir) return w.repos[`${HOME}/${dir}`] ?? null;
  return currentRepo(w);
}

export const inDir = (w: World, dir: string) => w.cwd === `${HOME}/${dir}`;

export function commits(w: World, r: Repo | null): number {
  const h = r ? headId(r) : null;
  return h ? reachable(w, [h]).size : 0;
}

export function headMsg(w: World, r: Repo | null): string {
  const h = r ? headId(r) : null;
  return h ? w.objects[h].message : '';
}

export function headTreeOf(w: World, r: Repo | null) {
  const h = r ? headId(r) : null;
  return h ? w.objects[h].tree : {};
}

export function status(w: World, r: Repo | null) {
  return r ? computeStatus(w, r) : null;
}

export function isClean(w: World, r: Repo | null) {
  const s = status(w, r);
  return !!s && !s.staged.length && !s.unstaged.length && !s.untracked.length && !s.conflicts.length;
}

export function file(w: World, r: Repo | null, rel: string): string | undefined {
  if (!r) return undefined;
  return w.files[`${r.root}/${rel}`];
}

export function fileIn(w: World, dir: string, rel: string): string | undefined {
  return w.files[`${HOME}/${dir}/${rel}`];
}

export function staged(w: World, r: Repo | null, rel: string) {
  return !!status(w, r)?.staged.some((c) => c.path === rel);
}

export function tracked(_w: World, r: Repo | null, rel: string) {
  return !!r && rel in r.index;
}

export function committed(w: World, r: Repo | null, rel: string) {
  return rel in headTreeOf(w, r);
}

export function onBranch(r: Repo | null, name: string) {
  return !!r && r.head.kind === 'branch' && r.head.name === name;
}

export function branchExists(r: Repo | null, name: string) {
  return !!r && name in r.branches;
}

export function used(ctx: CheckCtx, re: RegExp) {
  return ctx.commands.some((c) => re.test(c));
}

export function contains(w: World, r: Repo | null, branch: string, id: string | undefined) {
  if (!r || !id || !r.branches[branch]) return false;
  return isAncestor(w, id, r.branches[branch]);
}

export function mergeCommitOn(w: World, r: Repo | null, branch: string) {
  const id = r?.branches[branch];
  return !!id && w.objects[id].parents.length > 1;
}

export function remoteBranch(w: World, full: string, branch: string): string | undefined {
  return w.github.repos[full]?.branches[branch];
}

export function cwdRel(w: World) {
  return relativeTo(HOME, w.cwd);
}

export function repoAtCwd(w: World) {
  return findRepo(w, w.cwd);
}

/** Mensaje de commit en una línea, sin espacios extra. */
export function messages(w: World, r: Repo | null): string[] {
  const h = r ? headId(r) : null;
  if (!h) return [];
  return [...reachable(w, [h])].map((id) => w.objects[id].message.split('\n')[0]);
}
