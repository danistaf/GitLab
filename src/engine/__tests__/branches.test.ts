import { describe, expect, it } from 'vitest';
import { computeStatus, headId, isAncestor } from '..';
import { sim } from './helpers';

function repoWithMain() {
  const s = sim();
  s.ok('git init', 'echo -e "titulo\\ncuerpo\\npie" > web.html', 'git add .', 'git commit -m "Inicio"');
  return s;
}

describe('ramas', () => {
  it('crear, listar, cambiar y volver', () => {
    const s = repoWithMain();
    s.ok('git branch nueva');
    expect(s.ok('git branch')).toBe('* main\n  nueva');
    expect(s.ok('git switch nueva')).toContain("Switched to branch 'nueva'");
    expect(s.ok('git switch -')).toContain("Switched to branch 'main'");
    expect(s.ok('git switch -c otra')).toContain("Switched to a new branch 'otra'");
    expect(s.ok('git checkout -b tercera')).toContain("Switched to a new branch 'tercera'");
  });

  it('no se puede crear una rama sin commits', () => {
    const s = sim();
    s.ok('git init');
    expect(s.fails('git branch x')).toContain('not a valid object name');
  });

  it('switch a rama inexistente', () => {
    const s = repoWithMain();
    expect(s.fails('git switch nada')).toContain('invalid reference: nada');
  });

  it('nombres de rama no válidos', () => {
    const s = repoWithMain();
    expect(s.fails('git branch "mi rama"')).toContain('not a valid branch name');
  });

  it('switch conserva cambios que no chocan y bloquea los que sí', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo nuevo > otro.txt', 'git add .', 'git commit -m "Otro"', 'git switch main');
    expect(s.ok('ls')).toBe('web.html');
    s.ok('echo cambio >> web.html', 'git switch feature');
    expect(s.ok('cat web.html')).toContain('cambio');
    s.ok('git switch main', 'git restore web.html', 'git switch feature', 'echo conflicto > otro.txt');
    expect(s.fails('git switch main')).toContain('would be overwritten by checkout');
  });

  it('borrar ramas', () => {
    const s = repoWithMain();
    s.ok('git switch -c tmp', 'echo x > x.txt', 'git add .', 'git commit -m x', 'git switch main');
    expect(s.fails('git branch -d tmp')).toContain('not fully merged');
    expect(s.ok('git branch -D tmp')).toMatch(/Deleted branch tmp \(was [0-9a-f]{7}\)/);
    s.ok('git branch limpia');
    expect(s.ok('git branch -d limpia')).toContain('Deleted branch limpia');
    expect(s.fails('git branch -d main')).toContain('Cannot delete branch');
  });

  it('renombrar rama actual', () => {
    const s = repoWithMain();
    s.ok('git branch -m principal');
    expect(s.ok('git branch')).toBe('* principal');
  });

  it('HEAD separado', () => {
    const s = repoWithMain();
    s.ok('echo 2 >> web.html', 'git commit -am dos');
    const out = s.ok('git checkout HEAD~1');
    expect(out).toContain("You are in 'detached HEAD' state");
    expect(s.repo().head.kind).toBe('detached');
    expect(s.ok('git status')).toContain('HEAD detached at');
    s.ok('git switch main');
    expect(s.repo().head).toEqual({ kind: 'branch', name: 'main' });
  });
});

describe('merge', () => {
  it('fast-forward', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo extra > extra.txt', 'git add .', 'git commit -m extra', 'git switch main');
    const out = s.ok('git merge feature');
    expect(out).toContain('Fast-forward');
    expect(headId(s.repo())).toBe(s.repo().branches.feature);
  });

  it('merge de tres vías sin conflicto', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo a > a.txt', 'git add .', 'git commit -m a', 'git switch main', 'echo b > b.txt', 'git add .', 'git commit -m b');
    const out = s.ok('git merge feature');
    expect(out).toContain("Merge made by the 'ort' strategy.");
    const c = s.world.objects[headId(s.repo())!];
    expect(c.parents).toHaveLength(2);
    expect(c.message).toBe("Merge branch 'feature'");
    expect(Object.keys(c.tree).sort()).toEqual(['a.txt', 'b.txt', 'web.html']);
  });

  it('cambios en líneas distintas del mismo archivo se fusionan solos', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo -e "TITULO\\ncuerpo\\npie" > web.html', 'git commit -am t', 'git switch main', 'echo -e "titulo\\ncuerpo\\nPIE" > web.html', 'git commit -am p');
    s.ok('git merge feature');
    expect(s.ok('cat web.html')).toBe('TITULO\ncuerpo\nPIE');
  });

  it('conflicto, resolución y commit', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo -e "titulo\\nverde\\npie" > web.html', 'git commit -am verde', 'git switch main', 'echo -e "titulo\\nazul\\npie" > web.html', 'git commit -am azul');
    const out = s.fails('git merge feature');
    expect(out).toContain('CONFLICT (content): Merge conflict in web.html');
    expect(s.ok('cat web.html')).toBe('titulo\n<<<<<<< HEAD\nazul\n=======\nverde\n>>>>>>> feature\npie');
    expect(computeStatus(s.world, s.repo()).conflicts).toEqual(['web.html']);
    expect(s.ok('git status')).toContain('both modified:   web.html');
    expect(s.fails('git commit -m x')).toContain('unmerged files');
    s.ok('echo -e "titulo\\nazul y verde\\npie" > web.html', 'git add web.html');
    s.ok('git commit -m "Fusiona feature"');
    expect(s.repo().op).toBeNull();
    expect(s.world.objects[headId(s.repo())!].parents).toHaveLength(2);
  });

  it('merge --abort', () => {
    const s = repoWithMain();
    s.ok('git switch -c f', 'echo f > web.html', 'git commit -am f', 'git switch main', 'echo m > web.html', 'git commit -am m');
    s.fails('git merge f');
    s.ok('git merge --abort');
    expect(s.ok('cat web.html')).toBe('m');
    expect(s.repo().op).toBeNull();
  });

  it('ya está al día', () => {
    const s = repoWithMain();
    s.ok('git branch f');
    expect(s.ok('git merge f')).toBe('Already up to date.');
  });

  it('no-ff crea commit de fusión', () => {
    const s = repoWithMain();
    s.ok('git switch -c f', 'echo z > z', 'git add .', 'git commit -m z', 'git switch main', 'git merge --no-ff f');
    expect(s.world.objects[headId(s.repo())!].parents).toHaveLength(2);
  });
});

describe('rebase, cherry-pick, stash y tags', () => {
  it('rebase lineal', () => {
    const s = repoWithMain();
    s.ok('git switch -c feature', 'echo a > a.txt', 'git add .', 'git commit -m a', 'echo a2 >> a.txt', 'git commit -am a2', 'git switch main', 'echo b > b.txt', 'git add .', 'git commit -m b', 'git switch feature');
    const out = s.ok('git rebase main');
    expect(out).toContain('Successfully rebased and updated refs/heads/feature.');
    const r = s.repo();
    expect(isAncestor(s.world, r.branches.main, r.branches.feature)).toBe(true);
    const c = s.world.objects[r.branches.feature];
    expect(c.parents).toHaveLength(1);
    expect(s.ok('git log --oneline').split('\n')).toHaveLength(4);
    expect(r.head).toEqual({ kind: 'branch', name: 'feature' });
  });

  it('rebase con conflicto, continue y abort', () => {
    const s = repoWithMain();
    s.ok('git switch -c f', 'echo f > web.html', 'git commit -am f', 'git switch main', 'echo m > web.html', 'git commit -am m', 'git switch f');
    const orig = headId(s.repo());
    expect(s.fails('git rebase main')).toContain('could not apply');
    expect(s.repo().op?.kind).toBe('rebase');
    s.ok('git rebase --abort');
    expect(headId(s.repo())).toBe(orig);
    expect(s.repo().head).toEqual({ kind: 'branch', name: 'f' });
    s.fails('git rebase main');
    expect(s.fails('git rebase --continue')).toContain('needs merge');
    s.ok('echo mf > web.html', 'git add web.html', 'git rebase --continue');
    expect(s.repo().op).toBeNull();
    expect(s.ok('cat web.html')).toBe('mf');
  });

  it('rebase cuando la rama ya está al día', () => {
    const s = repoWithMain();
    s.ok('git switch -c f', 'echo z > z', 'git add .', 'git commit -m z');
    expect(s.ok('git rebase main')).toContain('is up to date');
  });

  it('cherry-pick', () => {
    const s = repoWithMain();
    s.ok('git switch -c f', 'echo arreglo > fix.txt', 'git add .', 'git commit -m "Arreglo urgente"', 'echo otro > otro.txt', 'git add .', 'git commit -m otro', 'git switch main');
    const fix = s.world.objects[s.repo().branches.f].parents[0];
    const out = s.ok(`git cherry-pick ${fix.slice(0, 7)}`);
    expect(out).toContain('Arreglo urgente');
    expect(s.ok('ls')).toBe('fix.txt  web.html');
    expect(headId(s.repo())).not.toBe(fix);
  });

  it('stash guarda, lista y recupera', () => {
    const s = repoWithMain();
    s.ok('echo wip >> web.html', 'echo nuevo > nuevo.txt');
    expect(s.ok('git stash')).toContain('Saved working directory and index state WIP on main');
    expect(computeStatus(s.world, s.repo()).unstaged).toEqual([]);
    expect(s.ok('git stash list')).toMatch(/^stash@\{0\}: WIP on main/);
    expect(s.ok('ls')).toBe('nuevo.txt  web.html');
    s.ok('git stash pop');
    expect(s.ok('cat web.html')).toContain('wip');
    expect(s.repo().stash).toHaveLength(0);
    expect(computeStatus(s.world, s.repo()).unstaged).toEqual([{ path: 'web.html', kind: 'modified' }]);
  });

  it('stash -u incluye sin seguimiento', () => {
    const s = repoWithMain();
    s.ok('echo nuevo > nuevo.txt');
    expect(s.ok('git stash')).toContain('No local changes to save');
    s.ok('git stash -u -m "con nuevo"');
    expect(s.ok('ls')).toBe('web.html');
    expect(s.ok('git stash list')).toContain('On main: con nuevo');
    s.ok('git stash pop');
    expect(s.ok('ls')).toBe('nuevo.txt  web.html');
    expect(computeStatus(s.world, s.repo()).untracked).toEqual(['nuevo.txt']);
  });

  it('tags ligeros y anotados', () => {
    const s = repoWithMain();
    s.ok('git tag v0.1', 'echo 2 >> web.html', 'git commit -am dos', 'git tag -a v1.0 -m "Primera versión"');
    expect(s.ok('git tag')).toBe('v0.1\nv1.0');
    expect(s.ok('git log --oneline -n 1')).toContain('tag: v1.0');
    expect(s.ok('git show v1.0')).toContain('Primera versión');
    expect(s.fails('git tag v1.0')).toContain('already exists');
    s.ok('git tag -d v0.1');
    expect(s.ok('git tag')).toBe('v1.0');
  });

  it('rebase interactivo: unir y descartar', async () => {
    const { runInteractiveRebase } = await import('..');
    const s = repoWithMain();
    s.ok('echo 1 > 1', 'git add .', 'git commit -m uno', 'echo 2 > 2', 'git add .', 'git commit -m dos', 'echo 3 > 3', 'git add .', 'git commit -m tres');
    const r = s.repo();
    const ids = [r.branches.main];
    ids.unshift(s.world.objects[ids[0]].parents[0]);
    ids.unshift(s.world.objects[ids[0]].parents[0]);
    const res = runInteractiveRebase(s.world, 'HEAD~3', [
      { action: 'pick', id: ids[0], message: 'uno (renombrado)' },
      { action: 'squash', id: ids[1] },
      { action: 'drop', id: ids[2] },
    ]);
    expect(res.ok).toBe(true);
    const repo = res.world.repos[res.world.cwd];
    const head = res.world.objects[repo.branches.main];
    expect(head.message).toBe('uno (renombrado)\n\ndos');
    expect(Object.keys(head.tree).sort()).toEqual(['1', '2', 'web.html']);
  });
});
