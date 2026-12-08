import { parse as parseYaml } from 'yaml';
import { mergeTrees } from './merge';
import { AUTHOR_FALLBACK, createCommit, isAncestor, mergeBase, reachable, sortCommits, treeOf } from './repo';
import type { Files, GhRepo, PullRequest, ReviewState, World, WorkflowRun } from './types';
import { fail } from './util';

const firstLineOf = (s: string) => s.split('\n')[0];

export const GH_HOST = 'https://github.com';

export function repoUrl(fullName: string) {
  return `${GH_HOST}/${fullName}.git`;
}

export function parseGhUrl(url: string): string | null {
  const m = url.match(/^(?:https?:\/\/github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function getGhRepo(world: World, fullName: string): GhRepo {
  const r = world.github.repos[fullName];
  if (!r) fail(`No existe el repositorio ${fullName} en GitHub.`);
  return r;
}

export function canPush(world: World, repo: GhRepo, user = world.github.user) {
  return repo.owner === user || repo.collaborators.includes(user);
}

function studentIdentity(world: World) {
  return {
    author: world.globalConfig['user.name'] ?? AUTHOR_FALLBACK.name,
    email: world.globalConfig['user.email'] ?? AUTHOR_FALLBACK.email,
  };
}

export const PEOPLE: Record<string, { name: string; email: string }> = {
  ana: { name: 'Ana García', email: 'ana@ejemplo.com' },
  leo: { name: 'Leo Martín', email: 'leo@ejemplo.com' },
  sofia: { name: 'Sofía Ruiz', email: 'sofia@ejemplo.com' },
};

function identityFor(world: World, login: string) {
  if (login === world.github.user) return studentIdentity(world);
  const p = PEOPLE[login] ?? { name: login, email: `${login}@ejemplo.com` };
  return { author: p.name, email: p.email };
}

/* ---------------- Repositorios ---------------- */

export interface CreateRepoOptions {
  owner?: string;
  name: string;
  description?: string;
  isPrivate?: boolean;
  readme?: boolean;
  gitignore?: string;
  license?: boolean;
  files?: Files;
  message?: string;
}

export function ghCreateRepo(world: World, opts: CreateRepoOptions): GhRepo {
  const owner = opts.owner ?? world.github.user;
  const name = opts.name.trim();
  if (!/^[\w.-]+$/.test(name)) fail('El nombre solo puede contener letras, números, guiones, puntos y guiones bajos.');
  const fullName = `${owner}/${name}`;
  if (world.github.repos[fullName]) fail(`Ya existe el repositorio ${fullName}.`);
  const repo: GhRepo = {
    owner,
    name,
    description: opts.description ?? '',
    isPrivate: !!opts.isPrivate,
    defaultBranch: 'main',
    branches: {},
    tags: {},
    pulls: [],
    issues: [],
    counter: 0,
    pages: null,
    runs: [],
    stars: 0,
    collaborators: [],
  };
  world.github.repos[fullName] = repo;
  const files: Files = { ...(opts.files ?? {}) };
  if (opts.readme) files['README.md'] = `# ${name}\n${opts.description ? '\n' + opts.description + '\n' : ''}`;
  if (opts.gitignore) files['.gitignore'] = opts.gitignore;
  if (opts.license) files['LICENSE'] = `MIT License\n\nCopyright (c) 2026 ${owner}\n`;
  if (Object.keys(files).length) {
    const who = identityFor(world, owner);
    const id = createCommit(world, null, { tree: files, parents: [], message: opts.message ?? 'Initial commit', ...who });
    repo.branches.main = id;
  }
  return repo;
}

export function ghFork(world: World, fullName: string, user = world.github.user): GhRepo {
  const src = getGhRepo(world, fullName);
  const target = `${user}/${src.name}`;
  if (world.github.repos[target]) fail(`Ya tienes un repositorio llamado ${target}.`);
  const fork: GhRepo = {
    ...structuredClone(src),
    owner: user,
    forkOf: fullName,
    pulls: [],
    issues: [],
    counter: 0,
    pages: null,
    runs: [],
    stars: 0,
    collaborators: [],
  };
  world.github.repos[target] = fork;
  return fork;
}

export function ghCommitFiles(
  world: World,
  fullName: string,
  branch: string,
  changes: Record<string, string | null>,
  message: string,
  login = world.github.user,
): string {
  const repo = getGhRepo(world, fullName);
  const parent = repo.branches[branch];
  const tree: Files = { ...treeOf(world, parent ?? null) };
  for (const [p, c] of Object.entries(changes)) {
    if (c === null) delete tree[p];
    else tree[p] = c;
  }
  const id = createCommit(world, null, { tree, parents: parent ? [parent] : [], message, ...identityFor(world, login) });
  repo.branches[branch] = id;
  runWorkflows(world, fullName, branch, id, 'push');
  return id;
}

export function ghCreateBranch(world: World, fullName: string, name: string, from: string) {
  const repo = getGhRepo(world, fullName);
  if (repo.branches[name]) fail(`La rama ${name} ya existe.`);
  const id = repo.branches[from];
  if (!id) fail(`La rama ${from} no existe.`);
  repo.branches[name] = id;
}

export function ghDeleteBranch(world: World, fullName: string, name: string) {
  const repo = getGhRepo(world, fullName);
  if (name === repo.defaultBranch) fail('No puedes borrar la rama principal.');
  delete repo.branches[name];
}

export function ghAddCollaborator(world: World, fullName: string, login: string) {
  const repo = getGhRepo(world, fullName);
  if (!repo.collaborators.includes(login)) repo.collaborators.push(login);
}

/* ---------------- Pull requests ---------------- */

function headIdOf(world: World, pr: PullRequest) {
  return getGhRepo(world, pr.headRepo).branches[pr.head];
}

export function prCommits(world: World, fullName: string, pr: PullRequest): string[] {
  const repo = getGhRepo(world, fullName);
  if (pr.state === 'merged' && pr.mergeCommit) {
    const mc = world.objects[pr.mergeCommit];
    const base = reachable(world, [mc.parents[0]]);
    return sortCommits(world, [...reachable(world, [mc.parents[1] ?? mc.id])].filter((x) => !base.has(x))).reverse();
  }
  const head = headIdOf(world, pr);
  const base = repo.branches[pr.base];
  if (!head) return [];
  const ex = reachable(world, [base]);
  return sortCommits(world, [...reachable(world, [head])].filter((x) => !ex.has(x))).reverse();
}

export function prDiffTrees(world: World, fullName: string, pr: PullRequest): { before: Files; after: Files } {
  const repo = getGhRepo(world, fullName);
  if (pr.state === 'merged' && pr.mergeCommit) {
    const mc = world.objects[pr.mergeCommit];
    return { before: treeOf(world, mc.parents[0]), after: mc.tree };
  }
  const head = headIdOf(world, pr);
  const base = repo.branches[pr.base];
  const mb = head && base ? mergeBase(world, head, base) : null;
  return { before: treeOf(world, mb), after: treeOf(world, head ?? null) };
}

export function prMergeable(world: World, fullName: string, pr: PullRequest): { ok: boolean; conflicts: string[] } {
  const repo = getGhRepo(world, fullName);
  const head = headIdOf(world, pr);
  const base = repo.branches[pr.base];
  if (!head || !base) return { ok: false, conflicts: [] };
  if (isAncestor(world, base, head)) return { ok: true, conflicts: [] };
  const mb = mergeBase(world, head, base);
  const res = mergeTrees(treeOf(world, mb), treeOf(world, base), treeOf(world, head), pr.base, pr.head);
  return { ok: !res.conflicts.length, conflicts: res.conflicts };
}

export function ghCreatePR(
  world: World,
  fullName: string,
  data: { title: string; body?: string; base: string; head: string; headRepo?: string; author?: string },
): PullRequest {
  const repo = getGhRepo(world, fullName);
  const headRepo = data.headRepo ?? fullName;
  const hr = getGhRepo(world, headRepo);
  if (!data.title.trim()) fail('El pull request necesita un título.');
  if (!hr.branches[data.head]) fail(`La rama ${data.head} no existe en ${headRepo}. ¿Has hecho git push?`);
  if (!repo.branches[data.base]) fail(`La rama base ${data.base} no existe.`);
  if (headRepo === fullName && data.head === data.base) fail('Elige ramas distintas para comparar.');
  if (isAncestor(world, hr.branches[data.head], repo.branches[data.base]))
    fail(`No hay nada que comparar: ${data.base} ya contiene todos los commits de ${data.head}.`);
  if (repo.pulls.some((p) => p.state === 'open' && p.head === data.head && p.headRepo === headRepo && p.base === data.base))
    fail('Ya hay un pull request abierto para esa rama.');
  const pr: PullRequest = {
    number: ++repo.counter,
    title: data.title.trim(),
    body: data.body ?? '',
    author: data.author ?? world.github.user,
    base: data.base,
    head: data.head,
    headRepo,
    state: 'open',
    reviews: [],
    comments: [],
    time: (world.clock += 30),
    reviewers: [],
  };
  repo.pulls.push(pr);
  runWorkflows(world, fullName, data.head, hr.branches[data.head], 'pull_request', headRepo);
  return pr;
}

export function findPR(world: World, fullName: string, number: number) {
  const pr = getGhRepo(world, fullName).pulls.find((p) => p.number === number);
  if (!pr) fail(`No existe el pull request #${number}.`);
  return pr;
}

export function ghReview(world: World, fullName: string, number: number, author: string, state: ReviewState, body: string) {
  const pr = findPR(world, fullName, number);
  if (author === pr.author && state !== 'COMMENTED') fail('No puedes aprobar ni pedir cambios en tu propio pull request.');
  pr.reviews.push({ author, state, body, time: (world.clock += 30) });
}

export function ghRequestReview(world: World, fullName: string, number: number, login: string) {
  const pr = findPR(world, fullName, number);
  if (!pr.reviewers.includes(login)) pr.reviewers.push(login);
}

export function ghCommentPR(world: World, fullName: string, number: number, author: string, body: string) {
  if (!body.trim()) fail('El comentario está vacío.');
  findPR(world, fullName, number).comments.push({ author, body, time: (world.clock += 30) });
}

export function closingRefs(text: string): number[] {
  const out: number[] = [];
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(Number(m[1]));
  return out;
}

export function ghMergePR(world: World, fullName: string, number: number, method: 'merge' | 'squash' | 'rebase' = 'merge', actor = world.github.user) {
  const repo = getGhRepo(world, fullName);
  const pr = findPR(world, fullName, number);
  if (pr.state !== 'open') fail('Este pull request ya no está abierto.');
  if (!canPush(world, repo, actor)) fail('Solo las personas con permiso de escritura pueden fusionar.');
  const m = prMergeable(world, fullName, pr);
  if (!m.ok) fail(`Hay conflictos con ${pr.base} en: ${m.conflicts.join(', ')}. Resuélvelos antes de fusionar.`);
  const head = headIdOf(world, pr);
  const base = repo.branches[pr.base];
  const mb = mergeBase(world, head, base);
  const tree = mergeTrees(treeOf(world, mb), treeOf(world, base), treeOf(world, head), pr.base, pr.head).tree;
  const who = identityFor(world, actor);
  let id: string;
  if (method === 'squash') {
    id = createCommit(world, null, { tree, parents: [base], message: `${pr.title} (#${pr.number})`, ...who });
  } else if (method === 'rebase') {
    let cur = base;
    for (const c of prCommits(world, fullName, pr)) {
      const co = world.objects[c];
      const t = mergeTrees(treeOf(world, co.parents[0] ?? null), treeOf(world, cur), co.tree, pr.base, pr.head).tree;
      cur = createCommit(world, null, { tree: t, parents: [cur], message: co.message, author: co.author, email: co.email });
    }
    id = cur;
  } else {
    id = createCommit(world, null, {
      tree,
      parents: [base, head],
      message: `Merge pull request #${pr.number} from ${pr.headRepo.split('/')[0]}/${pr.head}\n\n${pr.title}`,
      ...who,
    });
  }
  repo.branches[pr.base] = id;
  pr.state = 'merged';
  pr.mergeCommit = id;
  const msgs = [pr.title, pr.body, ...prCommits(world, fullName, pr).map((c) => world.objects[c].message)].join('\n');
  for (const n of closingRefs(msgs)) {
    const issue = repo.issues.find((i) => i.number === n);
    if (issue && issue.state === 'open') {
      issue.state = 'closed';
      issue.closedBy = `#${pr.number}`;
    }
  }
  runWorkflows(world, fullName, pr.base, id, 'push');
  return id;
}

/** Revisión automática de un compañero simulado: pide cambios si encuentra un TODO en los archivos del PR. */
export function simulateReview(w: World, fullName: string, number: number, login: string) {
  const pr = findPR(w, fullName, number);
  const { before, after } = prDiffTrees(w, fullName, pr);
  const todo = Object.keys(after).find((f) => after[f] !== before[f] && /\bTODO\b/.test(after[f]));
  if (todo) {
    ghReview(w, fullName, number, login, 'CHANGES_REQUESTED', `He visto un **TODO** pendiente en \`${todo}\`. ¿Puedes terminarlo (o quitarlo) antes de fusionar? Sube el arreglo con un commit nuevo en la misma rama.`);
    return;
  }
  ghReview(w, fullName, number, login, 'APPROVED', '¡Buen trabajo! Lo he revisado y está todo correcto 👍');
}

export function ghClosePR(world: World, fullName: string, number: number) {
  const pr = findPR(world, fullName, number);
  if (pr.state === 'open') pr.state = 'closed';
}

/* ---------------- Issues ---------------- */

export function ghCreateIssue(world: World, fullName: string, data: { title: string; body?: string; labels?: string[]; author?: string }) {
  const repo = getGhRepo(world, fullName);
  if (!data.title.trim()) fail('La issue necesita un título.');
  const issue = {
    number: ++repo.counter,
    title: data.title.trim(),
    body: data.body ?? '',
    author: data.author ?? world.github.user,
    state: 'open' as const,
    labels: data.labels ?? [],
    comments: [],
    time: (world.clock += 30),
  };
  repo.issues.push(issue);
  return issue;
}

export function findIssue(world: World, fullName: string, number: number) {
  const i = getGhRepo(world, fullName).issues.find((x) => x.number === number);
  if (!i) fail(`No existe la issue #${number}.`);
  return i;
}

export function ghCommentIssue(world: World, fullName: string, number: number, author: string, body: string) {
  if (!body.trim()) fail('El comentario está vacío.');
  findIssue(world, fullName, number).comments.push({ author, body, time: (world.clock += 30) });
}

export function ghSetIssueState(world: World, fullName: string, number: number, state: 'open' | 'closed') {
  const i = findIssue(world, fullName, number);
  i.state = state;
  if (state === 'open') delete i.closedBy;
}

export function ghToggleLabel(world: World, fullName: string, number: number, label: string) {
  const i = findIssue(world, fullName, number);
  i.labels = i.labels.includes(label) ? i.labels.filter((l) => l !== label) : [...i.labels, label];
}

/* ---------------- GitHub Pages ---------------- */

export function ghConfigurePages(world: World, fullName: string, cfg: { branch: string; folder: '/' | '/docs'; source: 'branch' | 'actions' } | null) {
  const repo = getGhRepo(world, fullName);
  if (cfg && cfg.source === 'branch' && !repo.branches[cfg.branch]) fail(`La rama ${cfg.branch} no existe en GitHub. Haz push primero.`);
  repo.pages = cfg ? { ...cfg } : null;
}

export function pagesUrl(fullName: string) {
  const [owner, name] = fullName.split('/');
  return name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${name}/`;
}

/** Devuelve los archivos publicados por GitHub Pages, o null si no hay sitio. */
export function pagesSite(world: World, fullName: string): { files: Files; commit: string } | null {
  const repo = world.github.repos[fullName];
  if (!repo?.pages) return null;
  if (repo.pages.source === 'actions') {
    if (!repo.pages.deployed) return null;
    const tree = treeOf(world, repo.pages.deployed);
    const prefix = Object.keys(tree).some((k) => k.startsWith('dist/')) ? 'dist/' : '';
    return { files: subtree(tree, prefix), commit: repo.pages.deployed };
  }
  const id = repo.branches[repo.pages.branch];
  if (!id) return null;
  const prefix = repo.pages.folder === '/docs' ? 'docs/' : '';
  return { files: subtree(treeOf(world, id), prefix), commit: id };
}

function subtree(tree: Files, prefix: string): Files {
  const out: Files = {};
  for (const [k, v] of Object.entries(tree)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

/* ---------------- GitHub Actions ---------------- */

interface WfStep {
  name?: string;
  uses?: string;
  run?: string;
}

function eventMatches(on: unknown, event: string, branch: string): boolean {
  if (!on) return false;
  if (typeof on === 'string') return on === event;
  if (Array.isArray(on)) return on.includes(event);
  if (typeof on === 'object') {
    const cfg = (on as Record<string, unknown>)[event];
    if (cfg === undefined) return false;
    if (cfg === null) return true;
    const branches = (cfg as { branches?: string[] }).branches;
    if (!branches) return true;
    return branches.some((b) => b === branch || (b.endsWith('*') && branch.startsWith(b.slice(0, -1))));
  }
  return false;
}

export interface WorkflowParse {
  ok: boolean;
  error?: string;
  name?: string;
  on?: unknown;
  jobs?: Record<string, { name?: string; 'runs-on'?: string; steps?: WfStep[]; needs?: string }>;
}

export function parseWorkflow(text: string): WorkflowParse {
  try {
    const doc = parseYaml(text) as Record<string, unknown> | null;
    if (!doc || typeof doc !== 'object') return { ok: false, error: 'El archivo está vacío.' };
    const on = doc.on ?? doc[true as unknown as string];
    if (!on) return { ok: false, error: 'Falta la clave «on»: ¿cuándo debe ejecutarse?' };
    const jobs = doc.jobs as WorkflowParse['jobs'];
    if (!jobs || typeof jobs !== 'object') return { ok: false, error: 'Falta la clave «jobs».' };
    for (const [id, j] of Object.entries(jobs)) {
      if (!j || typeof j !== 'object') return { ok: false, error: `El job «${id}» está mal definido.` };
      if (!j['runs-on']) return { ok: false, error: `Al job «${id}» le falta «runs-on».` };
      if (!Array.isArray(j.steps)) return { ok: false, error: `Al job «${id}» le faltan los «steps».` };
    }
    return { ok: true, name: doc.name as string | undefined, on, jobs };
  } catch (e) {
    return { ok: false, error: 'YAML no válido: ' + firstLineOf((e as Error).message) };
  }
}

function simulateRun(cmd: string, tree: Files): { ok: boolean; log: string[] } {
  const c = cmd.trim();
  if (/\bexit 1\b/.test(c)) return { ok: false, log: [`$ ${c}`, 'Error: Process completed with exit code 1.'] };
  if (/npm (ci|install|i)\b/.test(c)) return { ok: true, log: [`$ ${c}`, 'added 142 packages in 3s'] };
  if (/npm (test|run test)|vitest|jest/.test(c)) {
    const buggy = Object.entries(tree).filter(([, v]) => /\bBUG\b/.test(v)).map(([k]) => k);
    if (buggy.length)
      return { ok: false, log: [`$ ${c}`, ...buggy.map((b) => ` FAIL  ${b}`), `Tests: ${buggy.length} failed`, 'Error: Process completed with exit code 1.'] };
    return { ok: true, log: [`$ ${c}`, ' PASS  todas las pruebas', 'Tests: 12 passed'] };
  }
  if (/npm run build|vite build/.test(c)) return { ok: true, log: [`$ ${c}`, 'vite building for production...', '✓ built in 1.2s'] };
  if (/^echo /.test(c)) return { ok: true, log: [`$ ${c}`, c.slice(5).replace(/^["']|["']$/g, '')] };
  return { ok: true, log: [`$ ${c}`, '(simulado) comando ejecutado correctamente'] };
}

function simulateUses(uses: string, ctx: { world: World; fullName: string; commit: string }): { ok: boolean; log: string[] } {
  const name = uses.split('@')[0];
  if (name === 'actions/checkout') return { ok: true, log: ['Descargando el repositorio…', `HEAD is now at ${ctx.commit.slice(0, 7)}`] };
  if (name === 'actions/setup-node') return { ok: true, log: ['Instalando Node.js 22…', 'node -v → v22.0.0'] };
  if (name === 'actions/configure-pages') return { ok: true, log: ['GitHub Pages configurado'] };
  if (name === 'actions/upload-pages-artifact') return { ok: true, log: ['Subiendo el artefacto del sitio…'] };
  if (name === 'actions/deploy-pages') {
    const repo = ctx.world.github.repos[ctx.fullName];
    if (!repo.pages || repo.pages.source !== 'actions')
      return { ok: false, log: ['Error: GitHub Pages no está configurado para desplegarse con GitHub Actions (Settings → Pages → Source).'] };
    repo.pages.deployed = ctx.commit;
    return { ok: true, log: [`Sitio publicado en ${pagesUrl(ctx.fullName)}`] };
  }
  return { ok: true, log: [`(simulado) acción ${uses}`] };
}

export function runWorkflows(world: World, fullName: string, branch: string, commit: string, event: string, sourceRepo?: string) {
  const repo = world.github.repos[fullName];
  if (!repo) return;
  const tree = treeOf(world, commit);
  const files = Object.keys(tree).filter((k) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(k));
  void sourceRepo;
  for (const file of files) {
    const wf = parseWorkflow(tree[file]);
    const run: WorkflowRun = {
      id: repo.runs.length + 1,
      workflow: wf.name ?? file.split('/').pop()!,
      file,
      event,
      branch,
      commit,
      status: 'success',
      jobs: [],
      time: (world.clock += 5),
    };
    if (!wf.ok) {
      if (event !== 'push') continue;
      run.status = 'failure';
      run.jobs.push({ name: 'Error en el workflow', status: 'failure', steps: [{ name: 'Leer el archivo', status: 'failure', log: [wf.error!] }] });
      repo.runs.unshift(run);
      continue;
    }
    if (!eventMatches(wf.on, event, branch)) continue;
    for (const [id, job] of Object.entries(wf.jobs!)) {
      let failed = false;
      const steps = (job.steps ?? []).map((s, i) => {
        const name = s.name ?? (s.uses ? `Run ${s.uses}` : s.run ? `Run ${firstLineOf(s.run)}` : `Paso ${i + 1}`);
        if (failed) return { name, run: s.run, uses: s.uses, status: 'skipped' as const, log: [] };
        const r = s.uses ? simulateUses(s.uses, { world, fullName, commit }) : s.run ? simulateRun(s.run, tree) : { ok: true, log: [] };
        if (!r.ok) failed = true;
        return { name, run: s.run, uses: s.uses, status: r.ok ? ('success' as const) : ('failure' as const), log: r.log };
      });
      run.jobs.push({ name: job.name ?? id, status: failed ? 'failure' : 'success', steps });
      if (failed) run.status = 'failure';
    }
    repo.runs.unshift(run);
  }
}

export function latestRunFor(world: World, fullName: string, commit: string): WorkflowRun | undefined {
  return world.github.repos[fullName]?.runs.find((r) => r.commit === commit);
}
