import { describe, expect, it } from 'vitest';
import {
  createWorld,
  ghCommitFiles,
  ghCreateIssue,
  ghCreatePR,
  ghCreateRepo,
  ghFork,
  ghMergePR,
  ghConfigurePages,
  pagesSite,
  prMergeable,
} from '..';
import { sim } from './helpers';

function withGitHubRepo() {
  const w = createWorld({ dir: 'web' });
  ghCreateRepo(w, { name: 'web' });
  const s = sim(w);
  s.ok('git init', 'echo hola > index.html', 'git add .', 'git commit -m "Primera versión"');
  return s;
}

describe('remotos', () => {
  it('push sin remoto', () => {
    const s = withGitHubRepo();
    expect(s.fails('git push')).toContain('No configured push destination');
  });

  it('remote add, push -u y estado de seguimiento', () => {
    const s = withGitHubRepo();
    s.ok('git remote add origin https://github.com/alumno/web.git');
    expect(s.ok('git remote -v')).toContain('origin\thttps://github.com/alumno/web.git (fetch)');
    expect(s.fails('git push')).toContain('has no upstream branch');
    const out = s.ok('git push -u origin main');
    expect(out).toContain('* [new branch]      main -> main');
    expect(out).toContain("branch 'main' set up to track 'origin/main'.");
    expect(s.world.github.repos['alumno/web'].branches.main).toBe(s.repo().branches.main);
    expect(s.ok('git status')).toContain("Your branch is up to date with 'origin/main'.");
    s.ok('echo adios >> index.html', 'git commit -am dos');
    expect(s.ok('git status')).toContain("ahead of 'origin/main' by 1 commit");
    expect(s.ok('git push')).toMatch(/[0-9a-f]{7}\.\.[0-9a-f]{7}  main -> main/);
  });

  it('repositorio remoto inexistente', () => {
    const s = withGitHubRepo();
    s.ok('git remote add origin https://github.com/alumno/nada.git');
    expect(s.fails('git push -u origin main')).toContain('Repository not found');
  });

  it('push rechazado, pull y push', () => {
    const s = withGitHubRepo();
    s.ok('git remote add origin https://github.com/alumno/web.git', 'git push -u origin main');
    ghCommitFiles(s.world, 'alumno/web', 'main', { 'README.md': '# Web\n' }, 'Añade README', 'ana');
    s.ok('echo local > local.txt', 'git add .', 'git commit -m local');
    const out = s.fails('git push');
    expect(out).toContain('[rejected]');
    expect(out).toContain('fetch first');
    const pull = s.ok('git pull');
    expect(pull).toContain("Merge made by the 'ort' strategy.");
    expect(s.ok('ls')).toBe('index.html  local.txt  README.md');
    s.ok('git push');
  });

  it('fetch no cambia la rama local', () => {
    const s = withGitHubRepo();
    s.ok('git remote add origin https://github.com/alumno/web.git', 'git push -u origin main');
    const before = s.repo().branches.main;
    ghCommitFiles(s.world, 'alumno/web', 'main', { 'a.txt': 'a\n' }, 'a', 'ana');
    expect(s.ok('git fetch')).toContain('main       -> origin/main');
    expect(s.repo().branches.main).toBe(before);
    expect(s.ok('git status')).toContain('behind');
    expect(s.ok('git merge')).toContain('Fast-forward');
  });

  it('pull --rebase', () => {
    const s = withGitHubRepo();
    s.ok('git remote add origin https://github.com/alumno/web.git', 'git push -u origin main');
    ghCommitFiles(s.world, 'alumno/web', 'main', { 'a.txt': 'a\n' }, 'a', 'ana');
    s.ok('echo b > b.txt', 'git add .', 'git commit -m b', 'git pull --rebase');
    const log = s.ok('git log --oneline');
    expect(log.split('\n')).toHaveLength(3);
    expect(s.world.objects[s.repo().branches.main].parents).toHaveLength(1);
  });

  it('clone', () => {
    const w = createWorld();
    ghCreateRepo(w, { owner: 'ana', name: 'recetas', readme: true, description: 'Recetas' });
    const s = sim(w);
    const out = s.ok('git clone https://github.com/ana/recetas.git');
    expect(out).toContain("Cloning into 'recetas'...");
    s.ok('cd recetas');
    expect(s.ok('ls')).toBe('README.md');
    expect(s.ok('git branch -vv')).toContain('[origin/main]');
    expect(s.fails('git clone https://github.com/ana/recetas.git /home/alumno/recetas')).toContain('already exists');
  });

  it('sin permiso de escritura y flujo de fork', () => {
    const w = createWorld();
    ghCreateRepo(w, { owner: 'ana', name: 'recetas', readme: true });
    const s = sim(w);
    s.ok('git clone https://github.com/ana/recetas.git', 'cd recetas', 'git switch -c tortilla', 'echo huevos > tortilla.md', 'git add .', 'git commit -m "Añade tortilla"');
    expect(s.fails('git push -u origin tortilla')).toContain('Permission to ana/recetas.git denied');
    ghFork(s.world, 'ana/recetas');
    s.ok('git remote rename origin upstream', 'git remote add origin https://github.com/alumno/recetas.git');
    const out = s.ok('git push -u origin tortilla');
    expect(out).toContain('Create a pull request');
    const pr = ghCreatePR(s.world, 'ana/recetas', { title: 'Receta de tortilla', base: 'main', head: 'tortilla', headRepo: 'alumno/recetas' });
    expect(pr.number).toBe(1);
    expect(prMergeable(s.world, 'ana/recetas', pr).ok).toBe(true);
    ghMergePR(s.world, 'ana/recetas', 1, 'merge', 'ana');
    s.ok('git switch main', 'git pull upstream main');
    expect(s.ok('ls')).toBe('README.md  tortilla.md');
  });

  it('PR que cierra una issue y squash', () => {
    const w = createWorld({ dir: 'app' });
    ghCreateRepo(w, { name: 'app', readme: true });
    const s = sim(w);
    ghCreateIssue(s.world, 'alumno/app', { title: 'Falta el logo' });
    s.ok('cd ..', 'git clone https://github.com/alumno/app.git app2', 'cd app2', 'git switch -c logo', 'echo svg > logo.svg', 'git add .', 'git commit -m "Añade logo"', 'echo svg2 > logo.svg', 'git commit -am "Ajusta logo"', 'git push -u origin logo');
    ghCreatePR(s.world, 'alumno/app', { title: 'Añade el logo', body: 'Closes #1', base: 'main', head: 'logo' });
    ghMergePR(s.world, 'alumno/app', 2, 'squash');
    const gh = s.world.github.repos['alumno/app'];
    expect(gh.issues[0].state).toBe('closed');
    expect(s.world.objects[gh.branches.main].message).toBe('Añade el logo (#2)');
    s.ok('git switch main', 'git pull');
    expect(s.ok('cat logo.svg')).toBe('svg2');
  });

  it('GitHub Pages y Actions', () => {
    const w = createWorld({ dir: 'sitio' });
    ghCreateRepo(w, { name: 'sitio' });
    const s = sim(w);
    s.ok('git init', 'echo "<h1>Hola</h1>" > index.html', 'mkdir .github', 'mkdir .github/workflows');
    s.ok('echo -e "name: CI\\non: push\\njobs:\\n  test:\\n    runs-on: ubuntu-latest\\n    steps:\\n      - uses: actions/checkout@v4\\n      - run: npm test" > .github/workflows/ci.yml');
    s.ok('git add .', 'git commit -m web', 'git remote add origin https://github.com/alumno/sitio.git', 'git push -u origin main');
    const gh = s.world.github.repos['alumno/sitio'];
    expect(gh.runs).toHaveLength(1);
    expect(gh.runs[0].status).toBe('success');
    s.ok('echo "BUG" >> index.html', 'git commit -am roto', 'git push');
    expect(s.world.github.repos['alumno/sitio'].runs[0].status).toBe('failure');
    ghConfigurePages(s.world, 'alumno/sitio', { branch: 'main', folder: '/', source: 'branch' });
    expect(pagesSite(s.world, 'alumno/sitio')?.files['index.html']).toContain('<h1>Hola</h1>');
  });
});
