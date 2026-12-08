import type { Ctx } from './ctx';
import { hint, parseArgs, print } from './ctx';
import { gitBranch, gitCheckout, gitCherryPick, gitMerge, gitRebase, gitReflog, gitStash, gitSwitch, gitTag, interactiveRebase } from './gitBranch';
import {
  gitAdd,
  gitCommit,
  gitConfig,
  gitDiff,
  gitInit,
  gitLog,
  gitMv,
  gitReset,
  gitRestore,
  gitRevert,
  gitRm,
  gitShow,
  gitStatus,
  SoftFail,
} from './gitCore';
import { gitClone, gitFetch, gitPull, gitPush, gitRemote, PushError } from './gitRemote';
import { GIT_HELP } from './help';
import { currentBranch, findRepo, headId } from './repo';
import type { ExecResult, RebaseStep, World } from './types';
import { basename, clone, dirname, fail, GitError, globToRegExp, hasGlob, levenshtein, prettyPath, resolvePath, short } from './util';

/* ---------------- Tokenizador ---------------- */

interface Token {
  type: 'word' | 'op';
  value: string;
  quoted: boolean;
}

export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (line.startsWith('&&', i) || line.startsWith('>>', i) || line.startsWith('||', i)) {
      tokens.push({ type: 'op', value: line.slice(i, i + 2), quoted: false });
      i += 2;
      continue;
    }
    if (c === ';' || c === '>' || c === '|') {
      tokens.push({ type: 'op', value: c, quoted: false });
      i++;
      continue;
    }
    let word = '';
    let quoted = false;
    while (i < line.length && !' \t;>|'.includes(line[i]) && !line.startsWith('&&', i)) {
      const ch = line[i];
      if (ch === '"' || ch === "'") {
        quoted = true;
        let j = i + 1;
        let inner = '';
        while (j < line.length && line[j] !== ch) {
          if (ch === '"' && line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) {
            inner += line[j + 1];
            j += 2;
          } else inner += line[j++];
        }
        if (j >= line.length) fail(`bash: unexpected EOF while looking for matching \`${ch}'`, 'Te falta cerrar las comillas.');
        word += inner;
        i = j + 1;
      } else if (ch === '\\' && i + 1 < line.length) {
        word += line[i + 1];
        i += 2;
      } else {
        word += ch;
        i++;
      }
    }
    tokens.push({ type: 'word', value: word, quoted });
  }
  return tokens;
}

/* ---------------- Sistema de archivos ---------------- */

export function dirExists(w: World, path: string): boolean {
  if (path === '/' || path === w.home || w.dirs.includes(path) || w.repos[path]) return true;
  return Object.keys(w.files).some((f) => f.startsWith(path + '/'));
}

function ensureParent(w: World, path: string, cmd: string, spec: string) {
  const parent = dirname(path);
  if (!dirExists(w, parent)) fail(`${cmd}: cannot access '${spec}': No such file or directory`);
  if (basename(path) === '.git' || path.includes('/.git/')) fail(`${cmd}: '${spec}': la carpeta .git la gestiona Git; no la toques a mano.`);
}

export function writeFile(world: World, absPath: string, content: string): World {
  const w = clone(world);
  w.files[absPath] = content;
  return w;
}

function listDir(w: World, dir: string, all: boolean): { name: string; isDir: boolean }[] {
  const entries = new Map<string, boolean>();
  const prefix = dir === '/' ? '/' : dir + '/';
  for (const f of Object.keys(w.files)) {
    if (!f.startsWith(prefix)) continue;
    const rest = f.slice(prefix.length);
    const seg = rest.split('/')[0];
    entries.set(seg, rest.includes('/') || entries.get(seg) === true);
  }
  for (const d of [...w.dirs, ...Object.keys(w.repos)]) {
    if (!d.startsWith(prefix)) continue;
    const seg = d.slice(prefix.length).split('/')[0];
    if (seg) entries.set(seg, true);
  }
  if (all && w.repos[dir]) entries.set('.git', true);
  return [...entries.entries()]
    .filter(([n]) => all || !n.startsWith('.'))
    .map(([name, isDir]) => ({ name, isDir }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function expandGlobs(w: World, args: { value: string; quoted: boolean }[]): string[] {
  const out: string[] = [];
  for (const a of args) {
    if (a.quoted || !hasGlob(a.value)) {
      out.push(a.value);
      continue;
    }
    const abs = resolvePath(w.cwd, w.home, a.value);
    const dir = dirname(abs);
    const re = globToRegExp(basename(abs));
    const matches = listDir(w, dir, a.value.startsWith('.'))
      .filter((e) => re.test(e.name))
      .map((e) => (a.value.includes('/') ? a.value.slice(0, a.value.lastIndexOf('/') + 1) + e.name : e.name));
    out.push(...(matches.length ? matches : [a.value]));
  }
  return out;
}

/* ---------------- Comandos de la terminal ---------------- */

const SHELL_HELP = [
  'Comandos de la terminal simulada:',
  '  ls [-a]              lista archivos (-a muestra los ocultos, como .git)',
  '  cd <carpeta>         cambia de carpeta (cd .. sube un nivel, cd ~ vuelve a casa)',
  '  pwd                  muestra la carpeta actual',
  '  mkdir <carpeta>      crea una carpeta',
  '  touch <archivo>      crea un archivo vacío',
  '  echo "texto" > a.txt escribe en un archivo (>> añade al final)',
  '  cat <archivo>        muestra el contenido de un archivo',
  '  nano <archivo>       abre el editor (también: code, edit, vim)',
  '  rm [-r] <ruta>       borra archivos o carpetas',
  '  mv <origen> <dest>   mueve o renombra',
  '  cp <origen> <dest>   copia un archivo',
  '  clear                limpia la pantalla',
  '',
  'Git: escribe «git help» para ver los comandos de Git disponibles.',
  'Consejos: ↑/↓ recorren el historial y Tab autocompleta.',
];

function shellCommand(ctx: Ctx, name: string, args: string[], redirect: { op: string; target: string } | null) {
  const w = ctx.world;
  const res = (p: string) => resolvePath(w.cwd, w.home, p);
  switch (name) {
    case 'help':
      for (const l of SHELL_HELP) print(ctx, l);
      return;
    case 'clear':
      ctx.lines.length = 0;
      ctx.effects.push({ type: 'clear' });
      return;
    case 'pwd':
      print(ctx, w.cwd);
      return;
    case 'whoami':
      print(ctx, 'alumno');
      return;
    case 'date':
      print(ctx, new Date(w.clock * 1000).toUTCString());
      return;
    case 'cd': {
      const target = args[0] ? res(args[0]) : w.home;
      if (w.files[target] !== undefined) fail(`bash: cd: ${args[0]}: Not a directory`);
      if (!dirExists(w, target)) fail(`bash: cd: ${args[0]}: No such file or directory`, 'Esa carpeta no existe. Usa ls para ver qué hay aquí.');
      w.cwd = target;
      return;
    }
    case 'ls': {
      const p = parseArgs(args, { bool: ['-a', '-l', '-la|-al'] }, 'ls');
      const all = p.flags.has('-a') || p.flags.has('-la');
      const target = p.rest[0] ? res(p.rest[0]) : w.cwd;
      if (w.files[target] !== undefined) {
        print(ctx, p.rest[0]);
        return;
      }
      if (!dirExists(w, target)) fail(`ls: cannot access '${p.rest[0]}': No such file or directory`);
      const entries = listDir(w, target, all);
      if (p.flags.has('-l') || p.flags.has('-la'))
        for (const e of entries) print(ctx, `${e.isDir ? 'drwxr-xr-x' : '-rw-r--r--'}  alumno  ${e.name}${e.isDir ? '/' : ''}`, e.isDir ? 'info' : 'out');
      else if (entries.length) print(ctx, entries.map((e) => (e.isDir ? e.name + '/' : e.name)).join('  '));
      return;
    }
    case 'mkdir': {
      const p = parseArgs(args, { bool: ['-p'] }, 'mkdir');
      if (!p.rest.length) fail('mkdir: missing operand');
      for (const d of p.rest) {
        const abs = res(d);
        if (dirExists(w, abs) && !p.flags.has('-p')) fail(`mkdir: cannot create directory '${d}': File exists`);
        if (!p.flags.has('-p')) ensureParent(w, abs, 'mkdir', d);
        let cur = abs;
        while (cur !== '/' && !w.dirs.includes(cur)) {
          w.dirs.push(cur);
          if (!p.flags.has('-p')) break;
          cur = dirname(cur);
        }
      }
      return;
    }
    case 'touch':
      if (!args.length) fail('touch: missing file operand');
      for (const f of args) {
        const abs = res(f);
        ensureParent(w, abs, 'touch', f);
        if (dirExists(w, abs)) continue;
        if (w.files[abs] === undefined) w.files[abs] = '';
      }
      return;
    case 'cat':
      if (!args.length) fail('cat: missing file operand', 'Indica qué archivo mostrar: cat archivo.txt');
      for (const f of args) {
        const abs = res(f);
        if (dirExists(w, abs) && w.files[abs] === undefined) fail(`cat: ${f}: Is a directory`);
        if (w.files[abs] === undefined) fail(`cat: ${f}: No such file or directory`, 'Ese archivo no existe. Usa ls para ver los archivos.');
        const text = w.files[abs].replace(/\n$/, '');
        if (text) {
          for (const l of text.split('\n'))
            print(ctx, l, /^(<{7}|={7}$|>{7})/.test(l) ? 'err' : 'out');
        }
      }
      return;
    case 'echo': {
      const p = args[0] === '-e' || args[0] === '-n' ? args.slice(1) : args;
      let text = p.join(' ');
      if (args[0] === '-e') text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      if (!redirect) {
        print(ctx, text);
        return;
      }
      const abs = res(redirect.target);
      ensureParent(w, abs, 'bash', redirect.target);
      if (dirExists(w, abs) && w.files[abs] === undefined) fail(`bash: ${redirect.target}: Is a directory`);
      const content = text + (args[0] === '-n' ? '' : '\n');
      if (redirect.op === '>>') {
        const prev = w.files[abs] ?? '';
        w.files[abs] = prev && !prev.endsWith('\n') ? prev + '\n' + content : prev + content;
      } else w.files[abs] = content;
      return;
    }
    case 'rm': {
      const p = parseArgs(args, { bool: ['-r|-R', '-f', '-rf|-fr'] }, 'rm');
      const recursive = p.flags.has('-r') || p.flags.has('-rf');
      const force = p.flags.has('-f') || p.flags.has('-rf');
      if (!p.rest.length) fail('rm: missing operand');
      for (const f of p.rest) {
        const abs = res(f);
        if (basename(abs) === '.git' && w.repos[dirname(abs)]) {
          if (!recursive) fail(`rm: cannot remove '${f}': Is a directory`);
          delete w.repos[dirname(abs)];
          hint(ctx, 'Has borrado la carpeta .git: esta carpeta ya no es un repositorio y se ha perdido todo su historial.');
          continue;
        }
        if (w.files[abs] !== undefined) {
          delete w.files[abs];
          continue;
        }
        if (dirExists(w, abs)) {
          if (!recursive) fail(`rm: cannot remove '${f}': Is a directory`, 'Para borrar una carpeta usa rm -r carpeta');
          if (abs === w.home || w.cwd.startsWith(abs)) fail(`rm: refusing to remove '${f}'`, 'Por seguridad no se puede borrar la carpeta en la que estás.');
          for (const k of Object.keys(w.files)) if (k.startsWith(abs + '/')) delete w.files[k];
          w.dirs = w.dirs.filter((d) => d !== abs && !d.startsWith(abs + '/'));
          for (const r of Object.keys(w.repos)) if (r === abs || r.startsWith(abs + '/')) delete w.repos[r];
          continue;
        }
        if (!force) fail(`rm: cannot remove '${f}': No such file or directory`);
      }
      return;
    }
    case 'mv':
    case 'cp': {
      if (args.length !== 2) fail(`${name}: missing destination file operand`);
      const src = res(args[0]);
      let dst = res(args[1]);
      if (w.files[src] === undefined) {
        if (dirExists(w, src) && name === 'mv') {
          if (dirExists(w, dst)) dst = `${dst}/${basename(src)}`;
          for (const k of Object.keys(w.files))
            if (k.startsWith(src + '/')) {
              w.files[dst + k.slice(src.length)] = w.files[k];
              delete w.files[k];
            }
          w.dirs = w.dirs.map((d) => (d === src || d.startsWith(src + '/') ? dst + d.slice(src.length) : d));
          if (!w.dirs.includes(dst)) w.dirs.push(dst);
          return;
        }
        fail(`${name}: cannot stat '${args[0]}': No such file or directory`);
      }
      if (dirExists(w, dst) && w.files[dst] === undefined) dst = `${dst}/${basename(src)}`;
      ensureParent(w, dst, name, args[1]);
      w.files[dst] = w.files[src];
      if (name === 'mv') delete w.files[src];
      return;
    }
    case 'nano':
    case 'vim':
    case 'vi':
    case 'code':
    case 'edit': {
      if (!args[0]) fail(`${name}: indica el archivo que quieres editar, por ejemplo: ${name} index.html`);
      const abs = res(args[0]);
      ensureParent(w, abs, name, args[0]);
      if (dirExists(w, abs) && w.files[abs] === undefined) fail(`${name}: ${args[0]} is a directory`);
      ctx.effects.push({ type: 'edit', path: abs });
      print(ctx, `Abriendo ${prettyPath(w.home, abs)} en el editor…`, 'info');
      return;
    }
    case 'sudo':
    case 'brew':
    case 'winget':
    case 'apt':
    case 'choco': {
      const all = [name, ...args].join(' ');
      if (/\b(apt(-get)?|brew|choco) install( -y)? git\b|winget install.*\bGit\.Git\b/i.test(all)) {
        if (w.installed) {
          print(ctx, 'git is already the newest version (2.47.1).');
          return;
        }
        print(ctx, 'Descargando Git 2.47.1…\nInstalando…\n✔ Git se ha instalado correctamente.', 'ok');
        w.installed = true;
        hint(ctx, 'Comprueba la instalación con: git --version');
        return;
      }
      fail(`${name}: en este simulador solo se puede instalar git`, 'Prueba con el comando de instalación de tu sistema: winget install Git.Git, brew install git o sudo apt install git.');
      return;
    }
    default: {
      fail(`bash: ${name}: command not found`, name.startsWith('git') ? '¿Querías escribir «git ...» con un espacio?' : 'Escribe help para ver los comandos disponibles.');
    }
  }
}

/* ---------------- Git ---------------- */

type GitFn = (ctx: Ctx, args: string[]) => void;

export const GIT_COMMANDS: Record<string, GitFn> = {
  init: gitInit,
  config: gitConfig,
  status: gitStatus,
  add: gitAdd,
  rm: gitRm,
  mv: gitMv,
  commit: gitCommit,
  log: gitLog,
  diff: gitDiff,
  show: gitShow,
  restore: gitRestore,
  reset: gitReset,
  revert: gitRevert,
  branch: gitBranch,
  switch: gitSwitch,
  checkout: gitCheckout,
  merge: gitMerge,
  rebase: gitRebase,
  'cherry-pick': gitCherryPick,
  stash: gitStash,
  tag: gitTag,
  reflog: gitReflog,
  remote: gitRemote,
  push: gitPush,
  pull: gitPull,
  fetch: gitFetch,
  clone: gitClone,
};

function gitHelp(ctx: Ctx, topic?: string) {
  if (topic) {
    const h = GIT_HELP[topic];
    if (!h) fail(`No manual entry for git-${topic}`, 'Escribe git help para ver la lista de comandos.');
    print(ctx, `git ${topic} — ${h.summary}`, 'info');
    print(ctx, '');
    for (const l of h.usage) print(ctx, '  ' + l);
    return;
  }
  print(ctx, 'usage: git <command> [<args>]', 'info');
  print(ctx, '');
  const groups: [string, string[]][] = [
    ['Empezar', ['init', 'clone', 'config']],
    ['Trabajar con cambios', ['status', 'add', 'commit', 'diff', 'restore', 'rm', 'mv']],
    ['Historial', ['log', 'show', 'reflog']],
    ['Ramas', ['branch', 'switch', 'checkout', 'merge', 'rebase', 'cherry-pick', 'stash', 'tag']],
    ['Deshacer', ['reset', 'revert']],
    ['Colaborar', ['remote', 'fetch', 'pull', 'push']],
  ];
  for (const [title, cmds] of groups) {
    print(ctx, title, 'info');
    for (const c of cmds) print(ctx, `   ${c.padEnd(12)} ${GIT_HELP[c]?.summary ?? ''}`);
    print(ctx, '');
  }
  print(ctx, 'Escribe «git help <comando>» o «git <comando> -h» para ver ejemplos.');
}

function runGit(ctx: Ctx, args: string[]) {
  const w = ctx.world;
  if (!w.installed)
    fail('bash: git: command not found', 'Git no está instalado todavía. Instálalo con winget install Git.Git (Windows), brew install git (macOS) o sudo apt install git (Linux).');
  // Opciones globales -C <ruta>
  if (args[0] === '-C' && args[1]) {
    const prev = w.cwd;
    w.cwd = resolvePath(w.cwd, w.home, args[1]);
    try {
      return runGit(ctx, args.slice(2));
    } finally {
      w.cwd = prev;
    }
  }
  const [sub, ...rest] = args;
  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') return gitHelp(ctx, sub === 'help' ? rest[0] : undefined);
  if (sub === '--version' || sub === 'version') {
    print(ctx, 'git version 2.47.1');
    return;
  }
  const fn = GIT_COMMANDS[sub];
  if (!fn) {
    const best = Object.keys(GIT_COMMANDS)
      .map((c) => [c, levenshtein(sub, c)] as const)
      .sort((a, b) => a[1] - b[1])[0];
    fail(
      `git: '${sub}' is not a git command. See 'git --help'.${best && best[1] <= 2 ? `\n\nThe most similar command is\n\t${best[0]}` : ''}`,
      best && best[1] <= 2 ? `¿Querías decir «git ${best[0]}»?` : 'Escribe git help para ver los comandos disponibles.',
    );
  }
  if (rest.includes('-h') && sub !== 'branch' && sub !== 'log') return gitHelp(ctx, sub);
  if (rest.includes('--help')) return gitHelp(ctx, sub);
  fn(ctx, rest);
}

/* ---------------- Ejecución ---------------- */

function runSegment(ctx: Ctx, tokens: Token[]) {
  const words: Token[] = [];
  let redirect: { op: string; target: string } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'op' && (t.value === '>' || t.value === '>>')) {
      const target = tokens[i + 1];
      if (!target || target.type !== 'word') fail("bash: syntax error near unexpected token `newline'");
      redirect = { op: t.value, target: target.value };
      i++;
    } else if (t.type === 'op' && (t.value === '|' || t.value === '||')) {
      fail('bash: las tuberías (|) no están disponibles en esta terminal simulada.');
    } else words.push(t);
  }
  if (!words.length) return;
  const [cmd, ...rawArgs] = words;
  if (cmd.value === 'git') {
    if (redirect) fail('En esta terminal solo se puede redirigir la salida de echo.');
    return runGit(ctx, rawArgs.map((a) => a.value));
  }
  const args = expandGlobs(ctx.world, rawArgs);
  if (redirect && cmd.value !== 'echo') {
    if (cmd.value === 'cat' || !args.length) {
      // `> archivo` sin echo: crea un archivo vacío
      if (!args.length && cmd.value === '') {
        ctx.world.files[resolvePath(ctx.world.cwd, ctx.world.home, redirect.target)] = '';
        return;
      }
    }
    fail('En esta terminal solo se puede redirigir la salida de echo (echo "texto" > archivo).');
  }
  shellCommand(ctx, cmd.value, args, redirect);
}

function runLine(ctx: Ctx, line: string): boolean {
  const tokens = tokenize(line);
  const segments: { tokens: Token[]; sep: string }[] = [{ tokens: [], sep: ';' }];
  for (const t of tokens) {
    if (t.type === 'op' && (t.value === '&&' || t.value === ';')) segments.push({ tokens: [], sep: t.value });
    else segments[segments.length - 1].tokens.push(t);
  }
  let ok = true;
  for (const seg of segments) {
    if (seg.sep === '&&' && !ok) break;
    ok = runOne(ctx, () => runSegment(ctx, seg.tokens));
  }
  return ok;
}

function runOne(ctx: Ctx, fn: () => void): boolean {
  try {
    fn();
    return true;
  } catch (e) {
    if (e instanceof GitError) {
      print(ctx, e.message, 'err');
      if (e.hint) hint(ctx, e.hint);
    } else if (e instanceof SoftFail || e instanceof PushError) {
      // mensaje ya impreso
    } else {
      print(ctx, 'Error interno del simulador: ' + (e as Error).message, 'err');
      console.error(e);
    }
    return false;
  }
}

/** Ejecuta una línea sin modificar el mundo original. */
export function execute(world: World, line: string): ExecResult {
  const w = clone(world);
  const ctx: Ctx = { world: w, lines: [], effects: [] };
  let ok = true;
  try {
    ok = runLine(ctx, line);
  } catch (e) {
    ok = runOne(ctx, () => {
      throw e;
    });
  }
  return { world: w, lines: ctx.lines, effects: ctx.effects, ok };
}

/** Ejecuta comandos sobre el mundo dado (para preparar escenarios). Lanza si alguno falla. */
export function run(world: World, ...lines: string[]): World {
  for (const line of lines) {
    const ctx: Ctx = { world, lines: [], effects: [] };
    const ok = runLine(ctx, line);
    if (!ok) throw new Error(`El comando de preparación falló: ${line}\n${ctx.lines.map((l) => l.text).join('\n')}`);
  }
  return world;
}

export function runInteractiveRebase(world: World, base: string, steps: RebaseStep[]): ExecResult {
  const w = clone(world);
  const ctx: Ctx = { world: w, lines: [], effects: [] };
  const ok = runOne(ctx, () => interactiveRebase(ctx, base, steps));
  return { world: w, lines: ctx.lines, effects: ctx.effects, ok };
}

/* ---------------- Prompt y autocompletado ---------------- */

export function promptInfo(world: World) {
  const repo = findRepo(world, world.cwd);
  let branch: string | null = null;
  let state = '';
  if (repo) {
    branch = currentBranch(repo) ?? `(${short(headId(repo) ?? '')}...)`;
    if (repo.op) state = repo.op.kind === 'merge' ? 'MERGING' : repo.op.kind === 'rebase' ? 'REBASE' : repo.op.kind === 'revert' ? 'REVERTING' : 'CHERRY-PICKING';
  }
  return { path: prettyPath(world.home, world.cwd), branch, state };
}

export function completions(world: World, line: string): string[] {
  const tokens = line.split(/\s+/);
  const last = tokens[tokens.length - 1] ?? '';
  const repo = findRepo(world, world.cwd);
  let pool: string[] = [];
  if (tokens.length === 1) pool = ['git', 'ls', 'cd', 'cat', 'echo', 'touch', 'mkdir', 'rm', 'mv', 'nano', 'clear', 'help', 'pwd'];
  else if (tokens[0] === 'git' && tokens.length === 2) pool = Object.keys(GIT_COMMANDS);
  else {
    const dirPart = last.includes('/') ? last.slice(0, last.lastIndexOf('/') + 1) : '';
    const base = resolvePath(world.cwd, world.home, dirPart || '.');
    pool = listDir(world, base, last.startsWith('.') || last.includes('/.')).map((e) => dirPart + e.name + (e.isDir ? '/' : ''));
    if (repo && tokens[0] === 'git') {
      pool.push(...Object.keys(repo.branches), ...Object.keys(repo.remoteBranches), ...Object.keys(repo.tags), ...Object.keys(repo.remotes));
    }
  }
  return [...new Set(pool)].filter((c) => c.startsWith(last) && c !== last).sort();
}
