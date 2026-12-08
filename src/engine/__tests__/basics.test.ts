import { describe, expect, it } from 'vitest';
import { computeStatus, createWorld, headId } from '..';
import { sim } from './helpers';

describe('configuración e init', () => {
  it('pide identidad antes del primer commit', () => {
    const s = sim(createWorld({ configured: false, dir: 'p' }));
    s.ok('git init', 'echo hola > a.txt', 'git add a.txt');
    expect(s.fails('git commit -m "Primero"')).toContain('Author identity unknown');
    s.ok('git config --global user.name "Ana López"', 'git config --global user.email ana@x.com');
    expect(s.ok('git config user.name')).toBe('Ana López');
    expect(s.ok('git commit -m "Primero"')).toContain('(root-commit)');
    const c = s.world.objects[headId(s.repo())!];
    expect(c.author).toBe('Ana López');
  });

  it('config sin --global fuera de un repo falla', () => {
    const s = sim();
    expect(s.fails('git config user.name Ana')).toContain('not in a git directory');
  });

  it('git sin instalar', () => {
    const s = sim(createWorld({ installed: false }));
    expect(s.fails('git --version')).toContain('command not found');
    s.ok('winget install Git.Git');
    expect(s.ok('git --version')).toContain('git version');
  });

  it('init crea el repositorio y status lo describe', () => {
    const s = sim();
    expect(s.ok('git init')).toContain('Initialized empty Git repository in /home/alumno/proyecto/.git/');
    const st = s.ok('git status');
    expect(st).toContain('On branch main');
    expect(st).toContain('No commits yet');
    expect(s.ok('ls -a')).toContain('.git/');
  });

  it('fuera de un repositorio', () => {
    const s = sim();
    expect(s.fails('git status')).toContain('not a git repository');
  });
});

describe('ciclo add/commit', () => {
  it('estados de los archivos', () => {
    const s = sim();
    s.ok('git init', 'echo uno > a.txt', 'echo dos > b.txt');
    let st = computeStatus(s.world, s.repo());
    expect(st.untracked).toEqual(['a.txt', 'b.txt']);
    s.ok('git add a.txt');
    st = computeStatus(s.world, s.repo());
    expect(st.staged).toEqual([{ path: 'a.txt', kind: 'new' }]);
    const out = s.ok('git commit -m "Añade a"');
    expect(out).toMatch(/\[main \(root-commit\) [0-9a-f]{7}\] Añade a/);
    expect(out).toContain('1 file changed, 1 insertion(+)');
    s.ok('echo tres >> a.txt');
    st = computeStatus(s.world, s.repo());
    expect(st.unstaged).toEqual([{ path: 'a.txt', kind: 'modified' }]);
    expect(s.ok('git status')).toContain('Changes not staged for commit');
    s.ok('git commit -am "Cambia a"');
    st = computeStatus(s.world, s.repo());
    expect(st.unstaged).toEqual([]);
    expect(st.untracked).toEqual(['b.txt']);
  });

  it('commit sin cambios preparados', () => {
    const s = sim();
    s.ok('git init', 'echo x > a.txt');
    const out = s.fails('git commit -m "nada"');
    expect(out).toContain('nothing added to commit but untracked files present');
  });

  it('commit sin -m pide mensaje', () => {
    const s = sim();
    s.ok('git init', 'echo x > a.txt', 'git add .');
    expect(s.fails('git commit')).toContain('empty commit message');
  });

  it('mensaje sin comillas', () => {
    const s = sim();
    s.ok('git init', 'echo x > a.txt', 'git add .');
    const r = s.run('git commit -m Mi mensaje');
    expect(r.ok).toBe(false);
  });

  it('add de archivo inexistente', () => {
    const s = sim();
    s.ok('git init');
    expect(s.fails('git add nada.txt')).toContain("pathspec 'nada.txt' did not match any files");
  });

  it('add . incluye borrados y subcarpetas', () => {
    const s = sim();
    s.ok('git init', 'mkdir src', 'echo a > src/app.js', 'echo b > b.txt', 'git add .', 'git commit -m uno', 'rm b.txt', 'echo c > src/c.js', 'git add .');
    const st = computeStatus(s.world, s.repo());
    expect(st.staged).toEqual([
      { path: 'b.txt', kind: 'deleted' },
      { path: 'src/c.js', kind: 'new' },
    ]);
  });

  it('git add con glob', () => {
    const s = sim();
    s.ok('git init', 'echo a > a.txt', 'echo b > b.md', 'git add *.txt');
    expect(Object.keys(s.repo().index)).toEqual(['a.txt']);
  });

  it('log, oneline y graph', () => {
    const s = sim();
    s.ok('git init', 'echo 1 > a', 'git add a', 'git commit -m uno', 'echo 2 > a', 'git commit -am dos');
    const log = s.ok('git log --oneline');
    expect(log.split('\n')).toHaveLength(2);
    expect(log.split('\n')[0]).toMatch(/^[0-9a-f]{7} \(HEAD -> main\) dos$/);
    expect(s.ok('git log')).toContain('Author: Alumno <alumno@ejemplo.com>');
    expect(s.ok('git log --oneline --graph')).toMatch(/^\* /);
    expect(s.ok('git log -n 1 --oneline').split('\n')).toHaveLength(1);
  });

  it('log sin commits', () => {
    const s = sim();
    s.ok('git init');
    expect(s.fails('git log')).toContain('does not have any commits yet');
  });

  it('diff y diff --staged', () => {
    const s = sim();
    s.ok('git init', 'echo -e "uno\\ndos\\ntres" > a.txt', 'git add .', 'git commit -m base', 'echo cuatro >> a.txt');
    const d = s.ok('git diff');
    expect(d).toContain('+cuatro');
    expect(d).toContain('@@ -1,3 +1,4 @@');
    expect(s.ok('git diff --staged')).toBe('');
    s.ok('git add a.txt');
    expect(s.ok('git diff')).toBe('');
    expect(s.ok('git diff --staged')).toContain('+cuatro');
  });

  it('.gitignore', () => {
    const s = sim();
    s.ok('git init', 'echo "*.log" > .gitignore', 'echo "node_modules/" >> .gitignore', 'echo x > error.log', 'mkdir node_modules', 'echo y > node_modules/lib.js', 'echo z > app.js');
    const st = computeStatus(s.world, s.repo());
    expect(st.untracked).toEqual(['.gitignore', 'app.js']);
    expect(st.ignored).toEqual(['error.log', 'node_modules/lib.js']);
    s.ok('git add .');
    expect(Object.keys(s.repo().index).sort()).toEqual(['.gitignore', 'app.js']);
    expect(s.fails('git add error.log')).toContain('ignored by one of your .gitignore');
  });

  it('typo sugiere comando', () => {
    const s = sim();
    expect(s.fails('git comit -m x')).toContain('The most similar command is');
  });
});

describe('deshacer', () => {
  function base() {
    const s = sim();
    s.ok('git init', 'echo v1 > a.txt', 'git add .', 'git commit -m uno', 'echo v2 > a.txt', 'git commit -am dos', 'echo v3 > a.txt', 'git commit -am tres');
    return s;
  }

  it('restore descarta cambios y restore --staged saca del staging', () => {
    const s = base();
    s.ok('echo roto > a.txt', 'git add a.txt');
    s.ok('git restore --staged a.txt');
    expect(computeStatus(s.world, s.repo()).staged).toEqual([]);
    expect(s.ok('cat a.txt')).toBe('roto');
    s.ok('git restore a.txt');
    expect(s.ok('cat a.txt')).toBe('v3');
  });

  it('reset soft / mixed / hard', () => {
    let s = base();
    s.ok('git reset --soft HEAD~1');
    expect(computeStatus(s.world, s.repo()).staged).toEqual([{ path: 'a.txt', kind: 'modified' }]);
    s = base();
    s.ok('git reset HEAD~1');
    let st = computeStatus(s.world, s.repo());
    expect(st.staged).toEqual([]);
    expect(st.unstaged).toEqual([{ path: 'a.txt', kind: 'modified' }]);
    s = base();
    expect(s.ok('git reset --hard HEAD~2')).toMatch(/HEAD is now at [0-9a-f]{7} uno/);
    st = computeStatus(s.world, s.repo());
    expect(st.unstaged).toEqual([]);
    expect(s.ok('cat a.txt')).toBe('v1');
  });

  it('revert crea un commit inverso', () => {
    const s = base();
    const out = s.ok('git revert HEAD');
    expect(out).toContain('Revert "tres"');
    expect(s.ok('cat a.txt')).toBe('v2');
    expect(s.ok('git log --oneline').split('\n')).toHaveLength(4);
  });

  it('revert de un commit antiguo con conflicto', () => {
    const s = base();
    const out = s.fails('git revert HEAD~1');
    expect(out).toContain('could not revert');
    expect(s.repo().op?.kind).toBe('revert');
    s.ok('echo v1 > a.txt', 'git add a.txt', 'git revert --continue');
    expect(s.repo().op).toBeNull();
  });

  it('amend cambia el último commit', () => {
    const s = base();
    const before = headId(s.repo());
    s.ok('echo extra > b.txt', 'git add b.txt', 'git commit --amend -m "tres (corregido)"');
    expect(headId(s.repo())).not.toBe(before);
    expect(s.ok('git log --oneline').split('\n')).toHaveLength(3);
    expect(s.ok('git log -n 1 --oneline')).toContain('tres (corregido)');
    expect(Object.keys(s.world.objects[headId(s.repo())!].tree)).toContain('b.txt');
  });

  it('reflog recupera tras reset --hard', () => {
    const s = base();
    const lost = headId(s.repo())!;
    s.ok('git reset --hard HEAD~2');
    const reflog = s.ok('git reflog');
    expect(reflog).toContain('HEAD@{1}: commit: tres');
    s.ok('git reset --hard HEAD@{1}');
    expect(headId(s.repo())).toBe(lost);
    s.ok('git reset --hard HEAD~1', 'git reset --hard ORIG_HEAD');
    expect(headId(s.repo())).toBe(lost);
  });
});
