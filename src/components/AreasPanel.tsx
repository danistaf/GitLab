import { computeStatus, headId, headTree, short, workdir, type Repo, type World } from '../engine';
import './AreasPanel.css';

interface Props {
  world: World;
  repo: Repo;
  onOpenFile?: (relPath: string) => void;
}

type Item = { path: string; badge: string; cls: string; label: string };

export function AreasPanel({ world, repo, onOpenFile }: Props) {
  const st = computeStatus(world, repo);
  const work = workdir(world, repo);
  const head = headTree(world, repo);
  const hid = headId(repo);

  const workItems: Item[] = [];
  const unstagedMap = new Map(st.unstaged.map((c) => [c.path, c.kind]));
  for (const p of [...new Set([...Object.keys(work), ...st.unstaged.map((c) => c.path)])].sort()) {
    if (st.conflicts.includes(p)) workItems.push({ path: p, badge: '!', cls: 'conflict', label: 'en conflicto' });
    else if (st.untracked.includes(p)) workItems.push({ path: p, badge: 'U', cls: 'untracked', label: 'sin seguimiento' });
    else if (st.ignored.includes(p)) workItems.push({ path: p, badge: 'I', cls: 'ignored', label: 'ignorado por .gitignore' });
    else if (unstagedMap.get(p) === 'modified') workItems.push({ path: p, badge: 'M', cls: 'modified', label: 'modificado, sin preparar' });
    else if (unstagedMap.get(p) === 'deleted') workItems.push({ path: p, badge: 'D', cls: 'deleted', label: 'borrado, sin preparar' });
    else workItems.push({ path: p, badge: '', cls: 'clean', label: 'sin cambios' });
  }
  const stagedItems: Item[] = st.staged.map((c) => ({
    path: c.path,
    badge: c.kind === 'new' ? 'A' : c.kind === 'modified' ? 'M' : 'D',
    cls: c.kind === 'new' ? 'added' : c.kind === 'modified' ? 'modified' : 'deleted',
    label: c.kind === 'new' ? 'nuevo, preparado' : c.kind === 'modified' ? 'modificado, preparado' : 'borrado, preparado',
  }));
  const indexClean = Object.keys(repo.index).filter((p) => !st.staged.some((c) => c.path === p) && !st.conflicts.includes(p)).length;
  const headFiles = Object.keys(head).sort();

  const list = (items: Item[], clickable: boolean) => (
    <ul className="area-list">
      {items.map((it) => (
        <li key={it.path + it.cls} className={`area-file f-${it.cls}`}>
          {clickable && onOpenFile && it.cls !== 'deleted' ? (
            <button type="button" className="file-btn" onClick={() => onOpenFile(it.path)} title={`Abrir ${it.path} en el editor`}>
              <FileName path={it.path} />
            </button>
          ) : (
            <span className="file-btn as-text">
              <FileName path={it.path} />
            </span>
          )}
          {it.badge && (
            <span className={`fbadge b-${it.cls}`} title={it.label}>
              {it.badge}
              <span className="sr-only">: {it.label}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="areas">
      <section className="area" aria-labelledby="area-work">
        <header>
          <h3 id="area-work">Directorio de trabajo</h3>
          <p>Tus archivos tal y como están ahora</p>
        </header>
        {workItems.length ? list(workItems, true) : <p className="area-empty">Carpeta vacía</p>}
      </section>
      <div className="area-arrow" aria-hidden="true">
        <span>git add</span>→
      </div>
      <section className="area" aria-labelledby="area-stage">
        <header>
          <h3 id="area-stage">Staging</h3>
          <p>Lo que entrará en el próximo commit</p>
        </header>
        {stagedItems.length ? list(stagedItems, false) : <p className="area-empty">Nada preparado</p>}
        {indexClean > 0 && <p className="area-note">+ {indexClean} sin cambios respecto al último commit</p>}
      </section>
      <div className="area-arrow" aria-hidden="true">
        <span>git commit</span>→
      </div>
      <section className="area" aria-labelledby="area-repo">
        <header>
          <h3 id="area-repo">Repositorio</h3>
          <p>{hid ? <>Último commit (HEAD): <code>{short(hid)}</code></> : 'Sin commits todavía'}</p>
        </header>
        {hid && <p className="area-commit">«{world.objects[hid].message.split('\n')[0]}»</p>}
        {headFiles.length ? (
          <ul className="area-list">
            {headFiles.map((p) => (
              <li key={p} className="area-file f-clean">
                <span className="file-btn as-text">
                  <FileName path={p} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="area-empty">—</p>
        )}
      </section>
      {repo.stash.length > 0 && (
        <section className="area area-stash" aria-labelledby="area-stash">
          <header>
            <h3 id="area-stash">Stash</h3>
            <p>Cambios apartados con git stash</p>
          </header>
          <ul className="area-list">
            {repo.stash.map((s, i) => (
              <li key={i} className="area-file f-clean">
                <span className="file-btn as-text">
                  <code>stash@{`{${i}}`}</code> {s.message}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function FileName({ path }: { path: string }) {
  const i = path.lastIndexOf('/');
  return (
    <>
      <span aria-hidden="true">📄 </span>
      {i >= 0 && <span className="fdir">{path.slice(0, i + 1)}</span>}
      {path.slice(i + 1)}
    </>
  );
}
