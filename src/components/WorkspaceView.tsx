import { lazy, Suspense, useMemo, useState } from 'react';
import { currentRepo, parseGhUrl, prettyPath, promptInfo, relativeTo } from '../engine';
import type { Panel } from '../lessons/types';
import { AreasPanel } from './AreasPanel';
import { CommitDetails } from './CommitDetails';
import { CommitGraph } from './CommitGraph';
import { FileEditor } from './FileEditor';
import { ghModel, localModel } from './graphModel';
import { RebaseModal } from './RebaseModal';
import { Terminal } from './Terminal';
import type { Workspace } from './useWorkspace';
import './WorkspaceView.css';

const GitHubPanel = lazy(() => import('./github/GitHubPanel'));

interface Props {
  ws: Workspace;
  panels?: Panel[];
  className?: string;
}

const LABELS: Record<Panel, string> = { graph: 'Grafo', areas: 'Áreas', github: 'GitHub', remote: 'Remoto' };

export function WorkspaceView({ ws, panels = ['graph', 'areas'], className }: Props) {
  const tabs = panels.filter((p) => p !== 'remote');
  const [tab, setTab] = useState<Panel | 'terminal'>(tabs[0] ?? 'graph');
  const [selected, setSelected] = useState<string | null>(null);
  const world = ws.world;
  const repo = currentRepo(world);
  const local = useMemo(() => (repo ? localModel(world, repo) : null), [world, repo]);
  const remoteFull = repo ? Object.values(repo.remotes).map((r) => parseGhUrl(r.url)).find((f) => f && world.github.repos[f]) : null;
  const remote = useMemo(
    () => (remoteFull && world.github.repos[remoteFull] ? ghModel(world, world.github.repos[remoteFull]) : null),
    [world, remoteFull],
  );
  const showRemote = !!remote && (panels.includes('remote') || panels.includes('github'));
  const editorPath = ws.editor?.path;
  const otherRepos = Object.keys(world.repos).filter((r) => r !== repo?.root);

  const graphPane = (
    <div className={`graph-pane ${showRemote ? 'with-remote' : ''}`}>
      <div className="graph-box">
        {repo && local ? (
          <CommitGraph
            world={world}
            model={local}
            title={`Repositorio local · ${prettyPath(world.home, repo.root)}`}
            selected={selected}
            onSelect={(id) => setSelected((s) => (s === id ? null : id))}
            emptyText="Todavía no hay commits. Cuando hagas el primero aparecerá aquí."
          />
        ) : (
          <div className="graph-empty">
            <p>
              <strong>{prettyPath(world.home, world.cwd)}</strong> no es un repositorio de Git.
            </p>
            <p className="muted">
              Usa <code className="inline-code">git init</code> para crear uno aquí
              {otherRepos.length > 0 && (
                <>
                  {' '}
                  o entra en uno existente:{' '}
                  {otherRepos.map((r) => (
                    <button key={r} type="button" className="btn btn-sm" onClick={() => ws.insertCommand(`cd ${relativeTo(world.cwd, r) ?? r}`)}>
                      cd {relativeTo(world.cwd, r) ?? prettyPath(world.home, r)}
                    </button>
                  ))}
                </>
              )}
              .
            </p>
          </div>
        )}
      </div>
      {showRemote && remote && (
        <div className="graph-box remote">
          <CommitGraph world={world} model={remote} title={`GitHub · ${remoteFull}`} compact emptyText="El repositorio remoto está vacío. Sube tus commits con git push." />
        </div>
      )}
      {selected && world.objects[selected] && (
        <CommitDetails world={world} id={selected} onClose={() => setSelected(null)} onUse={(h) => ws.insertCommand(h)} />
      )}
    </div>
  );

  const panes: Record<Panel, React.ReactNode> = {
    graph: graphPane,
    areas: repo ? (
      <AreasPanel world={world} repo={repo} onOpenFile={(p) => ws.exec(`nano ${relativeTo(world.cwd, `${repo.root}/${p}`) ?? p}`)} />
    ) : (
      <div className="graph-empty">
        <p>Las áreas de Git aparecen cuando la carpeta es un repositorio.</p>
      </div>
    ),
    github: (
      <Suspense fallback={<p className="muted">Cargando GitHub…</p>}>
        <GitHubPanel world={world} setWorld={ws.setWorld} insertCommand={ws.insertCommand} />
      </Suspense>
    ),
    remote: null,
  };

  const info = promptInfo(world);

  return (
    <div className={`ws ${className ?? ''}`} data-tab={tab}>
      <div className="ws-tabs" role="tablist" aria-label="Paneles del espacio de trabajo">
        <button role="tab" type="button" className="ws-tab only-mobile" aria-selected={tab === 'terminal'} onClick={() => setTab('terminal')}>
          Terminal
        </button>
        {tabs.map((p) => (
          <button key={p} role="tab" type="button" className="ws-tab" aria-selected={tab === p || (tab === 'terminal' && false)} onClick={() => setTab(p)}>
            {LABELS[p]}
            {p === 'github' && remoteFull ? <span className="ws-dot" aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
      <div className="ws-term">
        <Terminal
          lines={ws.lines}
          prompt={info}
          onRun={(l) => ws.exec(l)}
          complete={ws.complete}
          insert={ws.insert}
          history={ws.history}
        />
      </div>
      <div className="ws-viz" role="tabpanel" aria-label={tab === 'terminal' ? undefined : LABELS[tab as Panel]}>
        {panes[(tab === 'terminal' ? tabs[0] : tab) as Panel]}
      </div>
      {editorPath && (
        <FileEditor
          key={editorPath}
          name={prettyPath(world.home, editorPath)}
          initial={world.files[editorPath] ?? ''}
          isNew={world.files[editorPath] === undefined}
          onSave={ws.saveFile}
          onClose={ws.closeEditor}
        />
      )}
      {ws.rebase && <RebaseModal world={world} base={ws.rebase.base} steps={ws.rebase.steps} onConfirm={ws.confirmRebase} onClose={ws.closeRebase} />}
    </div>
  );
}
