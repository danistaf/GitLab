import { diffStats, merge3, unifiedHunks } from './diff';
import type { Ctx } from './ctx';
import { print } from './ctx';
import type { Files, Repo } from './types';
import { fail, hash40 } from './util';
import { headTree, setWork, workdir } from './repo';

export interface TreeMerge {
  tree: Files;
  conflicts: string[];
  messages: string[];
}

export function mergeTrees(base: Files, ours: Files, theirs: Files, oursLabel: string, theirsLabel: string): TreeMerge {
  const tree: Files = {};
  const conflicts: string[] = [];
  const messages: string[] = [];
  const paths = [...new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])].sort();
  for (const p of paths) {
    const b = base[p];
    const o = ours[p];
    const t = theirs[p];
    if (o === t) {
      if (o !== undefined) tree[p] = o;
    } else if (o === b) {
      if (t !== undefined) tree[p] = t;
    } else if (t === b) {
      if (o !== undefined) tree[p] = o;
    } else if (o === undefined || t === undefined) {
      tree[p] = (o ?? t)!;
      conflicts.push(p);
      messages.push(
        o === undefined
          ? `CONFLICT (modify/delete): ${p} deleted in ${oursLabel} and modified in ${theirsLabel}. Version ${theirsLabel} of ${p} left in tree.`
          : `CONFLICT (modify/delete): ${p} deleted in ${theirsLabel} and modified in ${oursLabel}. Version ${oursLabel} of ${p} left in tree.`,
      );
    } else {
      const r = merge3(b ?? '', o, t, oursLabel, theirsLabel);
      tree[p] = r.text;
      if (b === undefined) {
        messages.push(`Auto-merging ${p}`);
        if (r.conflict) messages.push(`CONFLICT (add/add): Merge conflict in ${p}`);
      } else {
        messages.push(`Auto-merging ${p}`);
        if (r.conflict) messages.push(`CONFLICT (content): Merge conflict in ${p}`);
      }
      if (r.conflict) conflicts.push(p);
    }
  }
  return { tree, conflicts, messages };
}

/**
 * Aplica una fusión a tres bandas sobre el índice y el directorio de trabajo.
 * Devuelve el resultado; si hay conflictos, los archivos quedan con marcadores.
 */
export function applyMerge(
  ctx: Ctx,
  repo: Repo,
  base: Files,
  theirs: Files,
  oursLabel: string,
  theirsLabel: string,
  verb: string,
): TreeMerge {
  const world = ctx.world;
  const ours = headTree(world, repo);
  const res = mergeTrees(base, ours, theirs, oursLabel, theirsLabel);
  const work = workdir(world, repo);
  const touched = [...new Set([...Object.keys(ours), ...Object.keys(res.tree)])].filter(
    (p) => res.tree[p] !== ours[p] || res.conflicts.includes(p),
  );
  const dirty = touched.filter((p) => repo.index[p] !== ours[p] || work[p] !== repo.index[p]);
  const untracked = touched.filter((p) => !(p in ours) && !(p in repo.index) && p in work && work[p] !== res.tree[p]);
  if (dirty.length)
    fail(
      `error: Your local changes to the following files would be overwritten by ${verb}:\n${dirty
        .map((p) => '\t' + p)
        .join('\n')}\nPlease commit your changes or stash them before you ${verb}.\nAborting`,
      'Guarda tus cambios con un commit o apártalos con git stash antes de continuar.',
    );
  if (untracked.length)
    fail(
      `error: The following untracked working tree files would be overwritten by ${verb}:\n${untracked
        .map((p) => '\t' + p)
        .join('\n')}\nPlease move or remove them before you ${verb}.\nAborting`,
    );
  for (const p of touched) {
    setWork(world, repo, p, res.tree[p]);
    if (res.conflicts.includes(p)) {
      if (ours[p] === undefined) delete repo.index[p];
      else repo.index[p] = ours[p];
    } else if (res.tree[p] === undefined) delete repo.index[p];
    else repo.index[p] = res.tree[p];
  }
  for (const m of res.messages) print(ctx, m);
  return res;
}

/* ---------------- Resúmenes de cambios ---------------- */

export function treeChangeSummary(ctx: Ctx, before: Files, after: Files, withModes = true) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((p) => before[p] !== after[p]).sort();
  let ins = 0;
  let del = 0;
  const modes: string[] = [];
  for (const p of paths) {
    const s = diffStats(before[p], after[p]);
    ins += s.added;
    del += s.removed;
    if (!(p in before)) modes.push(` create mode 100644 ${p}`);
    if (!(p in after)) modes.push(` delete mode 100644 ${p}`);
  }
  const parts = [` ${paths.length} file${paths.length === 1 ? '' : 's'} changed`];
  if (ins || !del) parts.push(`${ins} insertion${ins === 1 ? '' : 's'}(+)`);
  if (del) parts.push(`${del} deletion${del === 1 ? '' : 's'}(-)`);
  print(ctx, parts.join(', '));
  if (withModes) for (const m of modes) print(ctx, m);
}

export function statLines(ctx: Ctx, before: Files, after: Files) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((p) => before[p] !== after[p]).sort();
  const w = Math.max(0, ...paths.map((p) => p.length));
  for (const p of paths) {
    const s = diffStats(before[p], after[p]);
    print(ctx, ` ${p.padEnd(w)} | ${s.added + s.removed} ${'+'.repeat(Math.min(s.added, 20))}${'-'.repeat(Math.min(s.removed, 20))}`);
  }
  treeChangeSummary(ctx, before, after);
}

export function blobId(content: string | undefined) {
  return content === undefined ? '0000000' : hash40('blob' + content).slice(0, 7);
}

export function printDiff(ctx: Ctx, before: Files, after: Files, paths?: string[]) {
  const all = paths ?? [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  for (const p of all) {
    const a = before[p];
    const b = after[p];
    if (a === b) continue;
    print(ctx, `diff --git a/${p} b/${p}`, 'meta');
    if (a === undefined) print(ctx, 'new file mode 100644', 'meta');
    if (b === undefined) print(ctx, 'deleted file mode 100644', 'meta');
    print(ctx, `index ${blobId(a)}..${blobId(b)}${a !== undefined && b !== undefined ? ' 100644' : ''}`, 'meta');
    print(ctx, a === undefined ? '--- /dev/null' : `--- a/${p}`, 'meta');
    print(ctx, b === undefined ? '+++ /dev/null' : `+++ b/${p}`, 'meta');
    for (const h of unifiedHunks(a, b)) {
      print(ctx, h.header, 'info');
      for (const l of h.lines) print(ctx, l.type + l.text, l.type === '+' ? 'add' : l.type === '-' ? 'del' : 'out');
    }
  }
}
