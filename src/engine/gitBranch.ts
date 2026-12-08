import type { Ctx } from './ctx';
import { hint, lastValue, parseArgs, print } from './ctx';
import { gitCommit, gitStatus, requireCleanForOp, SoftFail, trackingInfo } from './gitCore';
import { applyMerge, printDiff, statLines, treeChangeSummary } from './merge';
import {
  addReflog,
  advanceHead,
  checkoutTree,
  computeStatus,
  createCommit,
  currentBranch,
  decorations,
  firstLine,
  getCommit,
  hardReset,
  headId,
  headTree,
  identity,
  isAncestor,
  mergeBase,
  reachable,
  requireRepo,
  resolveRev,
  setWork,
  sortCommits,
  treeOf,
  tryResolve,
  workdir,
} from './repo';
import type { Files, RebaseStep, Repo, World } from './types';
import { fail, filesEqual, gitDate, plural, short } from './util';
import { matchPaths } from './gitCore';

export function validateBranchName(name: string) {
  if (!/^[A-Za-z0-9._/-]+$/.test(name) || name.startsWith('-') || name.includes('..') || name.endsWith('/') || name.endsWith('.lock') || name === 'HEAD')
    fail(
      `fatal: '${name}' is not a valid branch name`,
      'Los nombres de rama no pueden tener espacios ni caracteres especiales. Usa guiones: nueva-funcion.',
    );
}

function ensureNoOp(repo: Repo, what: string) {
  if (!repo.op) return;
  const names = { merge: 'merging', rebase: 'rebasing', 'cherry-pick': 'cherry-picking', revert: 'reverting' } as const;
  fail(
    `fatal: cannot ${what} while ${names[repo.op.kind]}\nConsider "git ${repo.op.kind} --abort" first.`,
    `Hay una operación ${repo.op.kind} a medias. Termínala con --continue o cancélala con --abort.`,
  );
}

/* ---------------- branch ---------------- */

export function gitBranch(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    {
      bool: ['-d|--delete', '-D', '-m|--move', '-M', '-a|--all', '-r|--remotes', '-v|--verbose', '-vv', '--list', '--unset-upstream', '-f|--force', '--show-current', '--merged', '--no-merged'],
      value: ['-u|--set-upstream-to'],
    },
    'branch',
  );
  const w = ctx.world;
  const repo = requireRepo(w);
  const cur = currentBranch(repo);
  if (p.flags.has('--show-current')) {
    if (cur) print(ctx, cur);
    return;
  }
  if (p.flags.has('-d') || p.flags.has('-D')) {
    if (!p.rest.length) fail('fatal: branch name required');
    for (const name of p.rest) {
      if (p.flags.has('-r')) {
        if (!repo.remoteBranches[name]) fail(`error: remote-tracking branch '${name}' not found`);
        print(ctx, `Deleted remote-tracking branch ${name} (was ${short(repo.remoteBranches[name])}).`);
        delete repo.remoteBranches[name];
        continue;
      }
      const id = repo.branches[name];
      if (!id) fail(`error: branch '${name}' not found`, `No existe ninguna rama llamada «${name}». Mira la lista con git branch.`);
      if (name === cur)
        fail(`error: Cannot delete branch '${name}' checked out at '${repo.root}'`, 'No puedes borrar la rama en la que estás. Cámbiate a otra con git switch.');
      const h = headId(repo);
      const up = repo.upstream[name] ? repo.remoteBranches[repo.upstream[name]] : undefined;
      const merged = (h && isAncestor(w, id, h)) || (up && isAncestor(w, id, up));
      if (!merged && !p.flags.has('-D') && !p.flags.has('-f'))
        fail(
          `error: the branch '${name}' is not fully merged.\nhint: If you are sure you want to delete it, run 'git branch -D ${name}'`,
          'Esa rama tiene commits que no están en tu rama actual. Si la borras, solo podrás recuperarlos con git reflog.',
        );
      delete repo.branches[name];
      delete repo.upstream[name];
      print(ctx, `Deleted branch ${name} (was ${short(id)}).`);
    }
    return;
  }
  if (p.flags.has('-m') || p.flags.has('-M')) {
    let [from, to] = p.rest;
    if (!to) {
      to = from;
      from = cur ?? fail('fatal: cannot rename the current branch while not on any');
    }
    if (!to) fail('fatal: branch name required');
    validateBranchName(to);
    if (repo.branches[to] && !p.flags.has('-M')) fail(`fatal: a branch named '${to}' already exists`);
    if (!repo.branches[from] && !(from === cur && !headId(repo))) fail(`error: refname refs/heads/${from} not found\nfatal: Branch rename failed`);
    if (repo.branches[from]) {
      repo.branches[to] = repo.branches[from];
      delete repo.branches[from];
    }
    if (repo.upstream[from]) {
      repo.upstream[to] = repo.upstream[from];
      delete repo.upstream[from];
    }
    if (cur === from) repo.head = { kind: 'branch', name: to };
    return;
  }
  const upTo = lastValue(p, '-u');
  if (upTo) {
    const b = p.rest[0] ?? cur;
    if (!b) fail('fatal: could not set upstream of HEAD when it does not point to any branch.');
    if (!repo.remoteBranches[upTo]) fail(`error: the requested upstream branch '${upTo}' does not exist`, 'Haz git fetch para traer las ramas del remoto.');
    repo.upstream[b] = upTo;
    print(ctx, `branch '${b}' set up to track '${upTo}'.`);
    return;
  }
  if (p.flags.has('--unset-upstream')) {
    const b = p.rest[0] ?? cur;
    if (b) delete repo.upstream[b];
    return;
  }
  if (p.rest.length && !p.flags.has('--list')) {
    const [name, start] = p.rest;
    validateBranchName(name);
    if (repo.branches[name] && !p.flags.has('-f')) fail(`fatal: a branch named '${name}' already exists`);
    const h = headId(repo);
    if (!start && !h)
      fail(`fatal: not a valid object name: '${cur}'`, 'Necesitas al menos un commit antes de crear ramas: una rama es un puntero a un commit.');
    const id = start ? resolveRev(w, repo, start) : h!;
    repo.branches[name] = id;
    if (start && repo.remoteBranches[start]) {
      repo.upstream[name] = start;
      print(ctx, `branch '${name}' set up to track '${start}'.`);
    }
    return;
  }
  // Listado
  const verbose = p.flags.has('-v') || p.flags.has('-vv');
  const showLocal = !p.flags.has('-r');
  const showRemote = p.flags.has('-r') || p.flags.has('-a');
  const h = headId(repo);
  const filter = (id: string) =>
    p.flags.has('--merged') ? !!h && isAncestor(w, id, h) : p.flags.has('--no-merged') ? !h || !isAncestor(w, id, h) : true;
  const names = Object.keys(repo.branches).sort();
  const width = Math.max(0, ...names.map((n) => n.length), ...(showRemote ? Object.keys(repo.remoteBranches).map((n) => n.length + 8) : []));
  if (showLocal) {
    if (repo.head.kind === 'detached') print(ctx, `* (HEAD detached at ${short(repo.head.id)})`, 'ok');
    for (const n of names) {
      if (!filter(repo.branches[n])) continue;
      const id = repo.branches[n];
      let line = `${n === cur ? '* ' : '  '}${verbose ? n.padEnd(width) : n}`;
      if (verbose) {
        let track = '';
        if (p.flags.has('-vv') && repo.upstream[n]) {
          const up = repo.upstream[n];
          const r = repo.remoteBranches[up];
          if (r) {
            const a = reachable(w, [id]);
            const b = reachable(w, [r]);
            const ahead = [...a].filter((x) => !b.has(x)).length;
            const behind = [...b].filter((x) => !a.has(x)).length;
            const parts = [ahead ? `ahead ${ahead}` : '', behind ? `behind ${behind}` : ''].filter(Boolean).join(', ');
            track = `[${up}${parts ? ': ' + parts : ''}] `;
          } else track = `[${up}: gone] `;
        }
        line += ` ${short(id)} ${track}${firstLine(w.objects[id].message)}`;
      }
      print(ctx, line, n === cur ? 'ok' : 'out');
    }
  }
  if (showRemote) {
    for (const n of Object.keys(repo.remoteBranches).sort()) {
      const id = repo.remoteBranches[n];
      if (!filter(id)) continue;
      const label = p.flags.has('-a') ? `remotes/${n}` : n;
      print(ctx, `  ${verbose ? label.padEnd(width) : label}${verbose ? ` ${short(id)} ${firstLine(w.objects[id].message)}` : ''}`, 'err');
    }
  }
}

/* ---------------- switch / checkout ---------------- */

function moveTo(ctx: Ctx, repo: Repo, target: { branch: string } | { detached: string }, fromLabel: string, toLabel: string) {
  const w = ctx.world;
  const id = 'branch' in target ? repo.branches[target.branch] ?? null : target.detached;
  if (id) checkoutTree(w, repo, treeOf(w, id), 'checkout');
  const prev = currentBranch(repo);
  if (prev && (!('branch' in target) || target.branch !== prev)) repo.prevBranch = prev;
  repo.head = 'branch' in target ? { kind: 'branch', name: target.branch } : { kind: 'detached', id: target.detached };
  if (id) addReflog(repo, id, `checkout: moving from ${fromLabel} to ${toLabel}`);
}

function fromLabel(repo: Repo) {
  return currentBranch(repo) ?? short(headId(repo) ?? '');
}

function detachedNotice(ctx: Ctx, w: World, label: string, id: string) {
  print(
    ctx,
    `Note: switching to '${label}'.\n\nYou are in 'detached HEAD' state. You can look around, make experimental\nchanges and commit them, and you can discard any commits you make in this\nstate without impacting any branches by switching back to a branch.\n\nIf you want to create a new branch to retain commits you create, you may\ndo so (now or later) by using -c with the switch command. Example:\n\n  git switch -c <new-branch-name>\n\nOr undo this operation with:\n\n  git switch -\n`,
  );
  print(ctx, `HEAD is now at ${short(id)} ${firstLine(w.objects[id].message)}`);
  hint(ctx, 'HEAD ya no apunta a una rama sino directamente a un commit («HEAD separado»). Si haces commits aquí, crea una rama para no perderlos.');
}

function createAndSwitch(ctx: Ctx, repo: Repo, name: string, start: string | undefined, force: boolean) {
  const w = ctx.world;
  validateBranchName(name);
  if (repo.branches[name] && !force) fail(`fatal: a branch named '${name}' already exists`, `Ya existe la rama «${name}». Para cambiarte a ella usa git switch ${name}.`);
  const h = headId(repo);
  if (!h && !start) {
    // Rama sin commits: solo cambia el nombre de la rama de HEAD
    repo.head = { kind: 'branch', name };
    print(ctx, `Switched to a new branch '${name}'`);
    return;
  }
  const id = start ? resolveRev(w, repo, start) : h!;
  if (id !== h) checkoutTree(w, repo, treeOf(w, id), 'checkout');
  const from = fromLabel(repo);
  repo.branches[name] = id;
  if (start && repo.remoteBranches[start]) {
    repo.upstream[name] = start;
    print(ctx, `branch '${name}' set up to track '${start}'.`);
  }
  const prev = currentBranch(repo);
  if (prev) repo.prevBranch = prev;
  repo.head = { kind: 'branch', name };
  addReflog(repo, id, `checkout: moving from ${from} to ${name}`);
  print(ctx, `Switched to a new branch '${name}'`);
}

function switchExisting(ctx: Ctx, repo: Repo, name: string): boolean {
  const w = ctx.world;
  if (name === '-') {
    if (!repo.prevBranch) fail('fatal: invalid reference: @{-1}', 'Todavía no has estado en otra rama.');
    name = repo.prevBranch;
  }
  if (repo.branches[name] !== undefined || (currentBranch(repo) === name && !headId(repo))) {
    if (currentBranch(repo) === name) {
      print(ctx, `Already on '${name}'`);
      return true;
    }
    moveTo(ctx, repo, { branch: name }, fromLabel(repo), name);
    print(ctx, `Switched to branch '${name}'`);
    for (const l of trackingInfo(w, repo)) print(ctx, l);
    return true;
  }
  // DWIM: existe origin/<name>
  const remote = Object.keys(repo.remoteBranches).find((r) => r.split('/').slice(1).join('/') === name);
  if (remote) {
    const id = repo.remoteBranches[remote];
    checkoutTree(w, repo, treeOf(w, id), 'checkout');
    const from = fromLabel(repo);
    repo.branches[name] = id;
    repo.upstream[name] = remote;
    const prev = currentBranch(repo);
    if (prev) repo.prevBranch = prev;
    repo.head = { kind: 'branch', name };
    addReflog(repo, id, `checkout: moving from ${from} to ${name}`);
    print(ctx, `branch '${name}' set up to track '${remote}'.`);
    print(ctx, `Switched to a new branch '${name}'`);
    return true;
  }
  return false;
}

export function gitSwitch(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-d|--detach', '--discard-changes', '-f|--force'], value: ['-c|--create', '-C|--force-create'] }, 'switch');
  const w = ctx.world;
  const repo = requireRepo(w);
  ensureNoOp(repo, 'switch branch');
  const create = lastValue(p, '-c') ?? lastValue(p, '-C');
  if (create) return createAndSwitch(ctx, repo, create, p.rest[0], !!lastValue(p, '-C'));
  const target = p.rest[0];
  if (!target) fail('fatal: missing branch or commit argument', 'Indica a qué rama cambiar: git switch nombre-rama');
  if (p.flags.has('-d')) {
    const id = resolveRev(w, repo, target);
    moveTo(ctx, repo, { detached: id }, fromLabel(repo), target);
    print(ctx, `HEAD is now at ${short(id)} ${firstLine(w.objects[id].message)}`);
    return;
  }
  if (switchExisting(ctx, repo, target)) return;
  if (tryResolve(w, repo, target))
    fail(
      `fatal: a branch is expected, got '${target}'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.`,
      'git switch solo cambia entre ramas. Para ir a un commit concreto usa git switch --detach <commit>.',
    );
  fail(
    `fatal: invalid reference: ${target}`,
    `No existe la rama «${target}». Para crearla y cambiarte a ella usa git switch -c ${target}.`,
  );
}

export function gitCheckout(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-f|--force', '--detach', '-q|--quiet'], value: ['-b', '-B'] }, 'checkout');
  const w = ctx.world;
  const repo = requireRepo(w);
  const create = lastValue(p, '-b') ?? lastValue(p, '-B');
  if (create) {
    ensureNoOp(repo, 'switch branch');
    return createAndSwitch(ctx, repo, create, p.rest[0], !!lastValue(p, '-B'));
  }
  // checkout [rev] -- paths
  if (p.paths) {
    const rev = p.rest[0];
    const src: Files = rev ? treeOf(w, resolveRev(w, repo, rev)) : repo.index;
    for (const spec of p.paths) {
      const m = matchPaths(w, repo, spec, Object.keys(src));
      if (!m.length) fail(`error: pathspec '${spec}' did not match any file(s) known to git`);
      for (const t of m) {
        if (rev) repo.index[t] = src[t];
        setWork(w, repo, t, src[t]);
      }
    }
    return;
  }
  const target = p.rest[0];
  if (!target) fail('fatal: you must specify a branch to checkout', 'Indica a qué rama cambiar: git checkout nombre-rama (o mejor: git switch nombre-rama)');
  if (repo.branches[target] !== undefined || target === '-' || Object.keys(repo.remoteBranches).some((r) => r.split('/').slice(1).join('/') === target)) {
    ensureNoOp(repo, 'switch branch');
    if (!p.flags.has('--detach') && switchExisting(ctx, repo, target)) return;
  }
  const id = tryResolve(w, repo, target);
  if (id) {
    ensureNoOp(repo, 'switch branch');
    moveTo(ctx, repo, { detached: id }, fromLabel(repo), target);
    detachedNotice(ctx, w, target, id);
    return;
  }
  // checkout archivo (forma antigua de restaurar)
  const m = matchPaths(w, repo, target, Object.keys(repo.index));
  if (m.length) {
    for (const t of m) setWork(w, repo, t, repo.index[t]);
    print(ctx, `Updated ${plural(m.length, 'path', 'paths')} from the index`);
    return;
  }
  fail(`error: pathspec '${target}' did not match any file(s) known to git`, `No existe ninguna rama, commit ni archivo llamado «${target}».`);
}

/* ---------------- merge ---------------- */

export function mergeLabel(repo: Repo, name: string): string {
  if (repo.remoteBranches[name]) return `remote-tracking branch '${name}'`;
  if (repo.branches[name]) return `branch '${name}'`;
  if (repo.tags[name]) return `tag '${name}'`;
  return `commit '${name}'`;
}

export interface MergeOpts {
  noFF?: boolean;
  ffOnly?: boolean;
  message?: string;
  reflogPrefix?: string;
}

export function mergeInto(ctx: Ctx, repo: Repo, theirName: string, opts: MergeOpts = {}): 'uptodate' | 'ff' | 'merge' | 'conflict' {
  const w = ctx.world;
  const theirs = resolveRev(w, repo, theirName);
  const head = headId(repo);
  const cur = currentBranch(repo);
  const prefix = opts.reflogPrefix ?? `merge ${theirName}`;
  if (!head) {
    checkoutTree(w, repo, treeOf(w, theirs), 'merge');
    advanceHead(repo, theirs, `${prefix}: Fast-forward`);
    return 'ff';
  }
  if (isAncestor(w, theirs, head)) {
    print(ctx, 'Already up to date.');
    return 'uptodate';
  }
  repo.origHead = head;
  if (isAncestor(w, head, theirs) && !opts.noFF) {
    const before = headTree(w, repo);
    checkoutTree(w, repo, treeOf(w, theirs), 'merge');
    advanceHead(repo, theirs, `${prefix}: Fast-forward`);
    print(ctx, `Updating ${short(head)}..${short(theirs)}`);
    print(ctx, 'Fast-forward');
    statLines(ctx, before, treeOf(w, theirs));
    return 'ff';
  }
  if (opts.ffOnly)
    fail(
      'hint: Diverging branches can\'t be fast-forwarded, you need to either:\nhint:\nhint: \tgit merge --no-ff\nhint:\nhint: or:\nhint:\nhint: \tgit rebase\nhint:\nfatal: Not possible to fast-forward, aborting.',
      'Las dos ramas tienen commits distintos, así que no basta con avanzar el puntero.',
    );
  identity(w, repo);
  const base = mergeBase(w, head, theirs);
  const message =
    opts.message ??
    `Merge ${mergeLabel(repo, theirName)}${cur && cur !== 'main' && cur !== 'master' ? ` into ${cur}` : ''}`;
  const res = applyMerge(ctx, repo, treeOf(w, base), treeOf(w, theirs), 'HEAD', theirName, 'merge');
  if (res.conflicts.length) {
    repo.op = { kind: 'merge', theirs, theirsName: theirName, message, conflicts: res.conflicts };
    print(ctx, 'Automatic merge failed; fix conflicts and then commit the result.', 'err');
    hint(
      ctx,
      `Conflicto en ${res.conflicts.join(', ')}. Abre el archivo, elige qué versión quedarte entre los marcadores <<<<<<< y >>>>>>>, guarda, y después git add y git commit. Para cancelar: git merge --abort.`,
    );
    return 'conflict';
  }
  const before = headTree(w, repo);
  const id = createCommit(w, repo, { tree: { ...repo.index }, parents: [head, theirs], message });
  advanceHead(repo, id, `${prefix}: Merge made by the 'ort' strategy.`);
  print(ctx, "Merge made by the 'ort' strategy.");
  statLines(ctx, before, repo.index);
  return 'merge';
}

export function gitMerge(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    { bool: ['--no-ff', '--ff-only', '--ff', '--abort', '--continue', '--no-edit', '--squash', '-q|--quiet'], value: ['-m|--message'] },
    'merge',
  );
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.flags.has('--abort')) {
    if (repo.op?.kind !== 'merge') fail('fatal: There is no merge to abort (MERGE_HEAD missing).');
    hardReset(w, repo, headTree(w, repo));
    repo.op = null;
    return;
  }
  if (p.flags.has('--continue')) {
    if (repo.op?.kind !== 'merge') fail('fatal: There is no merge in progress (MERGE_HEAD missing).');
    return gitCommit(ctx, []);
  }
  if (repo.op?.kind === 'merge')
    fail(
      'error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add/rm <file>\'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.',
      'Ya hay una fusión a medias. Resuelve los conflictos o cancélala con git merge --abort.',
    );
  ensureNoOp(repo, 'merge');
  const target = p.rest[0];
  if (!target) {
    const b = currentBranch(repo);
    const up = b ? repo.upstream[b] : undefined;
    if (!up) fail('fatal: No remote for the current branch.', 'Indica qué rama quieres fusionar: git merge nombre-rama');
    if (mergeInto(ctx, repo, up, { noFF: p.flags.has('--no-ff'), ffOnly: p.flags.has('--ff-only'), message: lastValue(p, '-m') }) === 'conflict')
      throw new SoftFail();
    return;
  }
  if (!tryResolve(w, repo, target))
    fail(`merge: ${target} - not something we can merge`, `No existe la rama «${target}». Comprueba el nombre con git branch.`);
  if (p.flags.has('--squash')) {
    const theirs = resolveRev(w, repo, target);
    const head = headId(repo)!;
    applyMerge(ctx, repo, treeOf(w, mergeBase(w, head, theirs)), treeOf(w, theirs), 'HEAD', target, 'merge');
    print(ctx, 'Squash commit -- not updating HEAD');
    print(ctx, 'Automatic merge went well; stopped before committing as requested');
    return;
  }
  if (mergeInto(ctx, repo, target, { noFF: p.flags.has('--no-ff'), ffOnly: p.flags.has('--ff-only'), message: lastValue(p, '-m') }) === 'conflict')
    throw new SoftFail();
}

/* ---------------- rebase ---------------- */

function replayable(w: World, head: string, upstream: string): string[] {
  const up = reachable(w, [upstream]);
  return sortCommits(w, [...reachable(w, [head])].filter((x) => !up.has(x) && w.objects[x].parents.length < 2)).reverse();
}

export function gitRebase(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-i|--interactive', '--continue', '--abort', '--skip', '-q|--quiet'], value: ['--onto'] }, 'rebase');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.flags.has('--continue') || p.flags.has('--abort') || p.flags.has('--skip')) {
    const op = repo.op;
    if (op?.kind !== 'rebase') fail('fatal: No rebase in progress?', 'No hay ningún rebase en curso.');
    if (p.flags.has('--abort')) {
      hardReset(w, repo, treeOf(w, op.origHead));
      if (op.branch) repo.head = { kind: 'branch', name: op.branch };
      else repo.head = { kind: 'detached', id: op.origHead };
      addReflog(repo, op.origHead, `rebase (abort): returning to ${op.branch ? 'refs/heads/' + op.branch : op.origHead}`);
      repo.op = null;
      return;
    }
    if (p.flags.has('--skip')) {
      hardReset(w, repo, headTree(w, repo));
      op.conflicts = [];
      return runRebase(ctx, repo);
    }
    if (op.conflicts.length)
      fail(
        `${op.conflicts.map((c) => `${c}: needs merge`).join('\n')}\nYou must edit all merge conflicts and then\nmark them as resolved using git add`,
        'Aún quedan archivos en conflicto. Edítalos y márcalos con git add.',
      );
    commitStep(ctx, repo, op.current);
    return runRebase(ctx, repo);
  }
  if (repo.op) ensureNoOp(repo, 'rebase');
  const head = headId(repo);
  if (!head) fail('fatal: invalid upstream', 'No hay commits que reorganizar todavía.');
  let upstreamName = p.rest[0];
  if (p.rest[1]) {
    // git rebase <upstream> <rama>: primero cambia a esa rama
    gitSwitch(ctx, [p.rest[1]]);
  }
  if (!upstreamName) {
    const b = currentBranch(repo);
    upstreamName = (b && repo.upstream[b]) || fail('There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.', 'Indica sobre qué rama quieres reorganizar: git rebase main');
  }
  const upstream = resolveRev(w, repo, upstreamName);
  const ontoName = lastValue(p, '--onto') ?? upstreamName;
  const onto = resolveRev(w, repo, ontoName);
  const cur = headId(repo)!;
  requireCleanForOp(ctx, repo, 'rebase');
  const commits = replayable(w, cur, upstream);
  if (p.flags.has('-i')) {
    ctx.effects.push({ type: 'rebase-todo', base: upstreamName, steps: commits.map((id) => ({ action: 'pick', id })) });
    print(ctx, `Abriendo el editor de rebase interactivo (${plural(commits.length, 'commit', 'commits')})…`, 'info');
    return;
  }
  if (onto === upstream && isAncestor(w, upstream, cur)) {
    print(ctx, `Current branch ${currentBranch(repo) ?? 'HEAD'} is up to date.`);
    return;
  }
  startRebase(ctx, repo, onto, ontoName, commits.map((id) => ({ action: 'pick', id })));
}

/** Ejecuta un rebase con una lista de pasos ya decidida (lo usa el editor interactivo). */
export function startRebase(ctx: Ctx, repo: Repo, onto: string, ontoName: string, steps: RebaseStep[]) {
  const w = ctx.world;
  const origHead = headId(repo)!;
  repo.origHead = origHead;
  const branch = currentBranch(repo);
  repo.op = { kind: 'rebase', ontoName, branch, origHead, todo: [...steps], current: steps[0] ?? { action: 'drop', id: onto }, conflicts: [] };
  checkoutTree(w, repo, treeOf(w, onto), 'rebase');
  repo.head = { kind: 'detached', id: onto };
  addReflog(repo, onto, `rebase (start): checkout ${ontoName}`);
  runRebase(ctx, repo);
}

export function interactiveRebase(ctx: Ctx, baseRev: string, steps: RebaseStep[]) {
  const w = ctx.world;
  const repo = requireRepo(w);
  const base = resolveRev(w, repo, baseRev);
  startRebase(ctx, repo, base, baseRev, steps);
}

function runRebase(ctx: Ctx, repo: Repo) {
  const w = ctx.world;
  const op = repo.op;
  if (op?.kind !== 'rebase') return;
  while (op.todo.length) {
    const step = op.todo.shift()!;
    op.current = step;
    if (step.action === 'drop') continue;
    const c = getCommit(w, step.id);
    const head = headId(repo)!;
    if (step.action === 'pick' && c.parents[0] === head && !step.message) {
      // Nada que reescribir: se reutiliza el commit tal cual
      checkoutTree(w, repo, c.tree, 'rebase');
      repo.head = { kind: 'detached', id: c.id };
      addReflog(repo, c.id, `rebase (pick): ${firstLine(c.message)}`);
      continue;
    }
    const res = applyMerge(ctx, repo, treeOf(w, c.parents[0] ?? null), c.tree, 'HEAD', `${short(c.id)} (${firstLine(c.message)})`, 'rebase');
    if (res.conflicts.length) {
      op.conflicts = res.conflicts;
      print(ctx, `error: could not apply ${short(c.id)}... ${firstLine(c.message)}`, 'err');
      print(
        ctx,
        'hint: Resolve all conflicts manually, mark them as resolved with\nhint: "git add/rm <conflicted_files>", then run "git rebase --continue".\nhint: You can instead skip this commit: run "git rebase --skip".\nhint: To abort and get back to the state before "git rebase", run "git rebase --abort".',
        'err',
      );
      print(ctx, `Could not apply ${short(c.id)}... ${firstLine(c.message)}`, 'err');
      hint(ctx, 'Resuelve el conflicto, haz git add del archivo y después git rebase --continue (o git rebase --abort para volver atrás).');
      throw new SoftFail();
    }
    commitStep(ctx, repo, step);
  }
  // Fin
  const newHead = headId(repo)!;
  if (op.branch) {
    repo.branches[op.branch] = newHead;
    repo.head = { kind: 'branch', name: op.branch };
    addReflog(repo, newHead, `rebase (finish): returning to refs/heads/${op.branch}`);
  }
  repo.op = null;
  print(ctx, `Successfully rebased and updated ${op.branch ? 'refs/heads/' + op.branch : 'detached HEAD'}.`, 'ok');
}

function commitStep(ctx: Ctx, repo: Repo, step: RebaseStep) {
  const w = ctx.world;
  const c = getCommit(w, step.id);
  const head = headId(repo)!;
  const headCommit = getCommit(w, head);
  if (filesEqual(repo.index, headCommit.tree) && step.action !== 'squash' && step.action !== 'fixup') {
    // El cambio ya estaba aplicado (o el alumno ya hizo commit a mano)
    return;
  }
  if (step.action === 'squash' || step.action === 'fixup') {
    const message = step.message ?? (step.action === 'squash' ? `${headCommit.message}\n\n${c.message}` : headCommit.message);
    const id = createCommit(w, repo, { tree: { ...repo.index }, parents: headCommit.parents, message, author: headCommit.author, email: headCommit.email });
    repo.head = { kind: 'detached', id };
    addReflog(repo, id, `rebase (${step.action}): ${firstLine(message)}`);
    return;
  }
  const message = step.message ?? c.message;
  const id = createCommit(w, repo, { tree: { ...repo.index }, parents: [head], message, author: c.author, email: c.email });
  repo.head = { kind: 'detached', id };
  addReflog(repo, id, `rebase (${step.action}): ${firstLine(message)}`);
}

/* ---------------- cherry-pick ---------------- */

export function gitCherryPick(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--continue', '--abort', '--skip', '-x', '-n|--no-commit'], value: ['-m|--mainline'] }, 'cherry-pick');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.flags.has('--continue') || p.flags.has('--abort') || p.flags.has('--skip')) {
    if (repo.op?.kind !== 'cherry-pick') fail('error: no cherry-pick or revert in progress\nfatal: cherry-pick failed');
    if (p.flags.has('--continue')) return gitCommit(ctx, []);
    hardReset(w, repo, headTree(w, repo));
    repo.op = null;
    return;
  }
  if (!p.rest.length) fail('usage: git cherry-pick [<options>] <commit-ish>...', 'Indica qué commit quieres copiar: git cherry-pick <hash>');
  ensureNoOp(repo, 'cherry-pick');
  if (!headId(repo)) fail('error: cherry-pick needs at least one commit on the current branch');
  requireCleanForOp(ctx, repo, 'cherry-pick');
  const ids: string[] = [];
  for (const r of p.rest) {
    if (r.includes('..')) {
      const [a, b] = r.split('..');
      ids.push(...replayable(w, resolveRev(w, repo, b), resolveRev(w, repo, a)));
    } else ids.push(resolveRev(w, repo, r));
  }
  for (const id of ids) {
    const c = getCommit(w, id);
    if (c.parents.length > 1 && !lastValue(p, '-m'))
      fail(`error: commit ${id} is a merge but no -m option was given.\nfatal: cherry-pick failed`);
    const parent = c.parents.length > 1 ? c.parents[Number(lastValue(p, '-m')) - 1] : c.parents[0] ?? null;
    const before = headTree(w, repo);
    const res = applyMerge(ctx, repo, treeOf(w, parent), c.tree, 'HEAD', `${short(id)} (${firstLine(c.message)})`, 'cherry-pick');
    if (res.conflicts.length) {
      repo.op = { kind: 'cherry-pick', commit: id, conflicts: res.conflicts };
      print(ctx, `error: could not apply ${short(id)}... ${firstLine(c.message)}`, 'err');
      print(
        ctx,
        'hint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git cherry-pick --continue".\nhint: You can instead skip this commit with "git cherry-pick --skip".\nhint: To abort and get back to the state before "git cherry-pick",\nhint: run "git cherry-pick --abort".',
        'err',
      );
      hint(ctx, 'Resuelve el conflicto, haz git add y después git cherry-pick --continue.');
      throw new SoftFail();
    }
    if (p.flags.has('-n')) continue;
    if (filesEqual(repo.index, before)) {
      print(ctx, `On branch ${currentBranch(repo)}\nThe previous cherry-pick is now empty, possibly due to conflict resolution.`, 'err');
      hint(ctx, 'Ese cambio ya está en tu rama, así que no hay nada que copiar.');
      continue;
    }
    const message = p.flags.has('-x') ? `${c.message}\n\n(cherry picked from commit ${id})` : c.message;
    const nid = createCommit(w, repo, { tree: { ...repo.index }, parents: [headId(repo)!], message, author: c.author, email: c.email });
    advanceHead(repo, nid, `cherry-pick: ${firstLine(c.message)}`);
    print(ctx, `[${currentBranch(repo) ?? 'detached HEAD'} ${short(nid)}] ${firstLine(c.message)}`, 'ok');
    print(ctx, ` Date: ${gitDate(c.time)}`);
    treeChangeSummary(ctx, before, repo.index);
  }
}

/* ---------------- stash ---------------- */

function stashIndex(repo: Repo, ref: string | undefined): number {
  if (!ref) return 0;
  const m = ref.match(/^(?:stash@\{(\d+)\}|(\d+))$/);
  const n = m ? Number(m[1] ?? m[2]) : NaN;
  if (Number.isNaN(n) || !repo.stash[n]) fail(`error: ${ref} is not a valid reference`, 'Mira las entradas guardadas con git stash list.');
  return n;
}

export function gitStash(ctx: Ctx, args: string[]) {
  const w = ctx.world;
  const repo = requireRepo(w);
  const sub = args[0] && !args[0].startsWith('-') ? args[0] : 'push';
  const rest = args[0] && !args[0].startsWith('-') ? args.slice(1) : args;
  switch (sub) {
    case 'push':
    case 'save': {
      const p = parseArgs(rest, { bool: ['-u|--include-untracked', '-k|--keep-index', '-q|--quiet'], value: ['-m|--message'] }, 'stash');
      const head = headId(repo);
      if (!head) fail('You do not have the initial commit yet', 'Necesitas al menos un commit para poder usar git stash.');
      const st = computeStatus(w, repo);
      const untracked = p.flags.has('-u') ? st.untracked : [];
      if (!st.staged.length && !st.unstaged.length && !untracked.length) {
        print(ctx, 'No local changes to save');
        if (st.untracked.length) hint(ctx, 'Los archivos sin seguimiento no se guardan por defecto. Usa git stash -u para incluirlos.');
        return;
      }
      const work = workdir(w, repo);
      const headT = headTree(w, repo);
      const saved: Files = {};
      for (const k of new Set([...Object.keys(repo.index), ...Object.keys(headT)])) if (k in work) saved[k] = work[k];
      for (const u of untracked) saved[u] = work[u];
      const b = currentBranch(repo) ?? '(no branch)';
      const msgArg = lastValue(p, '-m') ?? (sub === 'save' ? p.rest.join(' ') : '');
      const message = msgArg ? `On ${b}: ${msgArg}` : `WIP on ${b}: ${short(head)} ${firstLine(w.objects[head].message)}`;
      repo.stash.unshift({ message, branch: b, base: head, index: { ...repo.index }, workdir: saved });
      hardReset(w, repo, headT);
      for (const u of untracked) setWork(w, repo, u, undefined);
      print(ctx, `Saved working directory and index state ${message}`);
      return;
    }
    case 'list':
      repo.stash.forEach((s, i) => print(ctx, `stash@{${i}}: ${s.message}`));
      return;
    case 'show': {
      const p = parseArgs(rest, { bool: ['-p|--patch', '--stat'] }, 'stash show');
      const s = repo.stash[stashIndex(repo, p.rest[0])];
      if (!s) fail('No stash entries found.');
      const base = treeOf(w, s.base);
      if (p.flags.has('-p')) printDiff(ctx, base, s.workdir);
      else statLines(ctx, base, s.workdir);
      return;
    }
    case 'apply':
    case 'pop': {
      if (!repo.stash.length) fail('No stash entries found.', 'No hay nada guardado en el stash.');
      const n = stashIndex(repo, rest.find((a) => !a.startsWith('-')));
      const s = repo.stash[n];
      const ours = headTree(w, repo);
      const base = treeOf(w, s.base);
      const res = applyMerge(ctx, repo, base, s.workdir, 'Updated upstream', 'Stashed changes', 'merge');
      for (const p of new Set([...Object.keys(ours), ...Object.keys(res.tree)])) {
        if (res.conflicts.includes(p) || res.tree[p] === ours[p]) continue;
        if (p in ours) repo.index[p] = ours[p];
        else if (p in s.index) repo.index[p] = res.tree[p];
        else delete repo.index[p];
      }
      gitStatus(ctx, []);
      if (res.conflicts.length) {
        print(ctx, 'The stash entry is kept in case you need it again.', 'err');
        hint(ctx, 'Hay conflictos al recuperar el stash. Resuélvelos en los archivos; la entrada sigue guardada.');
        throw new SoftFail();
      }
      if (sub === 'pop') {
        repo.stash.splice(n, 1);
        print(ctx, `Dropped stash@{${n}} (${short(s.base)}…)`);
      }
      return;
    }
    case 'drop': {
      if (!repo.stash.length) fail('No stash entries found.');
      const n = stashIndex(repo, rest[0]);
      repo.stash.splice(n, 1);
      print(ctx, `Dropped stash@{${n}}`);
      return;
    }
    case 'clear':
      repo.stash = [];
      return;
    case 'branch': {
      const name = rest[0];
      if (!name) fail('fatal: No branch name specified');
      const n = stashIndex(repo, rest[1]);
      const s = repo.stash[n];
      createAndSwitch(ctx, repo, name, s.base, false);
      return gitStash(ctx, ['pop', `stash@{${n}}`]);
    }
    default:
      fail(`error: unknown subcommand: \`${sub}'`, 'Subcomandos: push, list, show, pop, apply, drop, clear.');
  }
}

/* ---------------- tag ---------------- */

export function gitTag(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-a|--annotate', '-d|--delete', '-f|--force', '-l|--list', '-n'], value: ['-m|--message'] }, 'tag');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.flags.has('-d')) {
    for (const t of p.rest) {
      const tag = repo.tags[t];
      if (!tag) fail(`error: tag '${t}' not found.`);
      delete repo.tags[t];
      print(ctx, `Deleted tag '${t}' (was ${short(tag.target)})`);
    }
    return;
  }
  const msg = lastValue(p, '-m');
  if (!p.rest.length || p.flags.has('-l')) {
    const pattern = p.rest[0];
    for (const name of Object.keys(repo.tags).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      if (pattern && !new RegExp('^' + pattern.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(name)) continue;
      print(ctx, p.flags.has('-n') ? `${name.padEnd(15)} ${repo.tags[name].message ?? firstLine(w.objects[repo.tags[name].target].message)}` : name);
    }
    return;
  }
  const [name, rev] = p.rest;
  validateBranchName(name);
  if (repo.tags[name] && !p.flags.has('-f')) fail(`fatal: tag '${name}' already exists`);
  const annotated = p.flags.has('-a') || msg !== undefined;
  if (annotated && msg === undefined)
    fail('fatal: no tag message?', 'En esta terminal escribe el mensaje de la etiqueta con -m: git tag -a v1.0 -m "Primera versión"');
  if (!headId(repo) && !rev) fail("fatal: Failed to resolve 'HEAD' as a valid ref.", 'Necesitas al menos un commit para poder etiquetarlo.');
  const target = resolveRev(w, repo, rev ?? 'HEAD');
  const who = annotated ? identity(w, repo) : null;
  repo.tags[name] = { name, target, annotated, message: msg, tagger: who ? `${who.name} <${who.email}>` : undefined };
}

/* ---------------- reflog ---------------- */

export function gitReflog(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--all', '--oneline'], value: ['-n|--max-count'] }, 'reflog');
  const w = ctx.world;
  const repo = requireRepo(w);
  const sub = p.rest[0];
  if (sub && sub !== 'show' && sub !== 'HEAD') fail(`error: unknown subcommand: \`${sub}'`);
  const deco = decorations(repo);
  const n = Number(lastValue(p, '-n') ?? Infinity);
  repo.reflog.slice(0, n).forEach((e, i) => {
    const d = deco.get(e.id);
    print(ctx, `${short(e.id)}${d?.length ? ` (${d.join(', ')})` : ''} HEAD@{${i}}: ${e.message}`, i === 0 ? 'info' : 'out');
  });
  if (!repo.reflog.length) hint(ctx, 'El reflog está vacío: aún no has hecho ningún commit ni movido HEAD.');
}
