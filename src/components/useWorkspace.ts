import { useCallback, useRef, useState } from 'react';
import { completions, execute, promptInfo, runInteractiveRebase, writeFile, type ExecResult, type Line, type RebaseStep, type World } from '../engine';
import { promptText, type TermLine } from './Terminal';

export interface Workspace {
  world: World;
  lines: TermLine[];
  history: string[];
  editor: { path: string } | null;
  rebase: { base: string; steps: RebaseStep[] } | null;
  insert: { text: string; nonce: number } | null;
  exec: (line: string) => ExecResult | null;
  setWorld: (w: World, note?: string) => void;
  reset: (w: World, intro?: string[]) => void;
  saveFile: (content: string) => void;
  closeEditor: () => void;
  confirmRebase: (steps: RebaseStep[]) => void;
  closeRebase: () => void;
  insertCommand: (cmd: string) => void;
  complete: (line: string) => string[];
  print: (text: string, kind?: Line['kind']) => void;
}

let lineId = 1;

function toTerm(lines: Line[]): TermLine[] {
  return lines.map((l) => ({ id: lineId++, kind: l.kind, text: l.text }));
}

export function useWorkspace(initial: () => World, opts: { onCommand?: (line: string, r: ExecResult) => void; intro?: string[] } = {}): Workspace {
  const [world, setWorldState] = useState<World>(initial);
  const [lines, setLines] = useState<TermLine[]>(() => toTerm((opts.intro ?? []).map((t) => ({ text: t, kind: 'meta' as const }))));
  const [history, setHistory] = useState<string[]>([]);
  const [editor, setEditor] = useState<{ path: string } | null>(null);
  const [rebase, setRebase] = useState<{ base: string; steps: RebaseStep[] } | null>(null);
  const [insert, setInsert] = useState<{ text: string; nonce: number } | null>(null);
  const worldRef = useRef(world);
  worldRef.current = world;
  const onCommandRef = useRef(opts.onCommand);
  onCommandRef.current = opts.onCommand;

  const apply = useCallback((w: World) => {
    worldRef.current = w;
    setWorldState(w);
  }, []);

  const exec = useCallback(
    (line: string) => {
      const w = worldRef.current;
      const prompt = promptText(promptInfo(w));
      const trimmed = line.trim();
      if (!trimmed) {
        setLines((l) => [...l, { id: lineId++, kind: 'cmd' as const, text: '', prompt }]);
        return null;
      }
      setHistory((h) => (h[h.length - 1] === trimmed ? h : [...h, trimmed]));
      const r = execute(w, trimmed);
      let cleared = false;
      for (const e of r.effects) {
        if (e.type === 'clear') cleared = true;
        if (e.type === 'edit') setEditor({ path: e.path });
        if (e.type === 'rebase-todo') setRebase({ base: e.base, steps: e.steps });
      }
      if (cleared) setLines(toTerm(r.lines));
      else setLines((l) => [...l, { id: lineId++, kind: 'cmd' as const, text: trimmed, prompt }, ...toTerm(r.lines)].slice(-600));
      apply(r.world);
      onCommandRef.current?.(trimmed, r);
      return r;
    },
    [apply],
  );

  const print = useCallback((text: string, kind: Line['kind'] = 'meta') => {
    setLines((l) => [...l, ...toTerm(text.split('\n').map((t) => ({ text: t, kind })))]);
  }, []);

  const setWorld = useCallback(
    (w: World, note?: string) => {
      apply(w);
      if (note) print(note, 'hint');
    },
    [apply, print],
  );

  const reset = useCallback(
    (w: World, intro: string[] = []) => {
      apply(w);
      setLines(toTerm(intro.map((t) => ({ text: t, kind: 'meta' as const }))));
      setEditor(null);
      setRebase(null);
    },
    [apply],
  );

  const saveFile = useCallback(
    (content: string) => {
      if (!editor) return;
      const w = writeFile(worldRef.current, editor.path, content);
      apply(w);
      print(`Guardado ${editor.path.replace(w.home, '~')}`, 'ok');
      setEditor(null);
      onCommandRef.current?.(`# edit ${editor.path}`, { world: w, lines: [], effects: [], ok: true });
    },
    [editor, apply, print],
  );

  const confirmRebase = useCallback(
    (steps: RebaseStep[]) => {
      if (!rebase) return;
      const r = runInteractiveRebase(worldRef.current, rebase.base, steps);
      setLines((l) => [...l, ...toTerm(r.lines)]);
      apply(r.world);
      setRebase(null);
      onCommandRef.current?.(`# rebase -i ${rebase.base}`, r);
    },
    [rebase, apply],
  );

  return {
    world,
    lines,
    history,
    editor,
    rebase,
    insert,
    exec,
    setWorld,
    reset,
    saveFile,
    closeEditor: () => setEditor(null),
    confirmRebase,
    closeRebase: () => {
      setRebase(null);
      print('Rebase interactivo cancelado.', 'meta');
    },
    insertCommand: (text: string) => setInsert({ text, nonce: Date.now() }),
    complete: (line: string) => completions(worldRef.current, line),
    print,
  };
}
