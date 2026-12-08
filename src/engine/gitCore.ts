import type { Ctx } from './ctx';
import { hint, lastValue, parseArgs, print } from './ctx';
import { hasConflictMarkers } from './diff';
import { applyMerge, printDiff, statLines, treeChangeSummary } from './merge';
import {
  addReflog,
  advanceHead,
  computeStatus,
  createCommit,
  currentBranch,
  decorations,
  findRepo,
  firstLine,
  getCommit,
  getConfig,
  hardReset,
  headId,
  headTree,
  identity,
  ignoreMatcher,
  newRepo,
  reachable,
  requireRepo,
  resolveRev,
  setWork,
  sortCommits,
  treeOf,
  tryResolve,
  workdir,
} from './repo';
import type { Files, Repo, World } from './types';
import {
  fail,
  gitDate,
  globToRegExp,
  hasGlob,
  plural,
  relativeTo,
  resolvePath,
  short,
} from './util';

/* ---------------- Pathspecs ---------------- */

export function matchPaths(world: World, repo: Repo, spec: string, candidates: Iterable<string>): string[] {
  const abs = resolvePath(world.cwd, world.home, spec);
  const rel = relativeTo(repo.root, abs);
  if (rel === null) fail(`fatal: ${spec}: '${spec}' is outside repository at '${repo.root}'`);
  const list = [...new Set(candidates)];
  if (rel === '') return list.sort();
  if (hasGlob(spec)) {
    const re = globToRegExp(rel);
    const reBase = globToRegExp(rel.split('/').pop()!);
    const dirPrefix = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : relativeTo(repo.root, world.cwd) || '';
    return list
      .filter((c) => re.test(c) || (!spec.includes('/') && c.startsWith(dirPrefix ? dirPrefix.replace(/\/?$/, '/') : '') && reBase.test(c.split('/').pop()!)))
      .sort();
  }
  return list.filter((c) => c === rel || c.startsWith(rel + '/')).sort();
}

function pathspecError(spec: string): never {
  fail(
    `fatal: pathspec '${spec}' did not match any files`,
    `No hay ningún archivo llamado «${spec}». Comprueba el nombre con ls o git status.`,
  );
}

/* ---------------- init ---------------- */

export function gitInit(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-q|--quiet', '--bare'], value: ['-b|--initial-branch'] }, 'init');
  const w = ctx.world;
  const dir = p.rest[0] ? resolvePath(w.cwd, w.home, p.rest[0]) : w.cwd;
  if (p.rest[0] && !w.dirs.includes(dir)) w.dirs.push(dir);
  if (w.repos[dir]) {
    print(ctx, `Reinitialized existing Git repository in ${dir}/.git/`);
    return;
  }
  const parent = findRepo(w, dir);
  const branch = lastValue(p, '-b') ?? w.globalConfig['init.defaultbranch'] ?? 'main';
  w.repos[dir] = newRepo(dir, branch);
  print(ctx, `Initialized empty Git repository in ${dir}/.git/`);
  if (parent)
    hint(ctx, `Ojo: has creado un repositorio dentro de otro (${parent.root}). Normalmente no es lo que quieres.`);
}

/* ---------------- config ---------------- */

export function gitConfig(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    { bool: ['--global', '--local', '--system', '-l|--list', '--unset', '--get', '--show-origin'] },
    'config',
  );
  const w = ctx.world;
  const repo = findRepo(w, w.cwd);
  if (p.flags.has('-l')) {
    for (const [k, v] of Object.entries(w.globalConfig)) if (!p.flags.has('--local')) print(ctx, `${k}=${v}`);
    if (repo && !p.flags.has('--global')) {
      print(ctx, 'core.repositoryformatversion=0');
      for (const [k, v] of Object.entries(repo.config)) print(ctx, `${k}=${v}`);
    }
    return;
  }
  const [rawKey, ...valueParts] = p.rest;
  if (!rawKey) fail('error: no action specified', 'Uso: git config --global user.name "Tu Nombre"');
  if (!rawKey.includes('.')) fail(`error: key does not contain a section: ${rawKey}`, 'Las claves tienen la forma sección.nombre, por ejemplo user.name.');
  const key = rawKey.toLowerCase().replace(/^user\.name$/, 'user.name');
  const scopeGlobal = p.flags.has('--global') || p.flags.has('--system');
  if (p.flags.has('--unset')) {
    if (scopeGlobal) delete w.globalConfig[key];
    else if (repo) delete repo.config[key];
    return;
  }
  const value = valueParts[0] ?? '';
  if (valueParts.length > 1)
    hint(ctx, `Solo se ha guardado «${value}». Si el valor tiene espacios, escríbelo entre comillas: git config ${p.flags.has('--global') ? '--global ' : ''}${rawKey} "${valueParts.join(' ')}"`);
  if (!valueParts.length || p.flags.has('--get')) {
    const v = scopeGlobal ? w.globalConfig[key] : p.flags.has('--local') ? repo?.config[key] : getConfig(w, repo, key);
    if (v !== undefined) print(ctx, v);
    return;
  }
  if (scopeGlobal) w.globalConfig[key] = value;
  else {
    if (!repo)
      fail(
        'fatal: not in a git directory',
        'Sin --global, la configuración se guarda en el repositorio actual. Añade --global para que valga en todos.',
      );
    repo.config[key] = value;
  }
}

/* ---------------- status ---------------- */

export function trackingInfo(world: World, repo: Repo): string[] {
  const b = currentBranch(repo);
  if (!b) return [];
  const up = repo.upstream[b];
  if (!up) return [];
  const local = repo.branches[b];
  const remote = repo.remoteBranches[up];
  if (!remote) return [`Your branch is based on '${up}', but the upstream is gone.`, '  (use "git branch --unset-upstream" to fixup)'];
  if (!local) return [];
  const ra = reachable(world, [local]);
  const rb = reachable(world, [remote]);
  const ahead = [...ra].filter((x) => !rb.has(x)).length;
  const behind = [...rb].filter((x) => !ra.has(x)).length;
  if (!ahead && !behind) return [`Your branch is up to date with '${up}'.`];
  if (ahead && !behind)
    return [`Your branch is ahead of '${up}' by ${plural(ahead, 'commit', 'commits')}.`, '  (use "git push" to publish your local commits)'];
  if (!ahead && behind)
    return [
      `Your branch is behind '${up}' by ${plural(behind, 'commit', 'commits')}, and can be fast-forwarded.`,
      '  (use "git pull" to update your local branch)',
    ];
  return [
    `Your branch and '${up}' have diverged,`,
    `and have ${ahead} and ${behind} different commits each, respectively.`,
    '  (use "git pull" if you want to integrate the remote branch with yours)',
  ];
}

function collapseUntracked(repo: Repo, untracked: string[]): string[] {
  const out = new Set<string>();
  for (const u of untracked) {
    const seg = u.split('/')[0];
    if (u.includes('/') && !Object.keys(repo.index).some((k) => k.startsWith(seg + '/'))) out.add(seg + '/');
    else out.add(u);
  }
  return [...out];
}

const KIND_LABEL = { new: 'new file:   ', modified: 'modified:   ', deleted: 'deleted:    ' } as const;

export function gitStatus(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-s|--short', '-b|--branch', '--ignored'] }, 'status');
  const w = ctx.world;
  const repo = requireRepo(w);
  const st = computeStatus(w, repo);
  if (p.flags.has('-s')) {
    const rows = new Map<string, [string, string]>();
    const code = { new: 'A', modified: 'M', deleted: 'D' } as const;
    for (const c of st.staged) rows.set(c.path, [code[c.kind], ' ']);
    for (const c of st.unstaged) rows.set(c.path, [rows.get(c.path)?.[0] ?? ' ', code[c.kind]]);
    for (const c of st.conflicts) print(ctx, `UU ${c}`, 'err');
    for (const [path, [x, y]] of [...rows.entries()].sort()) print(ctx, `${x}${y} ${path}`, x !== ' ' ? 'ok' : 'err');
    for (const u of collapseUntracked(repo, st.untracked)) print(ctx, `?? ${u}`, 'err');
    return;
  }
  const b = currentBranch(repo);
  if (repo.op?.kind === 'rebase') {
    print(ctx, `interactive rebase in progress; onto ${repo.op.ontoName}`);
    print(ctx, `You are currently rebasing${repo.op.branch ? ` branch '${repo.op.branch}'` : ''}.`);
    print(ctx, st.conflicts.length ? '  (fix conflicts and then run "git rebase --continue")' : '  (all conflicts fixed: run "git rebase --continue")');
    print(ctx, '  (use "git rebase --abort" to check out the original branch)');
  } else if (b) print(ctx, `On branch ${b}`);
  else print(ctx, `HEAD detached at ${short(headId(repo)!)}`, 'err');
  for (const l of trackingInfo(w, repo)) print(ctx, l);
  if (!headId(repo)) print(ctx, '\nNo commits yet');
  if (repo.op?.kind === 'merge') {
    print(ctx, '');
    if (st.conflicts.length) {
      print(ctx, 'You have unmerged paths.');
      print(ctx, '  (fix conflicts and run "git commit")');
      print(ctx, '  (use "git merge --abort" to abort the merge)');
    } else {
      print(ctx, 'All conflicts fixed but you are still merging.');
      print(ctx, '  (use "git commit" to conclude merge)');
    }
  }
  if (repo.op?.kind === 'cherry-pick' || repo.op?.kind === 'revert') {
    const v = repo.op.kind;
    print(ctx, `\nYou are currently ${v === 'revert' ? 'reverting' : 'cherry-picking'} commit ${short(repo.op.commit)}.`);
    print(ctx, `  (fix conflicts and run "git ${v} --continue")`);
    print(ctx, `  (use "git ${v} --abort" to cancel the ${v} operation)`);
  }
  if (st.staged.length) {
    print(ctx, '\nChanges to be committed:');
    print(ctx, headId(repo) ? '  (use "git restore --staged <file>..." to unstage)' : '  (use "git rm --cached <file>..." to unstage)');
    for (const c of st.staged) print(ctx, `\t${KIND_LABEL[c.kind]}${c.path}`, 'ok');
  }
  if (st.conflicts.length) {
    print(ctx, '\nUnmerged paths:');
    print(ctx, '  (use "git add <file>..." to mark resolution)');
    for (const c of st.conflicts) print(ctx, `\tboth modified:   ${c}`, 'err');
  }
  if (st.unstaged.length) {
    print(ctx, '\nChanges not staged for commit:');
    print(ctx, '  (use "git add <file>..." to update what will be committed)');
    print(ctx, '  (use "git restore <file>..." to discard changes in working directory)');
    for (const c of st.unstaged) print(ctx, `\t${KIND_LABEL[c.kind]}${c.path}`, 'err');
  }
  if (st.untracked.length) {
    print(ctx, '\nUntracked files:');
    print(ctx, '  (use "git add <file>..." to include in what will be committed)');
    for (const u of collapseUntracked(repo, st.untracked)) print(ctx, `\t${u}`, 'err');
  }
  if (p.flags.has('--ignored') && st.ignored.length) {
    print(ctx, '\nIgnored files:');
    for (const u of st.ignored) print(ctx, `\t${u}`, 'meta');
  }
  print(ctx, '');
  if (st.staged.length || st.conflicts.length) return;
  if (st.unstaged.length) print(ctx, 'no changes added to commit (use "git add" and/or "git commit -a")');
  else if (st.untracked.length)
    print(ctx, headId(repo) ? 'nothing added to commit but untracked files present (use "git add" to track)' : 'nothing added to commit but untracked files present (use "git add" to track)');
  else if (!headId(repo)) print(ctx, 'nothing to commit (create/copy files and use "git add" to track)');
  else print(ctx, 'nothing to commit, working tree clean');
}

/* ---------------- add / rm / mv ---------------- */

export function gitAdd(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-A|--all', '-u|--update', '-f|--force', '-v|--verbose', '-n|--dry-run'] }, 'add');
  const w = ctx.world;
  const repo = requireRepo(w);
  const work = workdir(w, repo);
  const ignored = ignoreMatcher(w, repo);
  const specs = [...p.rest, ...(p.paths ?? [])];
  if (!specs.length && !p.flags.has('-A') && !p.flags.has('-u'))
    fail("Nothing specified, nothing added.\nhint: Maybe you wanted to say 'git add .'?", 'Indica qué archivos añadir, por ejemplo «git add archivo.txt» o «git add .» para todos.');
  const candidates = new Set([...Object.keys(work), ...Object.keys(repo.index)]);
  let targets: string[] = [];
  if (!specs.length) targets = [...candidates];
  for (const spec of specs) {
    const m = matchPaths(w, repo, spec, candidates);
    if (!m.length) pathspecError(spec);
    const rel = relativeTo(repo.root, resolvePath(w.cwd, w.home, spec));
    const explicitIgnored = m.filter((x) => x === rel && ignored(x) && !(x in repo.index));
    if (explicitIgnored.length && !p.flags.has('-f'))
      fail(
        `The following paths are ignored by one of your .gitignore files:\n${explicitIgnored.join('\n')}\nhint: Use -f if you really want to add them.`,
        'Ese archivo está en .gitignore, así que Git lo ignora a propósito.',
      );
    targets.push(...m);
  }
  if (p.flags.has('-u')) targets = targets.filter((t) => t in repo.index);
  const conflicts = repo.op?.conflicts ?? [];
  for (const t of new Set(targets)) {
    if (!(t in repo.index) && ignored(t) && !p.flags.has('-f')) continue;
    if (p.flags.has('-n')) {
      print(ctx, `add '${t}'`);
      continue;
    }
    if (t in work) repo.index[t] = work[t];
    else delete repo.index[t];
    if (p.flags.has('-v')) print(ctx, `add '${t}'`);
    const ci = conflicts.indexOf(t);
    if (ci >= 0) {
      conflicts.splice(ci, 1);
      if (hasConflictMarkers(work[t]))
        hint(ctx, `«${t}» todavía contiene marcadores de conflicto (<<<<<<<). ¿Seguro que lo has resuelto?`);
    }
  }
}

export function gitRm(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--cached', '-r', '-f|--force', '-q|--quiet'] }, 'rm');
  const w = ctx.world;
  const repo = requireRepo(w);
  const specs = [...p.rest, ...(p.paths ?? [])];
  if (!specs.length) fail('usage: git rm [<options>] [--] <file>...', 'Indica el archivo que quieres borrar: git rm archivo.txt');
  const head = headTree(w, repo);
  const work = workdir(w, repo);
  for (const spec of specs) {
    const m = matchPaths(w, repo, spec, Object.keys(repo.index));
    if (!m.length) pathspecError(spec);
    const rel = relativeTo(repo.root, resolvePath(w.cwd, w.home, spec));
    if (m.some((x) => x !== rel) && !p.flags.has('-r'))
      fail(`fatal: not removing '${spec}' recursively without -r`, 'Para borrar una carpeta usa git rm -r carpeta');
    for (const t of m) {
      if (!p.flags.has('--cached') && !p.flags.has('-f') && (repo.index[t] !== head[t] || (t in work && work[t] !== repo.index[t])))
        fail(
          `error: the following file has ${repo.index[t] !== head[t] ? 'changes staged in the index' : 'local modifications'}:\n    ${t}\n(use --cached to keep the file, or -f to force removal)`,
        );
      delete repo.index[t];
      if (!p.flags.has('--cached')) setWork(w, repo, t, undefined);
      if (!p.flags.has('-q')) print(ctx, `rm '${t}'`);
    }
  }
}

export function gitMv(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-f|--force'] }, 'mv');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.rest.length !== 2) fail('usage: git mv [<options>] <source>... <destination>');
  const [srcSpec, dstSpec] = p.rest;
  const src = relativeTo(repo.root, resolvePath(w.cwd, w.home, srcSpec));
  let dst = relativeTo(repo.root, resolvePath(w.cwd, w.home, dstSpec));
  if (src === null || dst === null) fail('fatal: bad source or destination');
  if (!(src in repo.index)) fail(`fatal: not under version control, source=${src}, destination=${dst}`);
  if (w.dirs.includes(resolvePath(w.cwd, w.home, dstSpec)) || Object.keys(repo.index).some((k) => k.startsWith(dst + '/')))
    dst = `${dst}/${src.split('/').pop()}`;
  const work = workdir(w, repo);
  if (dst in work && !p.flags.has('-f')) fail(`fatal: destination exists, source=${src}, destination=${dst}`);
  repo.index[dst] = repo.index[src];
  delete repo.index[src];
  setWork(w, repo, dst, work[src] ?? repo.index[dst]);
  setWork(w, repo, src, undefined);
}

/* ---------------- commit ---------------- */

export function gitCommit(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    {
      bool: ['-a|--all', '--amend', '--no-edit', '--allow-empty', '-q|--quiet', '-v|--verbose'],
      value: ['-m|--message'],
    },
    'commit',
  );
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.rest.length)
    fail(
      `error: pathspec '${p.rest[0]}' did not match any file(s) known to git`,
      p.flags.has('-m') || !p.values['-m']
        ? 'Si el mensaje tiene espacios, ponlo entre comillas: git commit -m "Mi mensaje".'
        : undefined,
    );
  if (repo.op && repo.op.conflicts.length)
    fail(
      'error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add/rm <file>\'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.',
      'Resuelve los conflictos en los archivos, márcalos con git add y vuelve a intentarlo.',
    );
  identity(w, repo);
  const head = headId(repo);
  const amend = p.flags.has('--amend');
  if (amend && !head) fail('fatal: You have nothing to amend.');
  if (p.flags.has('-a')) {
    const work = workdir(w, repo);
    for (const t of new Set([...Object.keys(repo.index), ...Object.keys(headTree(w, repo))])) {
      if (t in work) repo.index[t] = work[t];
      else delete repo.index[t];
    }
  }
  const msgs = p.values['-m'];
  let message = msgs ? msgs.join('\n\n') : '';
  const op = repo.op;
  if (!msgs) {
    if (amend) message = getCommit(w, head!).message;
    else if (op?.kind === 'merge') message = op.message;
    else if (op?.kind === 'cherry-pick') message = getCommit(w, op.commit).message;
    else if (op?.kind === 'revert') message = revertMessage(w, op.commit);
    else if (op?.kind === 'rebase') message = op.current.message ?? getCommit(w, op.current.id).message;
    else
      fail(
        'Aborting commit due to empty commit message.',
        'En esta terminal no se abre un editor: escribe el mensaje con -m, por ejemplo git commit -m "Añade portada".',
      );
  }
  if (!message.trim()) fail('Aborting commit due to empty commit message.');
  const prevTree = amend ? treeOf(w, getCommit(w, head!).parents[0] ?? null) : headTree(w, repo);
  const isMerge = op?.kind === 'merge';
  const unchanged = JSON.stringify(sortObj(repo.index)) === JSON.stringify(sortObj(headTree(w, repo)));
  if (unchanged && !amend && !isMerge && !p.flags.has('--allow-empty')) {
    const st = computeStatus(w, repo);
    const b = currentBranch(repo);
    print(ctx, b ? `On branch ${b}` : `HEAD detached at ${short(head ?? '')}`);
    if (st.unstaged.length) {
      print(ctx, 'Changes not staged for commit:');
      for (const c of st.unstaged) print(ctx, `\t${KIND_LABEL[c.kind]}${c.path}`, 'err');
      print(ctx, '\nno changes added to commit (use "git add" and/or "git commit -a")');
      hint(ctx, 'Hay cambios, pero no están en el área de preparación. Usa git add antes de hacer commit.');
    } else if (st.untracked.length) {
      print(ctx, 'Untracked files:');
      for (const u of collapseUntracked(repo, st.untracked)) print(ctx, `\t${u}`, 'err');
      print(ctx, '\nnothing added to commit but untracked files present (use "git add" to track)');
      hint(ctx, 'Primero añade los archivos al área de preparación con git add.');
    } else print(ctx, head ? 'nothing to commit, working tree clean' : 'nothing to commit (create/copy files and use "git add" to track)');
    throw new SoftFail();
  }
  const parents = amend ? getCommit(w, head!).parents : head ? [head] : [];
  if (isMerge) parents.push(op.theirs);
  let authorData: { author?: string; email?: string } = {};
  if (op?.kind === 'cherry-pick') {
    const c = getCommit(w, op.commit);
    authorData = { author: c.author, email: c.email };
  }
  const id = createCommit(w, repo, { tree: { ...repo.index }, parents, message, ...authorData });
  const kind = amend ? 'commit (amend)' : !head ? 'commit (initial)' : isMerge ? 'commit (merge)' : op?.kind === 'cherry-pick' ? 'cherry-pick' : 'commit';
  if (amend) repo.origHead = head;
  advanceHead(repo, id, `${kind}: ${firstLine(message)}`);
  if (op && op.kind !== 'rebase') repo.op = null;
  const b = currentBranch(repo);
  if (!p.flags.has('-q')) {
    print(ctx, `[${b ?? 'detached HEAD'}${!head ? ' (root-commit)' : ''} ${short(id)}] ${firstLine(message)}`, 'ok');
    treeChangeSummary(ctx, prevTree, repo.index);
  }
}

/** Para comandos que terminan sin éxito pero sin mensaje de error adicional. */
export class SoftFail extends Error {}

function sortObj(o: Files) {
  return Object.keys(o)
    .sort()
    .map((k) => [k, o[k]]);
}

export function revertMessage(w: World, id: string) {
  return `Revert "${firstLine(getCommit(w, id).message)}"\n\nThis reverts commit ${id}.`;
}

/* ---------------- log ---------------- */

function asciiGraph(world: World, ids: string[], render: (id: string) => string[]): string[] {
  const out: string[] = [];
  let cols: string[] = [];
  const visible = new Set(ids);
  for (const id of ids) {
    let idx = cols.indexOf(id);
    if (idx === -1) {
      cols.push(id);
      idx = cols.length - 1;
    }
    // Columnas duplicadas que convergen en este commit
    const dups = cols.map((c, k) => (c === id && k !== idx ? k : -1)).filter((k) => k >= 0);
    if (dups.length) {
      const chars: string[] = Array(cols.length * 2).fill(' ');
      let shift = 0;
      cols.forEach((_, k) => {
        if (dups.includes(k)) {
          chars[2 * k - 1] = '/';
          shift++;
        } else if (shift) chars[2 * k - 1] = '/';
        else chars[2 * k] = '|';
      });
      out.push(chars.join('').trimEnd());
      cols = cols.filter((_, k) => !dups.includes(k));
      idx = cols.indexOf(id);
    }
    const body = render(id);
    const prefix = cols.map((_, k) => (k === idx ? '*' : '|')).join(' ');
    out.push(`${prefix} ${body[0]}`);
    const cont = cols.map(() => '|').join(' ');
    for (const extra of body.slice(1)) out.push(`${cont} ${extra}`.trimEnd());
    const parents = world.objects[id].parents.filter((p) => visible.has(p));
    if (!parents.length) {
      cols.splice(idx, 1);
    } else {
      cols[idx] = parents[0];
      for (const extra of parents.slice(1)) {
        const chars: string[] = Array((cols.length + 1) * 2).fill(' ');
        cols.forEach((_, k) => {
          if (k <= idx) chars[2 * k] = '|';
          else chars[2 * k + 1] = '\\';
        });
        chars[2 * idx + 1] = '\\';
        out.push(chars.join('').trimEnd());
        cols.splice(idx + 1, 0, extra);
      }
    }
  }
  return out;
}

export function gitLog(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    {
      bool: ['--oneline', '--graph', '--all', '--decorate', '--reverse', '--stat', '-p|--patch', '--first-parent'],
      value: ['-n|--max-count', '--author', '--grep', '--pretty|--format'],
    },
    'log',
  );
  const w = ctx.world;
  const repo = requireRepo(w);
  let include: string[] = [];
  let exclude: string[] = [];
  const pathFilter: string[] = [...(p.paths ?? [])];
  for (const r of p.rest) {
    if (r.includes('..')) {
      const [a, b] = r.split('..');
      exclude.push(resolveRev(w, repo, a || 'HEAD'));
      include.push(resolveRev(w, repo, b || 'HEAD'));
    } else if (r.startsWith('^')) exclude.push(resolveRev(w, repo, r.slice(1)));
    else {
      const id = tryResolve(w, repo, r);
      if (id) include.push(id);
      else if (matchPaths(w, repo, r, Object.keys(repo.index)).length) pathFilter.push(r);
      else resolveRev(w, repo, r);
    }
  }
  if (p.flags.has('--all')) include.push(...Object.values(repo.branches), ...Object.values(repo.remoteBranches), ...Object.values(repo.tags).map((t) => t.target));
  if (!include.length) {
    const h = headId(repo);
    if (!h) {
      const b = currentBranch(repo);
      fail(`fatal: your current branch '${b}' does not have any commits yet`, 'Aún no hay commits. Crea el primero con git add y git commit.');
    }
    include = [h];
    if (p.flags.has('--all')) include.push(h);
  }
  if (p.flags.has('--all') && headId(repo)) include.push(headId(repo)!);
  let set: Set<string>;
  if (p.flags.has('--first-parent')) {
    set = new Set();
    for (const s of include) {
      let c: string | undefined = s;
      while (c) {
        set.add(c);
        c = w.objects[c].parents[0];
      }
    }
  } else set = reachable(w, include);
  const ex = reachable(w, exclude);
  exclude = [];
  let ids = sortCommits(w, [...set].filter((x) => !ex.has(x)));
  if (pathFilter.length) {
    const rels = pathFilter.map((s) => relativeTo(repo.root, resolvePath(w.cwd, w.home, s)) ?? s);
    ids = ids.filter((id) => {
      const c = w.objects[id];
      const before = treeOf(w, c.parents[0] ?? null);
      return rels.some((r) => Object.keys({ ...before, ...c.tree }).some((k) => (k === r || k.startsWith(r + '/')) && before[k] !== c.tree[k]));
    });
  }
  const author = lastValue(p, '--author');
  if (author) ids = ids.filter((id) => (w.objects[id].author + ' ' + w.objects[id].email).toLowerCase().includes(author.toLowerCase()));
  const grep = lastValue(p, '--grep');
  if (grep) ids = ids.filter((id) => w.objects[id].message.toLowerCase().includes(grep.toLowerCase()));
  const n = lastValue(p, '-n');
  if (n) ids = ids.slice(0, Number(n));
  if (p.flags.has('--reverse')) ids.reverse();
  const deco = decorations(repo);
  const decoStr = (id: string) => (deco.get(id)?.length ? ` (${deco.get(id)!.join(', ')})` : '');
  const fmt = lastValue(p, '--pretty');
  const oneline = p.flags.has('--oneline') || fmt === 'oneline';
  const render = (id: string): string[] => {
    const c = w.objects[id];
    if (oneline) return [`${short(id)}${decoStr(id)} ${firstLine(c.message)}`];
    const lines = [`commit ${id}${decoStr(id)}`];
    if (c.parents.length > 1) lines.push(`Merge: ${c.parents.map(short).join(' ')}`);
    lines.push(`Author: ${c.author} <${c.email}>`, `Date:   ${gitDate(c.time)}`, '');
    for (const l of c.message.split('\n')) lines.push(`    ${l}`);
    lines.push('');
    return lines;
  };
  const lines = p.flags.has('--graph') ? asciiGraph(w, ids, render) : ids.flatMap(render);
  for (const l of lines) {
    const kind = /^[|\\/ *]*commit /.test(l) || (oneline && /^[|\\/ *]*[0-9a-f]{7}/.test(l)) ? 'info' : 'out';
    print(ctx, l, kind);
  }
}

/* ---------------- diff / show ---------------- */

export function gitDiff(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--staged|--cached', '--name-only', '--stat', '--name-status'] }, 'diff');
  const w = ctx.world;
  const repo = requireRepo(w);
  const revs: string[] = [];
  const specs = [...(p.paths ?? [])];
  for (const r of p.rest) {
    if (r.includes('..') && !p.paths) {
      const [a, b] = r.split('..');
      revs.push(a || 'HEAD', b || 'HEAD');
    } else if (!p.paths && tryResolve(w, repo, r)) revs.push(r);
    else specs.push(r);
  }
  let before: Files;
  let after: Files;
  if (revs.length >= 2) {
    before = treeOf(w, resolveRev(w, repo, revs[0]));
    after = treeOf(w, resolveRev(w, repo, revs[1]));
  } else if (p.flags.has('--staged')) {
    before = revs[0] ? treeOf(w, resolveRev(w, repo, revs[0])) : headTree(w, repo);
    after = repo.index;
  } else if (revs.length === 1) {
    before = treeOf(w, resolveRev(w, repo, revs[0]));
    const work = workdir(w, repo);
    after = {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(repo.index)])) if (k in work) after[k] = work[k];
  } else {
    before = repo.index;
    const work = workdir(w, repo);
    after = {};
    for (const k of Object.keys(repo.index)) if (k in work) after[k] = work[k];
    // Archivos en conflicto: muestra el contenido con marcadores
  }
  let paths: string[] | undefined;
  if (specs.length) {
    const cands = new Set([...Object.keys(before), ...Object.keys(after)]);
    paths = specs.flatMap((s) => matchPaths(w, repo, s, cands));
  }
  const changed = (paths ?? [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()).filter(
    (k) => before[k] !== after[k],
  );
  if (p.flags.has('--name-only')) {
    for (const k of changed) print(ctx, k);
    return;
  }
  if (p.flags.has('--name-status')) {
    for (const k of changed) print(ctx, `${!(k in before) ? 'A' : !(k in after) ? 'D' : 'M'}\t${k}`);
    return;
  }
  if (p.flags.has('--stat')) {
    if (changed.length) {
      const b: Files = {};
      const a: Files = {};
      for (const k of changed) {
        if (k in before) b[k] = before[k];
        if (k in after) a[k] = after[k];
      }
      statLines(ctx, b, a);
    }
    return;
  }
  printDiff(ctx, before, after, changed);
}

export function gitShow(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--stat', '--name-only', '--oneline'] }, 'show');
  const w = ctx.world;
  const repo = requireRepo(w);
  const rev = p.rest[0] ?? 'HEAD';
  if (rev.includes(':')) {
    const [r, path] = rev.split(':');
    const tree = r ? treeOf(w, resolveRev(w, repo, r)) : repo.index;
    if (!(path in tree)) fail(`fatal: path '${path}' does not exist in '${r || 'the index'}'`);
    print(ctx, tree[path].replace(/\n$/, ''));
    return;
  }
  const tag = repo.tags[rev];
  if (tag?.annotated) {
    print(ctx, `tag ${tag.name}`, 'info');
    print(ctx, `Tagger: ${tag.tagger ?? ''}`);
    print(ctx, '');
    print(ctx, tag.message ?? '');
    print(ctx, '');
  }
  const id = resolveRev(w, repo, rev);
  const c = w.objects[id];
  const deco = decorations(repo).get(id);
  if (p.flags.has('--oneline')) print(ctx, `${short(id)}${deco?.length ? ` (${deco.join(', ')})` : ''} ${firstLine(c.message)}`, 'info');
  else {
    print(ctx, `commit ${id}${deco?.length ? ` (${deco.join(', ')})` : ''}`, 'info');
    if (c.parents.length > 1) print(ctx, `Merge: ${c.parents.map(short).join(' ')}`);
    print(ctx, `Author: ${c.author} <${c.email}>`);
    print(ctx, `Date:   ${gitDate(c.time)}`);
    print(ctx, '');
    for (const l of c.message.split('\n')) print(ctx, `    ${l}`);
    print(ctx, '');
  }
  if (c.parents.length > 1) return;
  const before = treeOf(w, c.parents[0] ?? null);
  if (p.flags.has('--stat')) statLines(ctx, before, c.tree);
  else if (p.flags.has('--name-only')) {
    for (const k of [...new Set([...Object.keys(before), ...Object.keys(c.tree)])].sort()) if (before[k] !== c.tree[k]) print(ctx, k);
  } else printDiff(ctx, before, c.tree);
}

/* ---------------- restore / reset / revert ---------------- */

export function gitRestore(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-S|--staged', '-W|--worktree'], value: ['-s|--source'] }, 'restore');
  const w = ctx.world;
  const repo = requireRepo(w);
  const specs = [...p.rest, ...(p.paths ?? [])];
  if (!specs.length) fail('fatal: you must specify path(s) to restore', 'Indica qué archivo restaurar: git restore archivo.txt');
  const staged = p.flags.has('-S');
  const worktree = p.flags.has('-W') || !staged;
  const sourceRev = lastValue(p, '-s');
  const sourceTree = sourceRev ? treeOf(w, resolveRev(w, repo, sourceRev)) : null;
  const head = headTree(w, repo);
  for (const spec of specs) {
    const cands = new Set([...Object.keys(repo.index), ...Object.keys(head), ...Object.keys(sourceTree ?? {})]);
    const m = matchPaths(w, repo, spec, cands);
    if (!m.length)
      fail(
        `error: pathspec '${spec}' did not match any file(s) known to git`,
        'git restore solo funciona con archivos que Git ya conoce (con seguimiento).',
      );
    for (const t of m) {
      if (staged) {
        const src = sourceTree ?? head;
        if (t in src) repo.index[t] = src[t];
        else delete repo.index[t];
      }
      if (worktree) {
        const src = sourceTree ?? (staged ? head : repo.index);
        setWork(w, repo, t, src[t]);
        if (staged && !(t in src)) setWork(w, repo, t, undefined);
      }
    }
  }
}

export function gitReset(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--soft', '--mixed', '--hard', '-q|--quiet', '--merge', '--keep'] }, 'reset');
  const w = ctx.world;
  const repo = requireRepo(w);
  let rev = 'HEAD';
  let specs = [...(p.paths ?? [])];
  if (p.rest.length) {
    if (tryResolve(w, repo, p.rest[0])) {
      rev = p.rest[0];
      specs.push(...p.rest.slice(1));
    } else specs = [...p.rest, ...specs];
  }
  const head = headId(repo);
  if (specs.length) {
    if (p.flags.has('--hard') || p.flags.has('--soft'))
      fail(`fatal: Cannot do ${p.flags.has('--hard') ? 'hard' : 'soft'} reset with paths.`, 'Para descartar cambios de un archivo usa git restore archivo.');
    const tree = head || rev !== 'HEAD' ? treeOf(w, resolveRev(w, repo, rev)) : {};
    for (const spec of specs) {
      const m = matchPaths(w, repo, spec, new Set([...Object.keys(repo.index), ...Object.keys(tree)]));
      if (!m.length) pathspecError(spec);
      for (const t of m) {
        if (t in tree) repo.index[t] = tree[t];
        else delete repo.index[t];
      }
    }
    unstagedReport(ctx, w, repo);
    return;
  }
  if (!head && rev === 'HEAD') {
    repo.index = {};
    return;
  }
  const target = resolveRev(w, repo, rev);
  const tree = treeOf(w, target);
  repo.origHead = head;
  if (p.flags.has('--hard') || p.flags.has('--merge') || p.flags.has('--keep')) {
    if (head) {
      // primero fija HEAD y después iguala índice y directorio
      hardReset(w, repo, tree);
    }
    repo.op = null;
  }
  if (repo.head.kind === 'branch') repo.branches[repo.head.name] = target;
  else repo.head = { kind: 'detached', id: target };
  addReflog(repo, target, `reset: moving to ${rev}`);
  if (p.flags.has('--hard') || p.flags.has('--merge') || p.flags.has('--keep')) {
    print(ctx, `HEAD is now at ${short(target)} ${firstLine(w.objects[target].message)}`);
    return;
  }
  if (!p.flags.has('--soft')) {
    repo.index = { ...tree };
    if (repo.op) repo.op = null;
    if (!p.flags.has('-q')) unstagedReport(ctx, w, repo);
  }
}

function unstagedReport(ctx: Ctx, w: World, repo: Repo) {
  const st = computeStatus(w, repo);
  if (!st.unstaged.length) return;
  print(ctx, 'Unstaged changes after reset:');
  for (const c of st.unstaged) print(ctx, `${c.kind === 'deleted' ? 'D' : 'M'}\t${c.path}`);
}

export function requireCleanForOp(ctx: Ctx, repo: Repo, verb: string) {
  const st = computeStatus(ctx.world, repo);
  if (st.staged.length || st.unstaged.length)
    fail(
      `error: your local changes would be overwritten by ${verb}.\nhint: commit your changes or stash them to proceed.\nfatal: ${verb} failed`,
      'Guarda los cambios pendientes con un commit o apártalos con git stash antes de seguir.',
    );
}

export function gitRevert(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--no-edit', '--continue', '--abort', '--skip', '-n|--no-commit'], value: ['-m|--mainline'] }, 'revert');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (p.flags.has('--abort') || p.flags.has('--skip') || p.flags.has('--continue')) {
    if (repo.op?.kind !== 'revert') fail('error: no revert in progress\nfatal: revert failed');
    if (p.flags.has('--continue')) return gitCommit(ctx, []);
    hardReset(w, repo, headTree(w, repo));
    repo.op = null;
    return;
  }
  if (!p.rest.length) fail('usage: git revert [<options>] <commit-ish>...', 'Indica qué commit quieres revertir, por ejemplo git revert HEAD');
  if (repo.op) fail('error: there is an operation in progress.\nfatal: revert failed', 'Termina o cancela la operación en curso (merge, rebase...) antes de revertir.');
  requireCleanForOp(ctx, repo, 'revert');
  for (const rev of p.rest) {
    const id = resolveRev(w, repo, rev);
    const c = getCommit(w, id);
    let parent = c.parents[0] ?? null;
    if (c.parents.length > 1) {
      const m = lastValue(p, '-m');
      if (!m)
        fail(
          `error: commit ${id} is a merge but no -m option was given.\nfatal: revert failed`,
          'Para revertir un merge indica qué padre es la línea principal: git revert -m 1 <commit>.',
        );
      parent = c.parents[Number(m) - 1];
    }
    const res = applyMerge(ctx, repo, c.tree, treeOf(w, parent), 'HEAD', `parent of ${short(id)} (${firstLine(c.message)})`, 'revert');
    if (res.conflicts.length) {
      repo.op = { kind: 'revert', commit: id, conflicts: res.conflicts };
      print(ctx, `error: could not revert ${short(id)}... ${firstLine(c.message)}`, 'err');
      print(ctx, 'hint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git revert --continue".\nhint: To abort and get back to the state before "git revert",\nhint: run "git revert --abort".', 'err');
      hint(ctx, 'Hay un conflicto: edita los archivos marcados, haz git add y después git revert --continue.');
      throw new SoftFail();
    }
    if (p.flags.has('-n')) continue;
    const before = headTree(w, repo);
    const msg = revertMessage(w, id);
    const nid = createCommit(w, repo, { tree: { ...repo.index }, parents: [headId(repo)!], message: msg });
    advanceHead(repo, nid, `revert: ${firstLine(msg)}`);
    print(ctx, `[${currentBranch(repo) ?? 'detached HEAD'} ${short(nid)}] ${firstLine(msg)}`, 'ok');
    treeChangeSummary(ctx, before, repo.index);
  }
}
