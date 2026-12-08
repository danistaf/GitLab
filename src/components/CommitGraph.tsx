import { useId, useMemo, useState } from 'react';
import { short, type World } from '../engine';
import { layoutGraph, type GraphModel } from './graphModel';
import './CommitGraph.css';

const ROW = 46;
const LANE = 30;
const PAD_X = 22;
const PAD_Y = 26;
const R = 10;
const CH = 7.3;

interface Props {
  world: World;
  model: GraphModel;
  title: string;
  selected?: string | null;
  onSelect?: (id: string) => void;
  emptyText?: string;
  compact?: boolean;
}

interface Pill {
  text: string;
  cls: string;
  title: string;
}

export function CommitGraph({ world, model, title, selected, onSelect, emptyText, compact }: Props) {
  const { nodes, edges, byId, lanes } = useMemo(() => layoutGraph(world, model), [world, model]);
  const [asText, setAsText] = useState(false);
  const titleId = useId();
  const descId = useId();

  const pillsFor = useMemo(() => {
    const map = new Map<string, Pill[]>();
    const add = (id: string, p: Pill) => (map.get(id) ?? map.set(id, []).get(id)!).push(p);
    const h = model.head;
    if (h?.detached && h.target) add(h.target, { text: 'HEAD', cls: 'pill-head-detached', title: 'HEAD separado: apunta directamente a un commit' });
    for (const r of model.refs) {
      if (r.kind === 'branch') {
        const isHead = h && !h.detached && h.branch === r.name;
        add(r.target, {
          text: isHead ? `HEAD → ${r.name}` : r.name,
          cls: isHead ? 'pill-head' : 'pill-branch',
          title: isHead ? `Rama actual: ${r.name}` : `Rama ${r.name}`,
        });
      }
    }
    for (const r of model.refs) if (r.kind === 'remote') add(r.target, { text: r.name, cls: 'pill-remote', title: `Rama remota ${r.name} (último estado conocido del remoto)` });
    for (const r of model.refs) if (r.kind === 'tag') add(r.target, { text: `🏷 ${r.name}`, cls: 'pill-tag', title: `Etiqueta ${r.name}` });
    model.stash.forEach((s, i) => add(s, { text: `stash@{${i}}`, cls: 'pill-stash', title: 'Cambios guardados con git stash sobre este commit' }));
    return map;
  }, [model]);

  const summary = useMemo(() => {
    if (!nodes.length) return 'Sin commits.';
    const h = model.head;
    const headTxt = h ? (h.detached ? `HEAD separado en ${short(h.target ?? '')}` : `HEAD apunta a la rama ${h.branch}`) : '';
    const branches = model.refs.filter((r) => r.kind === 'branch').map((r) => `${r.name} en ${short(r.target)}`);
    return `${nodes.length} commits. ${headTxt}. Ramas: ${branches.join(', ') || 'ninguna'}.`;
  }, [nodes, model]);

  if (!nodes.length) {
    return (
      <div className="graph-empty">
        <p>{emptyText ?? 'Todavía no hay commits.'}</p>
        {model.head?.branch && (
          <p className="muted">
            HEAD → <code className="inline-code">{model.head.branch}</code> (rama sin commits)
          </p>
        )}
      </div>
    );
  }

  const laneX = (l: number) => PAD_X + l * LANE;
  const rowY = (r: number) => PAD_Y + r * ROW;
  const textX = laneX(lanes - 1) + 26;
  const width = Math.max(
    280,
    ...nodes.map((n) => {
      const pills = pillsFor.get(n.id) ?? [];
      const pillW = pills.reduce((s, p) => s + p.text.length * CH + 20, 0);
      const msg = compact ? 0 : Math.min(world.objects[n.id].message.split('\n')[0].length, 42) * CH + 70;
      return textX + pillW + msg + 20;
    }),
  );
  const height = PAD_Y * 2 + (nodes.length - 1) * ROW;

  const edgePath = (from: string, to: string, i: number) => {
    const a = byId.get(from)!;
    const b = byId.get(to)!;
    const x1 = laneX(a.lane);
    const y1 = rowY(a.row);
    const x2 = laneX(b.lane);
    const y2 = rowY(b.row);
    if (x1 === x2) return `M${x1},${y1} L${x2},${y2}`;
    if (i === 0) return `M${x1},${y1} L${x1},${y2 - ROW} C${x1},${y2 - ROW / 2} ${x2},${y2 - ROW / 2} ${x2},${y2}`;
    return `M${x1},${y1} C${x1},${y1 + ROW / 2} ${x2},${y1 + ROW / 2} ${x2},${y1 + ROW} L${x2},${y2}`;
  };

  return (
    <div className="graph">
      <div className="graph-toolbar">
        <span className="graph-title">{title}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsText((v) => !v)} aria-pressed={asText}>
          {asText ? 'Ver gráfico' : 'Ver como texto'}
        </button>
      </div>
      {asText ? (
        <ol className="graph-text" aria-label={title}>
          {nodes.map((n) => {
            const c = world.objects[n.id];
            return (
              <li key={n.id}>
                <code>{short(n.id)}</code> {c.message.split('\n')[0]}
                {(pillsFor.get(n.id) ?? []).map((p) => (
                  <span key={p.text} className={`pill-inline ${p.cls}`}>
                    {p.text}
                  </span>
                ))}
                {c.parents.length > 1 && <span className="muted"> (fusión de {c.parents.map(short).join(' y ')})</span>}
                {model.ghosts.has(n.id) && <span className="muted"> (solo accesible desde el reflog)</span>}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="graph-scroll">
          <svg width={width} height={height} role={onSelect ? 'group' : 'img'} aria-labelledby={`${titleId} ${descId}`} className="graph-svg">
            <title id={titleId}>{title}</title>
            <desc id={descId}>{summary}</desc>
            <g className="edges">
              {edges.map((e) => {
                const i = world.objects[e.from].parents.indexOf(e.to);
                return <path key={e.key} d={edgePath(e.from, e.to, i)} stroke={e.color} className={`edge ${e.ghost ? 'ghost' : ''}`} />;
              })}
            </g>
            {nodes.map((n) => {
              const c = world.objects[n.id];
              const x = laneX(n.lane);
              const y = rowY(n.row);
              const ghost = model.ghosts.has(n.id);
              const isHead = model.head?.target === n.id;
              const pills = pillsFor.get(n.id) ?? [];
              let px = textX - x;
              return (
                <g
                  key={n.id}
                  className={`node ${ghost ? 'ghost' : ''} ${selected === n.id ? 'selected' : ''}`}
                  style={{ transform: `translate(${x}px, ${y}px)` }}
                  tabIndex={onSelect ? 0 : undefined}
                  role={onSelect ? 'button' : undefined}
                  aria-label={onSelect ? `Commit ${short(n.id)}: ${c.message.split('\n')[0]}${pills.length ? '. ' + pills.map((p) => p.text).join(', ') : ''}` : undefined}
                  onClick={() => onSelect?.(n.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect?.(n.id);
                    }
                  }}
                >
                  <g className="node-pop">
                    {isHead && <circle r={R + 5} className="head-ring" />}
                    <circle r={R} fill={ghost ? 'transparent' : n.color} stroke={n.color} className={`dot ${c.parents.length > 1 ? 'merge' : ''}`} />
                    {c.parents.length > 1 && <circle r={R - 5} className="merge-inner" />}
                  </g>
                  {pills.map((p) => {
                    const w = p.text.length * CH + 14;
                    const el = (
                      <g key={p.text} className={`pill ${p.cls}`} transform={`translate(${px}, -11)`}>
                        <title>{p.title}</title>
                        <rect width={w} height={22} rx={11} />
                        <text x={7} y={15}>
                          {p.text}
                        </text>
                      </g>
                    );
                    px += w + 6;
                    return el;
                  })}
                  {!compact && (
                    <text className="msg" x={px + 4} y={4}>
                      <tspan className="hash">{short(n.id)}</tspan> {truncate(c.message.split('\n')[0], 42)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
