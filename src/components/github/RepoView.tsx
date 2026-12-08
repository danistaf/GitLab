import { useMemo, useState } from 'react';
import {
  ghAddCollaborator,
  ghClosePR,
  ghCommentIssue,
  ghCommentPR,
  ghCommitFiles,
  ghConfigurePages,
  ghCreateIssue,
  ghCreatePR,
  ghDeleteBranch,
  ghFork,
  ghMergePR,
  ghRequestReview,
  ghReview,
  ghSetIssueState,
  ghToggleLabel,
  pagesSite,
  pagesUrl,
  PEOPLE,
  prCommits,
  prDiffTrees,
  simulateReview,
  prMergeable,
  reachable,
  relativeTime,
  repoUrl,
  short,
  sortCommits,
  treeOf,
  unifiedHunks,
  type Files,
  type GhRepo,
  type PullRequest,
  type World,
} from '../../engine';
import { Markdown } from '../Markdown';
import { useGhAction, type GhProps, type GhView } from './GitHubPanel';

type Tab = 'code' | 'commits' | 'pulls' | 'issues' | 'actions' | 'settings';

interface Props extends GhProps {
  fullName: string;
  go: (v: GhView) => void;
}

const LABEL_OPTIONS = ['bug', 'mejora', 'documentación', 'good first issue'];

export function RepoView(props: Props) {
  const { world, fullName, insertCommand, setWorld, go } = props;
  const repo = world.github.repos[fullName];
  const [tab, setTab] = useState<Tab>('code');
  const [prNum, setPrNum] = useState<number | null>(null);
  const [issueNum, setIssueNum] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);
  const [newIssue, setNewIssue] = useState(false);
  const { act, error } = useGhAction(world, setWorld);
  const user = world.github.user;
  const isOwner = repo.owner === user;
  const openPRs = repo.pulls.filter((p) => p.state === 'open').length;
  const openIssues = repo.issues.filter((i) => i.state === 'open').length;
  const url = repoUrl(fullName);
  const myFork = Object.values(world.github.repos).find((r) => r.forkOf === fullName && r.owner === user);

  const tabs: [Tab, string][] = [
    ['code', 'Código'],
    ['commits', 'Commits'],
    ['pulls', `Pull requests${openPRs ? ` (${openPRs})` : ''}`],
    ['issues', `Issues${openIssues ? ` (${openIssues})` : ''}`],
    ['actions', 'Actions'],
    ['settings', 'Ajustes'],
  ];

  return (
    <div className="gh-repo">
      <div className="gh-repo-head">
        <div>
          <h3 className="gh-repo-title">
            <button type="button" className="gh-link" onClick={() => go({ page: 'home' })}>
              {repo.owner}
            </button>{' '}
            / <strong>{repo.name}</strong> <span className="badge">{repo.isPrivate ? 'Privado' : 'Público'}</span>
          </h3>
          {repo.forkOf && (
            <p className="gh-small muted">
              fork de{' '}
              <button type="button" className="gh-link" onClick={() => go({ page: 'repo', repo: repo.forkOf! })}>
                {repo.forkOf}
              </button>
            </p>
          )}
          {repo.description && <p className="gh-small">{repo.description}</p>}
        </div>
        <div className="gh-head-actions">
          {!isOwner && !myFork && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const f = act((w) => ghFork(w, fullName), (r) => `Has hecho un fork: ahora tienes tu propia copia en ${r.owner}/${r.name}.`);
                if (f) go({ page: 'repo', repo: `${f.owner}/${f.name}` });
              }}
            >
              ⑂ Fork
            </button>
          )}
          {!isOwner && myFork && (
            <button type="button" className="btn btn-sm" onClick={() => go({ page: 'repo', repo: `${user}/${myFork.name}` })}>
              Ir a mi fork
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => insertCommand(`git clone ${url}`)} title="Escribe el comando de clonar en la terminal">
            ⬇ Clonar
          </button>
        </div>
      </div>
      <div className="gh-url">
        <code>{url}</code>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertCommand(`git remote add origin ${url}`)}>
          Usar como origin
        </button>
      </div>
      <nav className="gh-tabs" aria-label="Secciones del repositorio">
        {tabs.map(([t, label]) => (
          <button
            key={t}
            type="button"
            className="gh-tab"
            aria-current={tab === t ? 'page' : undefined}
            onClick={() => {
              setTab(t);
              setPrNum(null);
              setIssueNum(null);
              setComparing(false);
              setNewIssue(false);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className="gh-error" role="alert">
          {error}
        </p>
      )}
      {tab === 'code' && <CodeTab world={world} repo={repo} fullName={fullName} insertCommand={insertCommand} />}
      {tab === 'commits' && <CommitsTab world={world} repo={repo} />}
      {tab === 'pulls' &&
        (comparing ? (
          <ComparePR {...props} repo={repo} onDone={(n) => { setComparing(false); setPrNum(n); }} onCancel={() => setComparing(false)} />
        ) : prNum ? (
          <PullDetail {...props} pr={repo.pulls.find((p) => p.number === prNum)!} back={() => setPrNum(null)} />
        ) : (
          <PullList repo={repo} open={setPrNum} newPR={() => setComparing(true)} world={world} />
        ))}
      {tab === 'issues' &&
        (newIssue ? (
          <NewIssue {...props} onDone={(n) => { setNewIssue(false); setIssueNum(n); }} onCancel={() => setNewIssue(false)} />
        ) : issueNum ? (
          <IssueDetail {...props} number={issueNum} back={() => setIssueNum(null)} />
        ) : (
          <IssueList repo={repo} open={setIssueNum} create={() => setNewIssue(true)} world={world} />
        ))}
      {tab === 'actions' && <ActionsTab repo={repo} world={world} />}
      {tab === 'settings' && <SettingsTab {...props} repo={repo} />}
      {isOwner && <SimulateBox {...props} repo={repo} />}
    </div>
  );
}

/* ---------------- Código ---------------- */

function CodeTab({ world, repo, fullName, insertCommand }: { world: World; repo: GhRepo; fullName: string; insertCommand: (c: string) => void }) {
  const branches = Object.keys(repo.branches);
  const [branch, setBranch] = useState(repo.branches[repo.defaultBranch] ? repo.defaultBranch : branches[0]);
  const [file, setFile] = useState<string | null>(null);
  const id = repo.branches[branch];
  if (!branches.length) {
    const url = repoUrl(fullName);
    return (
      <div className="gh-empty">
        <h4>Este repositorio está vacío</h4>
        <p>Para subir un repositorio que ya tienes en tu ordenador, ejecuta en la terminal:</p>
        <pre className="gh-pre">{`git remote add origin ${url}\ngit branch -M main\ngit push -u origin main`}</pre>
        <div className="gh-row">
          <button type="button" className="btn btn-sm" onClick={() => insertCommand(`git remote add origin ${url}`)}>
            Escribir el primer comando
          </button>
        </div>
        <p className="gh-small muted">O clónalo vacío y empieza desde cero: git clone {url}</p>
      </div>
    );
  }
  const tree = treeOf(world, id);
  const files = Object.keys(tree).sort();
  const c = world.objects[id];
  const readme = files.find((f) => /^readme\.md$/i.test(f));
  const count = reachable(world, [id]).size;
  return (
    <div>
      <div className="gh-row">
        <label className="gh-inline">
          <span className="sr-only">Rama</span>
          <select value={branch} onChange={(e) => { setBranch(e.target.value); setFile(null); }}>
            {branches.map((b) => (
              <option key={b} value={b}>
                ⎇ {b}
              </option>
            ))}
          </select>
        </label>
        <span className="gh-small muted">
          {branches.length} {branches.length === 1 ? 'rama' : 'ramas'} · {Object.keys(repo.tags).length} etiquetas · {count} commits
        </span>
      </div>
      <div className="gh-box">
        <div className="gh-box-head">
          <strong>{c.author}</strong> {c.message.split('\n')[0]} <code className="gh-small">{short(id)}</code>
          <span className="gh-small muted"> · {relativeTime(world.clock, c.time)}</span>
        </div>
        <ul className="gh-files">
          {files.map((f) => (
            <li key={f}>
              <button type="button" className="gh-link" onClick={() => setFile(f === file ? null : f)}>
                📄 {f}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {file && tree[file] !== undefined && (
        <div className="gh-box">
          <div className="gh-box-head">
            <strong>{file}</strong>
          </div>
          <pre className="gh-pre">{tree[file] || '(archivo vacío)'}</pre>
        </div>
      )}
      {readme && !file && (
        <div className="gh-box gh-readme">
          <div className="gh-box-head">
            <strong>README.md</strong>
          </div>
          <div className="gh-readme-body">
            <Markdown text={tree[readme].replace(/^#\s/gm, '## ')} />
          </div>
        </div>
      )}
    </div>
  );
}

function CommitsTab({ world, repo }: { world: World; repo: GhRepo }) {
  const branches = Object.keys(repo.branches);
  const [branch, setBranch] = useState(repo.defaultBranch in repo.branches ? repo.defaultBranch : branches[0]);
  if (!branches.length) return <p className="muted">Sin commits.</p>;
  const ids = sortCommits(world, reachable(world, [repo.branches[branch]]));
  return (
    <div>
      <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Rama">
        {branches.map((b) => (
          <option key={b}>{b}</option>
        ))}
      </select>
      <ul className="gh-list">
        {ids.map((id) => {
          const c = world.objects[id];
          return (
            <li key={id}>
              <span>{c.message.split('\n')[0]}</span>
              <span className="gh-small muted">
                {c.author} · {relativeTime(world.clock, c.time)} · <code>{short(id)}</code>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------- Pull requests ---------------- */

function stateBadge(state: PullRequest['state']) {
  if (state === 'open') return <span className="badge badge-ok">Abierto</span>;
  if (state === 'merged') return <span className="badge gh-merged">Fusionado</span>;
  return <span className="badge badge-danger">Cerrado</span>;
}

function PullList({ repo, open, newPR, world }: { repo: GhRepo; open: (n: number) => void; newPR: () => void; world: World }) {
  return (
    <div>
      <div className="gh-row">
        <span className="gh-small muted">Un pull request propone fusionar los cambios de una rama en otra y permite revisarlos antes.</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={newPR}>
          Nuevo pull request
        </button>
      </div>
      {repo.pulls.length === 0 ? (
        <p className="muted">No hay pull requests.</p>
      ) : (
        <ul className="gh-list">
          {[...repo.pulls].reverse().map((p) => (
            <li key={p.number}>
              <button type="button" className="gh-link" onClick={() => open(p.number)}>
                {p.title}
              </button>{' '}
              {stateBadge(p.state)}
              <span className="gh-small muted">
                #{p.number} · {p.author} · {p.headRepo !== `${repo.owner}/${repo.name}` ? `${p.headRepo.split('/')[0]}:` : ''}
                {p.head} → {p.base} · {relativeTime(world.clock, p.time)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ComparePR(props: Props & { repo: GhRepo; onDone: (n: number) => void; onCancel: () => void }) {
  const { world, setWorld, repo, fullName, onDone, onCancel } = props;
  const sources = [fullName, ...Object.entries(world.github.repos).filter(([, r]) => r.forkOf === fullName).map(([k]) => k)];
  const [headRepo, setHeadRepo] = useState(sources.find((s) => s !== fullName && s.startsWith(world.github.user + '/')) ?? fullName);
  const headBranches = Object.keys(world.github.repos[headRepo]?.branches ?? {});
  const [base, setBase] = useState(repo.defaultBranch);
  const [head, setHead] = useState(headBranches.find((b) => b !== repo.defaultBranch) ?? headBranches[0] ?? '');
  const [titleInput, setTitle] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const { act, error } = useGhAction(world, setWorld);
  const preview = useMemo(() => {
    const hr = world.github.repos[headRepo];
    if (!hr?.branches[head] || !repo.branches[base]) return null;
    const ex = reachable(world, [repo.branches[base]]);
    return sortCommits(world, [...reachable(world, [hr.branches[head]])].filter((x) => !ex.has(x)));
  }, [world, headRepo, head, base, repo]);
  // Como GitHub: si hay un solo commit, su mensaje es el título propuesto; si no, el nombre de la rama.
  const suggested = preview?.length === 1 ? world.objects[preview[0]].message.split('\n')[0] : head ? head.charAt(0).toUpperCase() + head.slice(1).replace(/[-_]/g, ' ') : '';
  const title = titleInput ?? suggested;
  return (
    <form
      className="gh-form"
      onSubmit={(e) => {
        e.preventDefault();
        const pr = act((w) => ghCreatePR(w, fullName, { title, body, base, head, headRepo }), (p) => `Pull request #${p.number} creado.`);
        if (pr) onDone(pr.number);
      }}
    >
      <h4>Comparar cambios y abrir un pull request</h4>
      <div className="gh-compare">
        <label>
          base:{' '}
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            {Object.keys(repo.branches).map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <span aria-hidden="true">←</span>
        {sources.length > 1 && (
          <label>
            repo:{' '}
            <select value={headRepo} onChange={(e) => { setHeadRepo(e.target.value); setHead(Object.keys(world.github.repos[e.target.value].branches)[0] ?? ''); }}>
              {sources.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          compara:{' '}
          <select value={head} onChange={(e) => setHead(e.target.value)}>
            {headBranches.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
      </div>
      {preview && (
        <p className="gh-small muted">
          {preview.length ? `${preview.length} commit(s) para fusionar: ${preview.map((id) => world.objects[id].message.split('\n')[0]).join(' · ')}` : 'No hay diferencias entre estas ramas.'}
        </p>
      )}
      <label htmlFor="pr-title">Título *</label>
      <input id="pr-title" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Describe el cambio en una frase" />
      <label htmlFor="pr-body">Descripción</label>
      <textarea id="pr-body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Qué cambia y por qué. Puedes escribir «Closes #1» para cerrar una issue al fusionar." />
      {error && <p className="gh-error" role="alert">{error}</p>}
      <div className="gh-row">
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary btn-sm">
          Crear pull request
        </button>
      </div>
    </form>
  );
}

function DiffView({ before, after }: { before: Files; after: Files }) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((p) => before[p] !== after[p]).sort();
  if (!paths.length) return <p className="muted">Sin cambios.</p>;
  return (
    <div>
      {paths.map((p) => (
        <div className="gh-box" key={p}>
          <div className="gh-box-head">
            <strong>{p}</strong> {!(p in before) && <span className="badge badge-ok">nuevo</span>}
            {!(p in after) && <span className="badge badge-danger">borrado</span>}
          </div>
          <pre className="gh-diff">
            {unifiedHunks(before[p], after[p]).map((h, i) => (
              <span key={i}>
                <span className="d-hunk">{h.header}</span>
                {'\n'}
                {h.lines.map((l, j) => (
                  <span key={j} className={l.type === '+' ? 'd-add' : l.type === '-' ? 'd-del' : ''}>
                    {l.type}
                    {l.text}
                    {'\n'}
                  </span>
                ))}
              </span>
            ))}
          </pre>
        </div>
      ))}
    </div>
  );
}

function PullDetail(props: Props & { pr: PullRequest; back: () => void }) {
  const { world, setWorld, fullName, pr, back, insertCommand } = props;
  const repo = world.github.repos[fullName];
  const [sub, setSub] = useState<'conv' | 'commits' | 'files'>('conv');
  const [comment, setComment] = useState('');
  const [method, setMethod] = useState<'merge' | 'squash' | 'rebase'>('merge');
  const { act, error } = useGhAction(world, setWorld);
  const user = world.github.user;
  const commits = prCommits(world, fullName, pr);
  const mergeable = pr.state === 'open' ? prMergeable(world, fullName, pr) : null;
  const isAuthor = pr.author === user;
  const approved = pr.reviews.some((r) => r.state === 'APPROVED');
  const changes = pr.reviews.length > 0 && pr.reviews[pr.reviews.length - 1].state === 'CHANGES_REQUESTED';
  const timeline = [
    ...pr.comments.map((c) => ({ ...c, kind: 'comment' as const })),
    ...pr.reviews.map((r) => ({ author: r.author, body: r.body, time: r.time, kind: 'review' as const, state: r.state })),
  ].sort((a, b) => a.time - b.time);
  const canMerge = repo.owner === user || repo.collaborators.includes(user);
  const headExists = !!world.github.repos[pr.headRepo]?.branches[pr.head];
  return (
    <div className="gh-pr">
      <button type="button" className="btn btn-ghost btn-sm" onClick={back}>
        ← Pull requests
      </button>
      <h4 className="gh-pr-title">
        {pr.title} <span className="muted">#{pr.number}</span>
      </h4>
      <p className="gh-small">
        {stateBadge(pr.state)} <strong>{pr.author}</strong> quiere fusionar {commits.length} commit(s) en <code>{pr.base}</code> desde{' '}
        <code>
          {pr.headRepo !== fullName ? `${pr.headRepo.split('/')[0]}:` : ''}
          {pr.head}
        </code>
      </p>
      <nav className="gh-tabs small" aria-label="Secciones del pull request">
        <button type="button" className="gh-tab" aria-current={sub === 'conv' ? 'page' : undefined} onClick={() => setSub('conv')}>
          Conversación
        </button>
        <button type="button" className="gh-tab" aria-current={sub === 'commits' ? 'page' : undefined} onClick={() => setSub('commits')}>
          Commits ({commits.length})
        </button>
        <button type="button" className="gh-tab" aria-current={sub === 'files' ? 'page' : undefined} onClick={() => setSub('files')}>
          Archivos cambiados
        </button>
      </nav>
      {error && <p className="gh-error" role="alert">{error}</p>}
      {sub === 'commits' && (
        <ul className="gh-list">
          {commits.map((id) => (
            <li key={id}>
              {world.objects[id].message.split('\n')[0]} <code className="gh-small">{short(id)}</code>
            </li>
          ))}
        </ul>
      )}
      {sub === 'files' && <DiffView {...prDiffTrees(world, fullName, pr)} />}
      {sub === 'conv' && (
        <>
          <div className="gh-comment">
            <div className="gh-comment-head">
              <strong>{pr.author}</strong> abrió este pull request
            </div>
            <div className="gh-comment-body">{pr.body ? <Markdown text={pr.body} /> : <em className="muted">Sin descripción.</em>}</div>
          </div>
          {timeline.map((t, i) => (
            <div key={i} className={`gh-comment ${t.kind === 'review' ? `rv-${t.state}` : ''}`}>
              <div className="gh-comment-head">
                <strong>{t.author}</strong>{' '}
                {t.kind === 'review'
                  ? t.state === 'APPROVED'
                    ? '✅ aprobó estos cambios'
                    : t.state === 'CHANGES_REQUESTED'
                      ? '✋ pidió cambios'
                      : 'revisó'
                  : 'comentó'}
              </div>
              {t.body && (
                <div className="gh-comment-body">
                  <Markdown text={t.body} />
                </div>
              )}
            </div>
          ))}
          {pr.state === 'open' && (
            <div className="gh-merge-box">
              {pr.reviewers.length > 0 && <p className="gh-small">Revisión solicitada a: {pr.reviewers.join(', ')}</p>}
              {approved && !changes && <p className="gh-ok">✅ Cambios aprobados</p>}
              {changes && <p className="gh-warn">✋ Se han pedido cambios: súbelos con un nuevo commit y git push a la misma rama.</p>}
              {mergeable?.ok ? (
                <p className="gh-ok">✔ No hay conflictos con {pr.base}: se puede fusionar automáticamente.</p>
              ) : (
                <div className="gh-warn">
                  ⚠ Esta rama tiene conflictos con {pr.base} en: {mergeable?.conflicts.join(', ')}.
                  <br />
                  Resuélvelos en local: actualiza tu rama con <code>{pr.base}</code> (git pull origin {pr.base} o git merge), arregla el conflicto y haz push.
                  {isAuthor && (
                    <div>
                      <button type="button" className="btn btn-sm" onClick={() => insertCommand(`git pull origin ${pr.base}`)}>
                        Escribir git pull origin {pr.base}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {canMerge && (
                <div className="gh-row">
                  <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} aria-label="Forma de fusionar">
                    <option value="merge">Crear un commit de fusión</option>
                    <option value="squash">Squash and merge (un solo commit)</option>
                    <option value="rebase">Rebase and merge</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!mergeable?.ok}
                    onClick={() => act((w) => ghMergePR(w, fullName, pr.number, method), `Pull request #${pr.number} fusionado en ${pr.base} (en GitHub). Recuerda traer los cambios a tu ordenador con git pull.`)}
                  >
                    Fusionar pull request
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => act((w) => ghClosePR(w, fullName, pr.number), `Pull request #${pr.number} cerrado sin fusionar.`)}>
                    Cerrar
                  </button>
                </div>
              )}
              {isAuthor && (
                <div className="gh-row">
                  <span className="gh-small muted">Pedir revisión a:</span>
                  {Object.keys(PEOPLE).map((login) => (
                    <button
                      key={login}
                      type="button"
                      className="btn btn-sm"
                      disabled={pr.reviewers.includes(login) && pr.reviews.filter((r) => r.author === login).slice(-1)[0]?.state !== 'CHANGES_REQUESTED'}
                      onClick={() =>
                        act((w) => {
                          ghRequestReview(w, fullName, pr.number, login);
                          simulateReview(w, fullName, pr.number, login);
                        }, `${PEOPLE[login].name} ha revisado tu pull request.`)
                      }
                    >
                      {login}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {pr.state === 'merged' && (
            <div className="gh-merge-box">
              <p className="gh-merged-txt">🎉 Pull request fusionado en {pr.base}.</p>
              {headExists && pr.headRepo === fullName && pr.head !== repo.defaultBranch && (
                <button type="button" className="btn btn-sm" onClick={() => act((w) => ghDeleteBranch(w, fullName, pr.head), `Rama ${pr.head} borrada en GitHub. En tu ordenador, borra la local con git branch -d ${pr.head} y limpia las remotas con git fetch --prune.`)}>
                  Borrar la rama {pr.head}
                </button>
              )}
            </div>
          )}
          <form
            className="gh-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (act((w) => ghCommentPR(w, fullName, pr.number, user, comment)) !== undefined || comment.trim()) setComment('');
            }}
          >
            <label htmlFor="pr-comment">Añadir un comentario o revisión</label>
            <textarea id="pr-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
            <div className="gh-row">
              <button type="submit" className="btn btn-sm">
                Comentar
              </button>
              {!isAuthor && pr.state === 'open' && (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => { act((w) => ghReview(w, fullName, pr.number, user, 'CHANGES_REQUESTED', comment), 'Has pedido cambios.'); setComment(''); }}>
                    ✋ Pedir cambios
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => { act((w) => ghReview(w, fullName, pr.number, user, 'APPROVED', comment), 'Has aprobado el pull request.'); setComment(''); }}>
                    ✅ Aprobar
                  </button>
                </>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  );
}

/* ---------------- Issues ---------------- */

function IssueList({ repo, open, create, world }: { repo: GhRepo; open: (n: number) => void; create: () => void; world: World }) {
  return (
    <div>
      <div className="gh-row">
        <span className="gh-small muted">Las issues sirven para anotar errores, ideas y tareas pendientes.</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={create}>
          Nueva issue
        </button>
      </div>
      {repo.issues.length === 0 ? (
        <p className="muted">No hay issues.</p>
      ) : (
        <ul className="gh-list">
          {[...repo.issues].reverse().map((i) => (
            <li key={i.number}>
              <span>{i.state === 'open' ? '🟢' : '🟣'}</span>{' '}
              <button type="button" className="gh-link" onClick={() => open(i.number)}>
                {i.title}
              </button>{' '}
              {i.labels.map((l) => (
                <span key={l} className="badge badge-accent">
                  {l}
                </span>
              ))}
              <span className="gh-small muted">
                #{i.number} · {i.author} · {relativeTime(world.clock, i.time)}
                {i.closedBy && ` · cerrada por ${i.closedBy}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewIssue(props: Props & { onDone: (n: number) => void; onCancel: () => void }) {
  const { world, setWorld, fullName, onDone, onCancel } = props;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const { act, error } = useGhAction(world, setWorld);
  return (
    <form
      className="gh-form"
      onSubmit={(e) => {
        e.preventDefault();
        const i = act((w) => ghCreateIssue(w, fullName, { title, body, labels }), (i) => `Issue #${i.number} creada.`);
        if (i) onDone(i.number);
      }}
    >
      <h4>Nueva issue</h4>
      <label htmlFor="is-title">Título *</label>
      <input id="is-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <label htmlFor="is-body">Descripción</label>
      <textarea id="is-body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Pasos para reproducir el error, qué esperabas que pasara…" />
      <fieldset className="gh-fieldset">
        <legend>Etiquetas</legend>
        {LABEL_OPTIONS.map((l) => (
          <label key={l}>
            <input type="checkbox" checked={labels.includes(l)} onChange={() => setLabels((x) => (x.includes(l) ? x.filter((y) => y !== l) : [...x, l]))} /> {l}
          </label>
        ))}
      </fieldset>
      {error && <p className="gh-error" role="alert">{error}</p>}
      <div className="gh-row">
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary btn-sm">
          Crear issue
        </button>
      </div>
    </form>
  );
}

function IssueDetail(props: Props & { number: number; back: () => void }) {
  const { world, setWorld, fullName, number, back } = props;
  const issue = world.github.repos[fullName].issues.find((i) => i.number === number)!;
  const [comment, setComment] = useState('');
  const { act, error } = useGhAction(world, setWorld);
  return (
    <div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={back}>
        ← Issues
      </button>
      <h4 className="gh-pr-title">
        {issue.title} <span className="muted">#{issue.number}</span>
      </h4>
      <p className="gh-small">
        {issue.state === 'open' ? <span className="badge badge-ok">Abierta</span> : <span className="badge gh-merged">Cerrada</span>} {issue.author}
        {issue.closedBy && ` · cerrada automáticamente por el pull request ${issue.closedBy}`}
      </p>
      <div className="gh-row">
        {LABEL_OPTIONS.map((l) => (
          <button key={l} type="button" className={`btn btn-sm ${issue.labels.includes(l) ? 'btn-primary' : ''}`} aria-pressed={issue.labels.includes(l)} onClick={() => act((w) => ghToggleLabel(w, fullName, number, l))}>
            {l}
          </button>
        ))}
      </div>
      <div className="gh-comment">
        <div className="gh-comment-head">
          <strong>{issue.author}</strong>
        </div>
        <div className="gh-comment-body">{issue.body ? <Markdown text={issue.body} /> : <em className="muted">Sin descripción.</em>}</div>
      </div>
      {issue.comments.map((c, i) => (
        <div className="gh-comment" key={i}>
          <div className="gh-comment-head">
            <strong>{c.author}</strong> comentó
          </div>
          <div className="gh-comment-body">
            <Markdown text={c.body} />
          </div>
        </div>
      ))}
      {error && <p className="gh-error" role="alert">{error}</p>}
      <form
        className="gh-form"
        onSubmit={(e) => {
          e.preventDefault();
          act((w) => ghCommentIssue(w, fullName, number, w.github.user, comment));
          setComment('');
        }}
      >
        <label htmlFor="is-comment">Comentario</label>
        <textarea id="is-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="gh-row">
          <button type="submit" className="btn btn-sm">
            Comentar
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => act((w) => ghSetIssueState(w, fullName, number, issue.state === 'open' ? 'closed' : 'open'), issue.state === 'open' ? `Issue #${number} cerrada.` : `Issue #${number} reabierta.`)}
          >
            {issue.state === 'open' ? 'Cerrar issue' : 'Reabrir'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Actions ---------------- */

function ActionsTab({ repo, world }: { repo: GhRepo; world: World }) {
  const [open, setOpen] = useState<number | null>(repo.runs[0]?.id ?? null);
  if (!repo.runs.length)
    return (
      <div className="gh-empty">
        <h4>Todavía no se ha ejecutado ningún workflow</h4>
        <p>
          Los workflows se definen en archivos YAML dentro de <code>.github/workflows/</code>. Cuando subas uno con git push, GitHub lo ejecutará y verás
          aquí el resultado.
        </p>
      </div>
    );
  return (
    <ul className="gh-list gh-runs">
      {repo.runs.map((r) => (
        <li key={r.id}>
          <button type="button" className="gh-link" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
            {r.status === 'success' ? '✅' : '❌'} {r.workflow}
          </button>
          <span className="gh-small muted">
            {' '}
            · {r.event} en {r.branch} · {world.objects[r.commit]?.message.split('\n')[0]} · <code>{short(r.commit)}</code>
          </span>
          {open === r.id && (
            <div className="gh-run">
              {r.jobs.map((j, i) => (
                <div key={i} className="gh-job">
                  <strong>
                    {j.status === 'success' ? '✅' : '❌'} Job: {j.name}
                  </strong>
                  <ol>
                    {j.steps.map((s, k) => (
                      <li key={k} className={`step-${s.status}`}>
                        {s.status === 'success' ? '✔' : s.status === 'failure' ? '✖' : '○'} {s.name}
                        {s.log.length > 0 && <pre className="gh-pre small">{s.log.join('\n')}</pre>}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Ajustes y Pages ---------------- */

function SettingsTab(props: Props & { repo: GhRepo }) {
  const { world, setWorld, fullName, repo } = props;
  const { act, error } = useGhAction(world, setWorld);
  const [source, setSource] = useState<'branch' | 'actions'>(repo.pages?.source ?? 'branch');
  const [branch, setBranch] = useState(repo.pages?.branch ?? repo.defaultBranch);
  const [folder, setFolder] = useState<'/' | '/docs'>(repo.pages?.folder ?? '/');
  const [preview, setPreview] = useState(false);
  const site = pagesSite(world, fullName);
  const isOwner = repo.owner === world.github.user;
  if (!isOwner) return <p className="muted">Solo la persona propietaria puede cambiar los ajustes.</p>;
  return (
    <div>
      <h4>GitHub Pages</h4>
      <p className="gh-small">Publica una web estática (HTML, CSS y JS) directamente desde tu repositorio.</p>
      <div className="gh-form">
        <fieldset className="gh-fieldset">
          <legend>Origen</legend>
          <label>
            <input type="radio" checked={source === 'branch'} onChange={() => setSource('branch')} /> Desplegar desde una rama
          </label>
          <label>
            <input type="radio" checked={source === 'actions'} onChange={() => setSource('actions')} /> GitHub Actions
          </label>
        </fieldset>
        {source === 'branch' && (
          <div className="gh-row">
            <label>
              Rama{' '}
              <select value={branch} onChange={(e) => setBranch(e.target.value)}>
                {Object.keys(repo.branches).map((b) => (
                  <option key={b}>{b}</option>
                ))}
                {!Object.keys(repo.branches).length && <option>main</option>}
              </select>
            </label>
            <label>
              Carpeta{' '}
              <select value={folder} onChange={(e) => setFolder(e.target.value as '/' | '/docs')}>
                <option value="/">/ (raíz)</option>
                <option value="/docs">/docs</option>
              </select>
            </label>
          </div>
        )}
        <div className="gh-row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => act((w) => ghConfigurePages(w, fullName, { source, branch, folder }), 'GitHub Pages configurado.')}>
            Guardar
          </button>
          {repo.pages && (
            <button type="button" className="btn btn-sm" onClick={() => act((w) => ghConfigurePages(w, fullName, null), 'GitHub Pages desactivado.')}>
              Desactivar
            </button>
          )}
        </div>
        {error && <p className="gh-error" role="alert">{error}</p>}
      </div>
      {repo.pages && (
        <div className="gh-box">
          <div className="gh-box-head">
            {site ? (
              <>
                🌐 Tu sitio está publicado en <strong>{pagesUrl(fullName)}</strong>{' '}
                <button type="button" className="btn btn-sm" onClick={() => setPreview((p) => !p)}>
                  {preview ? 'Ocultar' : 'Ver sitio'}
                </button>
              </>
            ) : repo.pages.source === 'actions' ? (
              'Esperando a que un workflow despliegue el sitio (actions/deploy-pages).'
            ) : (
              `La rama ${repo.pages.branch} todavía no existe en GitHub: haz push.`
            )}
          </div>
          {preview && site && (
            site.files['index.html'] ? (
              <iframe title={`Vista previa de ${pagesUrl(fullName)}`} className="gh-site" sandbox="" srcDoc={inlineSite(site.files)} />
            ) : (
              <p className="gh-error">404 · No se encuentra index.html en {repo.pages.folder === '/docs' ? 'la carpeta docs/' : 'la raíz'} del repositorio.</p>
            )
          )}
        </div>
      )}
      <h4>Colaboradores</h4>
      <p className="gh-small">Las personas colaboradoras pueden hacer push directamente a este repositorio.</p>
      <div className="gh-row">
        {Object.keys(PEOPLE).map((login) => (
          <button key={login} type="button" className="btn btn-sm" disabled={repo.collaborators.includes(login)} onClick={() => act((w) => ghAddCollaborator(w, fullName, login), `${PEOPLE[login].name} ahora es colaboradora del repositorio.`)}>
            {repo.collaborators.includes(login) ? `✔ ${login}` : `+ ${login}`}
          </button>
        ))}
      </div>
    </div>
  );
}

function inlineSite(files: Files) {
  let html = files['index.html'] ?? '';
  html = html.replace(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/g, (m, href) => (files[href.replace(/^\.?\//, '')] !== undefined ? `<style>${files[href.replace(/^\.?\//, '')]}</style>` : m));
  return html;
}

/* ---------------- Simulación de compañeros ---------------- */

function SimulateBox(props: Props & { repo: GhRepo }) {
  const { world, setWorld, fullName, repo } = props;
  const { act } = useGhAction(world, setWorld);
  const branch = repo.defaultBranch;
  const canCommit = !!repo.branches[branch];
  return (
    <details className="gh-sim-box">
      <summary>🧪 Simular compañeros de equipo</summary>
      <p className="gh-small muted">Provoca situaciones reales: alguien sube cambios mientras tú trabajas, abre una issue o propone un pull request.</p>
      <div className="gh-row">
        <button
          type="button"
          className="btn btn-sm"
          disabled={!canCommit}
          onClick={() =>
            act((w) => {
              const tree = treeOf(w, repo.branches[branch]);
              const n = Object.keys(tree).filter((f) => f.startsWith('notas-ana')).length + 1;
              ghCommitFiles(w, fullName, branch, { [`notas-ana-${n}.md`]: `Notas de Ana (${n})\n` }, `Añade notas de Ana (${n})`, 'ana');
            }, `Ana ha subido un commit a ${branch} en GitHub. Tu rama local no lo tiene todavía: prueba git fetch o git pull.`)
          }
        >
          Ana sube un commit a {branch}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!canCommit}
          onClick={() =>
            act((w) => {
              const tree = treeOf(w, repo.branches[branch]);
              const target = Object.keys(tree).find((f) => /readme/i.test(f)) ?? Object.keys(tree)[0];
              ghCommitFiles(w, fullName, branch, { [target]: (tree[target] ?? '') + 'Línea añadida por Leo\n' }, `Actualiza ${target}`, 'leo');
            }, `Leo ha modificado un archivo en ${branch}. Si tú cambias las mismas líneas, tendrás un conflicto al hacer pull.`)
          }
        >
          Leo edita un archivo existente
        </button>
        <button type="button" className="btn btn-sm" onClick={() => act((w) => ghCreateIssue(w, fullName, { title: 'El botón de contacto no funciona', body: 'Al pulsarlo no pasa nada. Lo he probado en el móvil.', labels: ['bug'], author: 'sofia' }), 'Sofía ha abierto una issue.')}>
          Sofía abre una issue
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!canCommit}
          onClick={() =>
            act((w) => {
              const b = `mejora-ana-${repo.pulls.length + 1}`;
              w.github.repos[fullName].branches[b] = repo.branches[branch];
              ghCommitFiles(w, fullName, b, { 'CONTRIBUTING.md': '# Cómo contribuir\n\nAbre una issue antes de empezar.\n' }, 'Añade guía de contribución', 'ana');
              ghCreatePR(w, fullName, { title: 'Añade guía de contribución', body: 'Propongo una guía corta para nuevas personas.', base: branch, head: b, author: 'ana' });
            }, 'Ana ha abierto un pull request. Revísalo en la pestaña Pull requests.')
          }
        >
          Ana abre un pull request
        </button>
      </div>
    </details>
  );
}
