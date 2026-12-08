import { headId, reachable, type GhRepo, type Repo, type World } from '../engine';

export interface GraphRef {
  name: string;
  kind: 'branch' | 'remote' | 'tag';
  target: string;
}

export interface GraphModel {
  commits: string[];
  refs: GraphRef[];
  head: { target: string | null; branch: string | null; detached: boolean } | null;
  ghosts: Set<string>;
  stash: string[];
}

export function localModel(world: World, repo: Repo): GraphModel {
  const refs: GraphRef[] = [
    ...Object.entries(repo.branches).map(([name, target]) => ({ name, kind: 'branch' as const, target })),
    ...Object.entries(repo.remoteBranches).map(([name, target]) => ({ name, kind: 'remote' as const, target })),
    ...Object.values(repo.tags).map((t) => ({ name: t.name, kind: 'tag' as const, target: t.target })),
  ];
  const h = headId(repo);
  const live = reachable(world, [h, ...refs.map((r) => r.target), ...repo.stash.map((s) => s.base)]);
  const ghostTips = repo.reflog.slice(0, 40).map((r) => r.id).filter((id) => !live.has(id));
  const all = reachable(world, [...live, ...ghostTips]);
  const ghosts = new Set([...all].filter((x) => !live.has(x)));
  return {
    commits: [...all],
    refs,
    head: {
      target: h,
      branch: repo.head.kind === 'branch' ? repo.head.name : null,
      detached: repo.head.kind === 'detached',
    },
    ghosts,
    stash: repo.stash.map((s) => s.base),
  };
}

export function ghModel(world: World, gh: GhRepo): GraphModel {
  const refs: GraphRef[] = [
    ...Object.entries(gh.branches).map(([name, target]) => ({ name, kind: 'branch' as const, target })),
    ...Object.entries(gh.tags).map(([name, target]) => ({ name, kind: 'tag' as const, target })),
  ];
  return {
    commits: [...reachable(world, refs.map((r) => r.target))],
    refs,
    head: null,
    ghosts: new Set(),
    stash: [],
  };
}

export const LANE_COLORS = ['#ff6a3d', '#34d399', '#60a5fa', '#c084fc', '#fbbf24', '#f472b6', '#22d3ee', '#a3e635'];

export interface NodeLayout {
  id: string;
  row: number;
  lane: number;
  color: string;
}

export interface EdgeLayout {
  key: string;
  from: string;
  to: string;
  color: string;
  ghost: boolean;
}

export function layoutGraph(world: World, model: GraphModel) {
  const set = new Set(model.commits);
  const rows = [...set].sort((a, b) => world.objects[b].time - world.objects[a].time || (a < b ? -1 : 1));
  const rowOf = new Map(rows.map((id, i) => [id, i]));
  const lane = new Map<string, number>();
  let next = 0;
  const assign = (tip: string | null | undefined) => {
    let c: string | undefined = tip ?? undefined;
    let L = -1;
    while (c && set.has(c) && !lane.has(c)) {
      if (L < 0) L = next++;
      lane.set(c, L);
      c = world.objects[c].parents[0];
    }
  };
  const branchOrder = (r: GraphRef) => {
    if (r.kind === 'branch' && (r.name === 'main' || r.name === 'master')) return 0;
    if (r.kind === 'remote' && /\/(main|master)$/.test(r.name)) return 1;
    if (r.kind === 'branch') return 2;
    if (r.kind === 'remote') return 3;
    return 4;
  };
  const tips = [...model.refs].sort((a, b) => branchOrder(a) - branchOrder(b) || world.objects[a.target].time - world.objects[b.target].time);
  for (const r of tips) assign(r.target);
  if (model.head?.detached) assign(model.head.target);
  for (const id of rows) if (!lane.has(id)) assign(id);

  // Compacta los carriles que no se solapan en el tiempo
  const spans = new Map<number, [number, number]>();
  for (const id of rows) {
    const L = lane.get(id)!;
    const r = rowOf.get(id)!;
    const p = world.objects[id].parents[0];
    const pr = p && rowOf.has(p) ? rowOf.get(p)! : r;
    const s = spans.get(L) ?? [r, pr];
    spans.set(L, [Math.min(s[0], r), Math.max(s[1], pr)]);
  }
  const packed = new Map<number, number>();
  const occupied: [number, number][][] = [];
  for (const L of [...spans.keys()].sort((a, b) => a - b)) {
    const [a, b] = spans.get(L)!;
    let target = 0;
    while (occupied[target]?.some(([x, y]) => a <= y && x <= b)) target++;
    (occupied[target] ??= []).push([a, b]);
    packed.set(L, target);
  }
  const nodes: NodeLayout[] = rows.map((id) => {
    const l = packed.get(lane.get(id)!) ?? 0;
    return { id, row: rowOf.get(id)!, lane: l, color: LANE_COLORS[l % LANE_COLORS.length] };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: EdgeLayout[] = [];
  for (const n of nodes) {
    world.objects[n.id].parents.forEach((p, i) => {
      if (!byId.has(p)) return;
      edges.push({ key: `${n.id}-${p}`, from: n.id, to: p, color: i === 0 ? n.color : byId.get(p)!.color, ghost: model.ghosts.has(n.id) });
    });
  }
  const lanes = Math.max(1, ...nodes.map((n) => n.lane + 1));
  return { nodes, edges, byId, lanes };
}
