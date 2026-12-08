export type DiffOp = { type: '=' | '-' | '+'; line: string };

export function splitLines(s: string | undefined): string[] {
  if (!s) return [];
  return s.replace(/\n$/, '').split('\n');
}

export function joinLines(lines: string[]): string {
  return lines.length ? lines.join('\n') + '\n' : '';
}

/** Diferencia línea a línea basada en la subsecuencia común más larga. */
export function diffLines(a: string[], b: string[]): DiffOp[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: '=', line: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ type: '-', line: a[i++] });
    else ops.push({ type: '+', line: b[j++] });
  }
  while (i < n) ops.push({ type: '-', line: a[i++] });
  while (j < m) ops.push({ type: '+', line: b[j++] });
  return ops;
}

export function diffStats(a: string | undefined, b: string | undefined) {
  let added = 0;
  let removed = 0;
  for (const op of diffLines(splitLines(a), splitLines(b))) {
    if (op.type === '+') added++;
    else if (op.type === '-') removed++;
  }
  return { added, removed };
}

export interface HunkLine {
  type: ' ' | '-' | '+';
  text: string;
}
export interface Hunk {
  header: string;
  lines: HunkLine[];
}

/** Agrupa una diferencia en bloques con 3 líneas de contexto, como `git diff`. */
export function unifiedHunks(a: string | undefined, b: string | undefined, context = 3): Hunk[] {
  const ops = diffLines(splitLines(a), splitLines(b));
  const rows = [] as { op: DiffOp; oldNo: number; newNo: number }[];
  let o = 0;
  let n = 0;
  for (const op of ops) {
    if (op.type === '=') {
      o++;
      n++;
    } else if (op.type === '-') o++;
    else n++;
    rows.push({ op, oldNo: o, newNo: n });
  }
  const changes = rows.map((r, i) => (r.op.type !== '=' ? i : -1)).filter((i) => i >= 0);
  if (!changes.length) return [];
  const groups: [number, number][] = [];
  let gs = Math.max(0, changes[0] - context);
  let ge = Math.min(rows.length - 1, changes[0] + context);
  for (const c of changes.slice(1)) {
    if (c - context <= ge + 1) ge = Math.min(rows.length - 1, c + context);
    else {
      groups.push([gs, ge]);
      gs = Math.max(0, c - context);
      ge = Math.min(rows.length - 1, c + context);
    }
  }
  groups.push([gs, ge]);
  return groups.map(([s, e]) => {
    const slice = rows.slice(s, e + 1);
    let oldStart = 0;
    let newStart = 0;
    let oldLen = 0;
    let newLen = 0;
    const lines: HunkLine[] = [];
    for (const r of slice) {
      if (r.op.type !== '+') {
        oldLen++;
        if (!oldStart) oldStart = r.oldNo;
      }
      if (r.op.type !== '-') {
        newLen++;
        if (!newStart) newStart = r.newNo;
      }
      lines.push({ type: r.op.type === '=' ? ' ' : r.op.type, text: r.op.line });
    }
    if (!oldStart) oldStart = slice[0].oldNo;
    if (!newStart) newStart = slice[0].newNo;
    const fmt = (start: number, len: number) => (len === 1 ? `${start}` : `${len === 0 ? start : start},${len}`);
    return { header: `@@ -${fmt(oldStart, oldLen)} +${fmt(newStart, newLen)} @@`, lines };
  });
}

/* ---------------- Fusión a tres bandas ---------------- */

interface EditHunk {
  start: number;
  end: number;
  lines: string[];
}

function editHunks(base: string[], other: string[]): EditHunk[] {
  const hunks: EditHunk[] = [];
  let k = 0;
  let cur: EditHunk | null = null;
  for (const op of diffLines(base, other)) {
    if (op.type === '=') {
      if (cur) hunks.push(cur);
      cur = null;
      k++;
    } else {
      if (!cur) cur = { start: k, end: k, lines: [] };
      if (op.type === '-') {
        k++;
        cur.end = k;
      } else cur.lines.push(op.line);
    }
  }
  if (cur) hunks.push(cur);
  return hunks;
}

function applyRegion(base: string[], s: number, e: number, hunks: EditHunk[]): string[] {
  const out: string[] = [];
  let k = s;
  for (const h of hunks) {
    out.push(...base.slice(k, h.start), ...h.lines);
    k = h.end;
  }
  out.push(...base.slice(k, e));
  return out;
}

export interface MergeResult {
  text: string;
  conflict: boolean;
}

export function merge3(
  base: string | undefined,
  ours: string,
  theirs: string,
  oursLabel: string,
  theirsLabel: string,
): MergeResult {
  const b = splitLines(base);
  const hO = editHunks(b, splitLines(ours)).map((h) => ({ ...h, side: 'o' as const }));
  const hT = editHunks(b, splitLines(theirs)).map((h) => ({ ...h, side: 't' as const }));
  const all = [...hO, ...hT].sort((x, y) => x.start - y.start || x.end - y.end);
  const out: string[] = [];
  let pos = 0;
  let conflict = false;
  let i = 0;
  while (i < all.length) {
    const cluster = [all[i]];
    let s = all[i].start;
    let e = all[i].end;
    i++;
    while (i < all.length && all[i].start <= e) {
      cluster.push(all[i]);
      e = Math.max(e, all[i].end);
      s = Math.min(s, all[i].start);
      i++;
    }
    out.push(...b.slice(pos, s));
    const os = cluster.filter((h) => h.side === 'o');
    const ts = cluster.filter((h) => h.side === 't');
    const oRegion = applyRegion(b, s, e, os);
    const tRegion = applyRegion(b, s, e, ts);
    if (!os.length) out.push(...tRegion);
    else if (!ts.length) out.push(...oRegion);
    else if (oRegion.join('\n') === tRegion.join('\n')) out.push(...oRegion);
    else {
      conflict = true;
      out.push(`<<<<<<< ${oursLabel}`, ...oRegion, '=======', ...tRegion, `>>>>>>> ${theirsLabel}`);
    }
    pos = e;
  }
  out.push(...b.slice(pos));
  return { text: joinLines(out), conflict };
}

export function hasConflictMarkers(text: string | undefined): boolean {
  return !!text && /^<<<<<<< /m.test(text) && /^>>>>>>> /m.test(text);
}
