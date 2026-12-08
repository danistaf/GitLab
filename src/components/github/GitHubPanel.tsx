import { useState } from 'react';
import { clone, ghCreateRepo, ghFork, repoUrl, type World } from '../../engine';
import { GitError } from '../../engine/util';
import { RepoView } from './RepoView';
import './github.css';

export interface GhProps {
  world: World;
  setWorld: (w: World, note?: string) => void;
  insertCommand: (cmd: string) => void;
}

export type GhView = { page: 'home' } | { page: 'new' } | { page: 'repo'; repo: string };

/** Aplica una acción sobre una copia del mundo y muestra el error si falla. */
export function useGhAction(world: World, setWorld: GhProps['setWorld']) {
  const [error, setError] = useState<string | null>(null);
  const act = <T,>(fn: (w: World) => T, note?: string | ((r: T) => string)): T | undefined => {
    try {
      const w = clone(world);
      const r = fn(w);
      setWorld(w, typeof note === 'function' ? note(r) : note);
      setError(null);
      return r;
    } catch (e) {
      setError(e instanceof GitError ? e.message : (e as Error).message);
      return undefined;
    }
  };
  return { act, error, clearError: () => setError(null) };
}

export default function GitHubPanel(props: GhProps) {
  const { world } = props;
  const user = world.github.user;
  const mine = Object.values(world.github.repos).filter((r) => r.owner === user);
  const [view, setView] = useState<GhView>(() => (mine.length === 1 ? { page: 'repo', repo: `${user}/${mine[0].name}` } : { page: 'home' }));

  return (
    <div className="gh" aria-label="GitHub simulado">
      <div className="gh-top">
        <button type="button" className="gh-brand" onClick={() => setView({ page: 'home' })}>
          <span className="gh-logo" aria-hidden="true">
            ◆
          </span>
          GitHub <span className="gh-sim">simulado</span>
        </button>
        <span className="gh-user" title="Tu cuenta en el GitHub simulado">
          👤 {user}
        </span>
      </div>
      {view.page === 'home' && <Home {...props} go={setView} />}
      {view.page === 'new' && <NewRepo {...props} go={setView} />}
      {view.page === 'repo' && world.github.repos[view.repo] && <RepoView {...props} fullName={view.repo} go={setView} key={view.repo} />}
      {view.page === 'repo' && !world.github.repos[view.repo] && <Home {...props} go={setView} />}
    </div>
  );
}

function Home({ world, go }: GhProps & { go: (v: GhView) => void }) {
  const user = world.github.user;
  const repos = Object.values(world.github.repos);
  const mine = repos.filter((r) => r.owner === user);
  const others = repos.filter((r) => r.owner !== user && !r.isPrivate);
  return (
    <div className="gh-home">
      <div className="gh-row">
        <h3>Tus repositorios</h3>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => go({ page: 'new' })}>
          + Nuevo repositorio
        </button>
      </div>
      {mine.length ? (
        <ul className="gh-repo-list">
          {mine.map((r) => (
            <li key={r.name}>
              <button type="button" className="gh-link" onClick={() => go({ page: 'repo', repo: `${r.owner}/${r.name}` })}>
                {r.owner}/<strong>{r.name}</strong>
              </button>
              {r.isPrivate && <span className="badge">privado</span>}
              {r.forkOf && <span className="muted gh-small"> · fork de {r.forkOf}</span>}
              {r.description && <p className="gh-small muted">{r.description}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Aún no tienes repositorios. Crea el primero con el botón verde… bueno, naranja.</p>
      )}
      {others.length > 0 && (
        <>
          <h3>Repositorios de otras personas</h3>
          <ul className="gh-repo-list">
            {others.map((r) => (
              <li key={`${r.owner}/${r.name}`}>
                <button type="button" className="gh-link" onClick={() => go({ page: 'repo', repo: `${r.owner}/${r.name}` })}>
                  {r.owner}/<strong>{r.name}</strong>
                </button>
                {r.description && <p className="gh-small muted">{r.description}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const GITIGNORE_NODE = 'node_modules/\ndist/\n.env\n*.log\n';

function NewRepo({ world, setWorld, insertCommand, go }: GhProps & { go: (v: GhView) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setPrivate] = useState(false);
  const [readme, setReadme] = useState(false);
  const [ignore, setIgnore] = useState('');
  const [license, setLicense] = useState(false);
  const { act, error } = useGhAction(world, setWorld);
  void insertCommand;
  return (
    <form
      className="gh-form"
      onSubmit={(e) => {
        e.preventDefault();
        const r = act(
          (w) => ghCreateRepo(w, { name, description, isPrivate, readme, gitignore: ignore === 'node' ? GITIGNORE_NODE : undefined, license }),
          (r) => `Repositorio ${r.owner}/${r.name} creado en GitHub. URL: ${repoUrl(`${r.owner}/${r.name}`)}`,
        );
        if (r) go({ page: 'repo', repo: `${r.owner}/${r.name}` });
      }}
    >
      <h3>Crear un repositorio nuevo</h3>
      <label htmlFor="gh-name">Nombre del repositorio *</label>
      <div className="gh-inline">
        <span className="muted">{world.github.user} /</span>
        <input id="gh-name" value={name} onChange={(e) => setName(e.target.value.replace(/\s+/g, '-'))} required placeholder="mi-proyecto" />
      </div>
      <label htmlFor="gh-desc">Descripción (opcional)</label>
      <input id="gh-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
      <fieldset className="gh-fieldset">
        <legend>Visibilidad</legend>
        <label>
          <input type="radio" name="vis" checked={!isPrivate} onChange={() => setPrivate(false)} /> Público: cualquiera puede verlo
        </label>
        <label>
          <input type="radio" name="vis" checked={isPrivate} onChange={() => setPrivate(true)} /> Privado: solo tú y quien invites
        </label>
      </fieldset>
      <fieldset className="gh-fieldset">
        <legend>Inicializar con…</legend>
        <label>
          <input type="checkbox" checked={readme} onChange={(e) => setReadme(e.target.checked)} /> Un archivo README
        </label>
        <label>
          .gitignore:{' '}
          <select value={ignore} onChange={(e) => setIgnore(e.target.value)}>
            <option value="">Ninguno</option>
            <option value="node">Node</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={license} onChange={(e) => setLicense(e.target.checked)} /> Licencia MIT
        </label>
        <p className="gh-small muted">
          💡 Si ya tienes un repositorio local que quieres subir, deja estas opciones sin marcar para que el repositorio de GitHub empiece vacío.
        </p>
      </fieldset>
      {error && <p className="gh-error" role="alert">{error}</p>}
      <div className="gh-row">
        <button type="button" className="btn btn-sm" onClick={() => go({ page: 'home' })}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary btn-sm">
          Crear repositorio
        </button>
      </div>
    </form>
  );
}

export function forkAction(world: World, full: string) {
  return ghFork(world, full);
}
