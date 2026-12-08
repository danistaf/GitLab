import type { Ctx } from './ctx';
import { hint, parseArgs, print } from './ctx';
import { gitRebase, mergeInto, validateBranchName } from './gitBranch';
import { SoftFail } from './gitCore';
import { canPush, parseGhUrl, repoUrl, runWorkflows } from './github';
import { addReflog, currentBranch, getConfig, headId, isAncestor, newRepo, reachable, requireRepo, treeOf } from './repo';
import type { Repo, World } from './types';
import { fail, plural, prettyPath, resolvePath, short } from './util';

/* ---------------- remote ---------------- */

export function gitRemote(ctx: Ctx, args: string[]) {
  const w = ctx.world;
  const repo = requireRepo(w);
  const verbose = args[0] === '-v' || args[0] === '--verbose';
  const sub = verbose ? undefined : args[0];
  const rest = args.slice(1);
  switch (sub) {
    case undefined:
      for (const r of Object.values(repo.remotes)) {
        if (verbose) {
          print(ctx, `${r.name}\t${r.url} (fetch)`);
          print(ctx, `${r.name}\t${r.url} (push)`);
        } else print(ctx, r.name);
      }
      if (!Object.keys(repo.remotes).length && verbose) hint(ctx, 'Este repositorio aún no tiene remotos. Añade uno con git remote add origin <url>.');
      return;
    case 'add': {
      const [name, url] = rest;
      if (!name || !url) fail('usage: git remote add <name> <url>', 'Ejemplo: git remote add origin https://github.com/usuario/repo.git');
      if (repo.remotes[name]) fail(`error: remote ${name} already exists.`, `Ya hay un remoto llamado ${name}. Mira cuál es con git remote -v o cámbialo con git remote set-url.`);
      repo.remotes[name] = { name, url };
      if (!parseGhUrl(url)) hint(ctx, 'Esa URL no parece de GitHub. En este simulador usa https://github.com/usuario/repo.git');
      return;
    }
    case 'remove':
    case 'rm': {
      const [name] = rest;
      if (!repo.remotes[name]) fail(`error: No such remote: '${name}'`);
      delete repo.remotes[name];
      for (const k of Object.keys(repo.remoteBranches)) if (k.startsWith(name + '/')) delete repo.remoteBranches[k];
      for (const [b, up] of Object.entries(repo.upstream)) if (up.startsWith(name + '/')) delete repo.upstream[b];
      return;
    }
    case 'rename': {
      const [from, to] = rest;
      if (!repo.remotes[from]) fail(`error: No such remote: '${from}'`);
      if (repo.remotes[to]) fail(`error: remote ${to} already exists.`);
      repo.remotes[to] = { name: to, url: repo.remotes[from].url };
      delete repo.remotes[from];
      for (const [k, v] of Object.entries(repo.remoteBranches))
        if (k.startsWith(from + '/')) {
          repo.remoteBranches[to + k.slice(from.length)] = v;
          delete repo.remoteBranches[k];
        }
      for (const [b, up] of Object.entries(repo.upstream)) if (up.startsWith(from + '/')) repo.upstream[b] = to + up.slice(from.length);
      return;
    }
    case 'get-url': {
      const r = repo.remotes[rest[0]];
      if (!r) fail(`error: No such remote '${rest[0]}'`);
      print(ctx, r.url);
      return;
    }
    case 'set-url': {
      const [name, url] = rest;
      if (!repo.remotes[name]) fail(`error: No such remote '${name}'`);
      repo.remotes[name].url = url;
      return;
    }
    case 'show': {
      const r = repo.remotes[rest[0]];
      if (!r) fail(`error: No such remote '${rest[0]}'`);
      print(ctx, `* remote ${r.name}\n  Fetch URL: ${r.url}\n  Push  URL: ${r.url}`);
      return;
    }
    default:
      fail(`error: unknown subcommand: \`${sub}'`, 'Subcomandos: add, remove, rename, get-url, set-url, -v.');
  }
}

/* ---------------- Utilidades ---------------- */

function remoteRepo(ctx: Ctx, repo: Repo, remoteName: string) {
  const w = ctx.world;
  const remote = repo.remotes[remoteName];
  if (!remote)
    fail(
      `fatal: '${remoteName}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`,
      Object.keys(repo.remotes).length
        ? `No hay ningún remoto llamado «${remoteName}». Tus remotos son: ${Object.keys(repo.remotes).join(', ')}.`
        : 'Este repositorio no tiene remotos. Primero conecta uno con git remote add origin <url>.',
    );
  const full = parseGhUrl(remote.url);
  const gh = full ? w.github.repos[full] : undefined;
  if (!full || !gh)
    fail(
      `remote: Repository not found.\nfatal: repository '${remote.url}' not found`,
      'GitHub no encuentra ese repositorio. Comprueba la URL con git remote -v (¿has creado el repositorio en GitHub?).',
    );
  return { remote, full, gh };
}

function defaultRemote(repo: Repo): string {
  const b = currentBranch(repo);
  const up = b ? repo.upstream[b] : undefined;
  if (up) return up.split('/')[0];
  if (repo.remotes.origin) return 'origin';
  const names = Object.keys(repo.remotes);
  if (names.length === 1) return names[0];
  fail(
    'fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>',
    'Este repositorio no está conectado a ningún remoto. Usa git remote add origin <url>.',
  );
}

function fetchInto(ctx: Ctx, repo: Repo, remoteName: string, prune: boolean, quiet = false) {
  const w = ctx.world;
  const { remote, gh } = remoteRepo(ctx, repo, remoteName);
  const lines: string[] = [];
  for (const [b, id] of Object.entries(gh.branches)) {
    const key = `${remoteName}/${b}`;
    const old = repo.remoteBranches[key];
    if (old === id) continue;
    if (!old) lines.push(` * [new branch]      ${b.padEnd(10)} -> ${key}`);
    else if (isAncestor(w, old, id)) lines.push(`   ${short(old)}..${short(id)}  ${b.padEnd(10)} -> ${key}`);
    else lines.push(` + ${short(old)}...${short(id)} ${b.padEnd(10)} -> ${key}  (forced update)`);
    repo.remoteBranches[key] = id;
  }
  for (const [t, id] of Object.entries(gh.tags)) {
    if (!repo.tags[t]) {
      repo.tags[t] = { name: t, target: id, annotated: false };
      lines.push(` * [new tag]         ${t.padEnd(10)} -> ${t}`);
    }
  }
  if (prune) {
    for (const key of Object.keys(repo.remoteBranches)) {
      if (key.startsWith(remoteName + '/') && !gh.branches[key.slice(remoteName.length + 1)]) {
        lines.push(` - [deleted]         (none)     -> ${key}`);
        delete repo.remoteBranches[key];
      }
    }
  }
  if (lines.length && !quiet) {
    print(ctx, `From ${remote.url.replace(/\.git$/, '')}`);
    for (const l of lines) print(ctx, l);
  }
  return lines.length;
}

/* ---------------- fetch / pull ---------------- */

export function gitFetch(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--all', '-p|--prune', '-q|--quiet', '--tags'] }, 'fetch');
  const repo = requireRepo(ctx.world);
  const remotes = p.flags.has('--all') ? Object.keys(repo.remotes) : [p.rest[0] ?? defaultRemote(repo)];
  let changed = 0;
  for (const r of remotes) changed += fetchInto(ctx, repo, r, p.flags.has('-p'), p.flags.has('-q'));
  if (!changed && !p.flags.has('-q')) hint(ctx, 'No hay novedades en el remoto: ya tenías todo.');
}

export function gitPull(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['--rebase|-r', '--no-rebase', '--ff-only', '-q|--quiet', '--no-edit'] }, 'pull');
  const w = ctx.world;
  const repo = requireRepo(w);
  if (repo.op) fail('error: You have not concluded your merge (MERGE_HEAD exists).\nhint: Please, commit your changes before merging.\nfatal: Exiting because of unfinished merge.');
  const b = currentBranch(repo);
  let remoteName = p.rest[0];
  let branch = p.rest[1];
  if (!remoteName) {
    const up = b ? repo.upstream[b] : undefined;
    if (!up) {
      if (!Object.keys(repo.remotes).length) defaultRemote(repo);
      fail(
        `There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\n\n    git pull <remote> <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=origin/<branch> ${b ?? '<branch>'}`,
        `Tu rama no sabe de qué rama remota traer cambios. Prueba git pull origin ${b ?? 'main'}, o haz git push -u la primera vez.`,
      );
    }
    remoteName = up.split('/')[0];
    branch = up.slice(remoteName.length + 1);
  }
  if (!branch) branch = b ? repo.upstream[b]?.slice(remoteName.length + 1) ?? b : 'main';
  fetchInto(ctx, repo, remoteName, false);
  const key = `${remoteName}/${branch}`;
  if (!repo.remoteBranches[key]) fail(`fatal: couldn't find remote ref ${branch}`, `La rama ${branch} no existe en ${remoteName}.`);
  const rebase = p.flags.has('--rebase') || (getConfig(w, repo, 'pull.rebase') === 'true' && !p.flags.has('--no-rebase'));
  if (rebase) {
    const head = headId(repo);
    if (head && isAncestor(w, repo.remoteBranches[key], head)) {
      print(ctx, 'Already up to date.');
      return;
    }
    return gitRebase(ctx, [key]);
  }
  if (mergeInto(ctx, repo, key, { ffOnly: p.flags.has('--ff-only'), reflogPrefix: `pull ${remoteName} ${branch}` }) === 'conflict')
    throw new SoftFail();
}

/* ---------------- push ---------------- */

export function gitPush(ctx: Ctx, args: string[]) {
  const p = parseArgs(
    args,
    { bool: ['-u|--set-upstream', '-f|--force', '--force-with-lease', '--tags', '-d|--delete', '--all', '-q|--quiet'] },
    'push',
  );
  const w = ctx.world;
  const repo = requireRepo(w);
  const remoteName = p.rest[0] ?? defaultRemote(repo);
  let refspecs = p.rest.slice(1);
  const cur = currentBranch(repo);
  if (!refspecs.length && !p.flags.has('--tags') && !p.flags.has('--all')) {
    if (!cur) fail('fatal: You are not currently on a branch.', 'Estás en HEAD separado. Cámbiate a una rama antes de hacer push.');
    const up = repo.upstream[cur];
    if (!up && !p.flags.has('-u') && !p.rest[0])
      fail(
        `fatal: The current branch ${cur} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream origin ${cur}\n`,
        `La primera vez tienes que decir a qué remoto y rama subir: git push -u origin ${cur}`,
      );
    refspecs = [up && up.startsWith(remoteName + '/') ? `${cur}:${up.slice(remoteName.length + 1)}` : cur];
  }
  if (p.flags.has('--all')) refspecs = Object.keys(repo.branches);
  const { remote, full, gh } = remoteRepo(ctx, repo, remoteName);
  if (!canPush(w, gh))
    fail(
      `remote: Permission to ${full}.git denied to ${w.github.user}.\nfatal: unable to access '${remote.url}': The requested URL returned error: 403`,
      'No tienes permiso para escribir en ese repositorio. Haz un fork y sube los cambios a tu copia.',
    );
  const out: string[] = [];
  const errors: string[] = [];
  let pushedNew = '';
  const force = p.flags.has('-f') || p.flags.has('--force-with-lease');
  for (const spec of refspecs) {
    const forced = spec.startsWith('+') || force;
    const [srcRaw, dstRaw] = spec.replace(/^\+/, '').split(':');
    const src = srcRaw;
    const dst = dstRaw ?? srcRaw;
    if (p.flags.has('-d') || (src === '' && dst)) {
      if (!gh.branches[dst]) {
        errors.push(`error: unable to delete '${dst}': remote ref does not exist`);
        continue;
      }
      delete gh.branches[dst];
      delete repo.remoteBranches[`${remoteName}/${dst}`];
      out.push(` - [deleted]         ${dst}`);
      continue;
    }
    if (repo.tags[src] && !repo.branches[src]) {
      if (gh.tags[dst]) {
        out.push(` = [up to date]      ${src} -> ${dst}`);
        continue;
      }
      gh.tags[dst] = repo.tags[src].target;
      out.push(` * [new tag]         ${src} -> ${dst}`);
      continue;
    }
    if (src !== 'HEAD' && !repo.branches[src]) {
      errors.push(`error: src refspec ${src} does not match any`);
      if (!headId(repo)) hint(ctx, 'Todavía no hay commits en esta rama: haz al menos un commit antes de subirla.');
      else hint(ctx, `No existe ninguna rama local llamada «${src}». Tus ramas: ${Object.keys(repo.branches).join(', ')}.`);
      continue;
    }
    validateBranchName(dst);
    const local = src === 'HEAD' ? headId(repo)! : repo.branches[src];
    const theirs = gh.branches[dst];
    if (theirs === local) {
      out.push(`   Everything up-to-date`);
      if (p.flags.has('-u') && src !== 'HEAD') repo.upstream[src] = `${remoteName}/${dst}`;
      repo.remoteBranches[`${remoteName}/${dst}`] = local;
      continue;
    }
    if (theirs && !isAncestor(w, theirs, local) && !forced) {
      const known = reachable(w, Object.values(repo.remoteBranches)).has(theirs) || reachable(w, [local]).has(theirs);
      out.push(` ! [rejected]        ${src} -> ${dst} (${known ? 'non-fast-forward' : 'fetch first'})`);
      errors.push(`error: failed to push some refs to '${remote.url}'`);
      errors.push(
        known
          ? "hint: Updates were rejected because the tip of your current branch is behind\nhint: its remote counterpart. If you want to integrate the remote changes,\nhint: use 'git pull' before pushing again."
          : "hint: Updates were rejected because the remote contains work that you do not\nhint: have locally. This is usually caused by another repository pushing to\nhint: the same ref. If you want to integrate the remote changes, use\nhint: 'git pull' before pushing again.",
      );
      continue;
    }
    gh.branches[dst] = local;
    repo.remoteBranches[`${remoteName}/${dst}`] = local;
    if (!theirs) {
      out.push(` * [new branch]      ${src} -> ${dst}`);
      if (dst !== gh.defaultBranch && Object.keys(gh.branches).length > 1) pushedNew = dst;
      if (Object.keys(gh.branches).length === 1) gh.defaultBranch = dst;
    } else if (isAncestor(w, theirs, local)) out.push(`   ${short(theirs)}..${short(local)}  ${src} -> ${dst}`);
    else out.push(` + ${short(theirs)}...${short(local)} ${src} -> ${dst} (forced update)`);
    if (p.flags.has('-u') && src !== 'HEAD') repo.upstream[src] = `${remoteName}/${dst}`;
    runWorkflows(w, full, dst, local, 'push');
  }
  if (p.flags.has('--tags')) {
    for (const [t, tag] of Object.entries(repo.tags)) {
      if (gh.tags[t]) continue;
      gh.tags[t] = tag.target;
      out.push(` * [new tag]         ${t} -> ${t}`);
    }
  }
  const real = out.filter((l) => !l.includes('up-to-date') && !l.includes('rejected'));
  if (real.length) {
    const n = 3 + real.length * 2;
    print(ctx, `Enumerating objects: ${n}, done.\nCounting objects: 100% (${n}/${n}), done.\nWriting objects: 100% (${n}/${n}), done.\nTotal ${n} (delta 0), reused 0 (delta 0)`, 'meta');
  }
  if (pushedNew) {
    print(ctx, `remote:\nremote: Create a pull request for '${pushedNew}' on GitHub by visiting:\nremote:      https://github.com/${full}/pull/new/${pushedNew}\nremote:`, 'meta');
  }
  if (out.every((l) => l.includes('up-to-date')) && out.length) {
    print(ctx, 'Everything up-to-date');
  } else if (out.length) {
    print(ctx, `To ${remote.url}`);
    for (const l of out.filter((x) => !x.includes('up-to-date'))) print(ctx, l, l.includes('rejected') ? 'err' : 'out');
  }
  if (p.flags.has('-u'))
    for (const spec of refspecs) {
      const src = spec.replace(/^\+/, '').split(':')[0];
      if (repo.upstream[src] && !errors.length) print(ctx, `branch '${src}' set up to track '${repo.upstream[src]}'.`);
    }
  if (errors.length) {
    for (const e of errors) print(ctx, e, 'err');
    if (errors.some((e) => e.includes('failed to push')))
      hint(ctx, 'GitHub tiene commits que tú no tienes. Trae esos cambios con git pull, resuelve si hace falta y vuelve a hacer push.');
    throw new PushError();
  }
}

export class PushError extends Error {}

/* ---------------- clone ---------------- */

export function gitClone(ctx: Ctx, args: string[]) {
  const p = parseArgs(args, { bool: ['-q|--quiet'], value: ['-b|--branch', '-o|--origin'] }, 'clone');
  const w = ctx.world;
  const [url, dirArg] = p.rest;
  if (!url) fail('fatal: You must specify a repository to clone.', 'Uso: git clone https://github.com/usuario/repo.git');
  const full = parseGhUrl(url);
  const gh = full ? w.github.repos[full] : undefined;
  if (!full || !gh)
    fail(`Cloning into '${dirArg ?? url.split('/').pop()!.replace(/\.git$/, '')}'...\nremote: Repository not found.\nfatal: repository '${url}' not found`, 'Comprueba la URL: el repositorio no existe en GitHub (o no es público).');
  const dir = resolvePath(w.cwd, w.home, dirArg ?? gh.name);
  if (Object.keys(w.files).some((f) => f.startsWith(dir + '/')) || w.repos[dir])
    fail(`fatal: destination path '${dirArg ?? gh.name}' already exists and is not an empty directory.`, 'Ya existe una carpeta con ese nombre aquí. Clona en otro sitio o indica otro nombre: git clone <url> otra-carpeta');
  if (!w.dirs.includes(dir)) w.dirs.push(dir);
  const originName = p.values['-o']?.[0] ?? 'origin';
  const repo = newRepo(dir, gh.defaultBranch);
  repo.remotes[originName] = { name: originName, url };
  for (const [b, id] of Object.entries(gh.branches)) repo.remoteBranches[`${originName}/${b}`] = id;
  for (const [t, id] of Object.entries(gh.tags)) repo.tags[t] = { name: t, target: id, annotated: false };
  w.repos[dir] = repo;
  print(ctx, `Cloning into '${dirArg ?? gh.name}'...`);
  const branch = p.values['-b']?.[0] ?? gh.defaultBranch;
  const id = gh.branches[branch];
  if (!id) {
    if (Object.keys(gh.branches).length) fail(`fatal: Remote branch ${branch} not found in upstream origin`);
    print(ctx, 'warning: You appear to have cloned an empty repository.', 'err');
    return;
  }
  const count = reachable(w, Object.values(gh.branches)).size;
  print(ctx, `remote: Enumerating objects: ${count * 3}, done.\nremote: Total ${count * 3} (delta 0), reused 0 (delta 0)\nReceiving objects: 100% (${count * 3}/${count * 3}), done.`, 'meta');
  repo.branches[branch] = id;
  repo.head = { kind: 'branch', name: branch };
  repo.upstream[branch] = `${originName}/${branch}`;
  const tree = treeOf(w, id);
  repo.index = { ...tree };
  for (const [k, v] of Object.entries(tree)) w.files[`${dir}/${k}`] = v;
  addReflog(repo, id, `clone: from ${url}`);
  hint(ctx, `Se ha creado la carpeta ${prettyPath(w.home, dir)}. Entra con: cd ${dirArg ?? gh.name}`);
  void plural;
}

export function remoteUrlFor(fullName: string) {
  return repoUrl(fullName);
}

export type { World };
