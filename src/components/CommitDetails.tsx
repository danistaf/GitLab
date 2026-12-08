import { diffLines, gitDate, short, splitLines, type World } from '../engine';

export function CommitDetails({ world, id, onClose, onUse }: { world: World; id: string; onClose: () => void; onUse?: (hash: string) => void }) {
  const c = world.objects[id];
  if (!c) return null;
  const before = c.parents[0] ? world.objects[c.parents[0]].tree : {};
  const files = [...new Set([...Object.keys(before), ...Object.keys(c.tree)])]
    .filter((p) => before[p] !== c.tree[p])
    .sort()
    .map((p) => {
      let add = 0;
      let del = 0;
      for (const op of diffLines(splitLines(before[p]), splitLines(c.tree[p]))) {
        if (op.type === '+') add++;
        if (op.type === '-') del++;
      }
      return { p, add, del, kind: !(p in before) ? 'nuevo' : !(p in c.tree) ? 'borrado' : 'modificado' };
    });
  return (
    <div className="commit-details" role="region" aria-label={`Detalles del commit ${short(id)}`}>
      <div className="cd-head">
        <code className="cd-hash" title={id}>
          {short(id)}
        </code>
        <span className="cd-actions">
          {onUse && (
            <button type="button" className="btn btn-sm" onClick={() => onUse(short(id))}>
              Usar hash
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar detalles">
            ✕
          </button>
        </span>
      </div>
      <p className="cd-msg">{c.message}</p>
      <p className="cd-meta">
        {c.author} · {gitDate(c.time).replace(' +0100', '')}
        {c.parents.length > 1 && <> · fusión de {c.parents.map(short).join(' + ')}</>}
        {c.parents.length === 0 && <> · primer commit</>}
      </p>
      {files.length > 0 && (
        <ul className="cd-files">
          {files.map((f) => (
            <li key={f.p}>
              <code>{f.p}</code> <span className="muted">({f.kind})</span> <span className="cd-add">+{f.add}</span> <span className="cd-del">−{f.del}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
