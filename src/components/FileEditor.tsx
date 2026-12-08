import { useMemo, useState } from 'react';
import { Modal } from './Modal';
import './FileEditor.css';

interface Props {
  name: string;
  initial: string;
  isNew: boolean;
  onSave: (content: string) => void;
  onClose: () => void;
}

interface ConflictBlock {
  start: number;
  mid: number;
  end: number;
  ours: string[];
  theirs: string[];
  oursLabel: string;
  theirsLabel: string;
}

export function findConflicts(text: string): ConflictBlock[] {
  const lines = text.split('\n');
  const blocks: ConflictBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('<<<<<<< ')) continue;
    const mid = lines.findIndex((l, j) => j > i && l === '=======');
    const end = lines.findIndex((l, j) => j > mid && l.startsWith('>>>>>>> '));
    if (mid < 0 || end < 0) break;
    blocks.push({
      start: i,
      mid,
      end,
      ours: lines.slice(i + 1, mid),
      theirs: lines.slice(mid + 1, end),
      oursLabel: lines[i].slice(8),
      theirsLabel: lines[end].slice(8),
    });
    i = end;
  }
  return blocks;
}

export function resolveBlock(text: string, index: number, choice: 'ours' | 'theirs' | 'both'): string {
  const lines = text.split('\n');
  const b = findConflicts(text)[index];
  if (!b) return text;
  const keep = choice === 'ours' ? b.ours : choice === 'theirs' ? b.theirs : [...b.ours, ...b.theirs];
  lines.splice(b.start, b.end - b.start + 1, ...keep);
  return lines.join('\n');
}

export function FileEditor({ name, initial, isNew, onSave, onClose }: Props) {
  const [text, setText] = useState(initial.replace(/\n$/, ''));
  const conflicts = useMemo(() => findConflicts(text), [text]);
  const save = () => onSave(text === '' ? '' : text + '\n');
  return (
    <Modal
      title={
        <>
          ✏️ {name} {isNew && <span className="badge badge-ok">nuevo</span>}
        </>
      }
      onClose={onClose}
      wide
      footer={
        <>
          <span className="editor-help muted">Ctrl + Intro para guardar</span>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Guardar archivo
          </button>
        </>
      }
    >
      {conflicts.length > 0 && (
        <div className="conflict-help" role="region" aria-label="Ayuda para resolver conflictos">
          <p>
            <strong>Este archivo tiene {conflicts.length === 1 ? 'un conflicto' : `${conflicts.length} conflictos`}.</strong> Entre{' '}
            <code className="inline-code">&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code> y <code className="inline-code">=======</code> está tu versión (HEAD); entre{' '}
            <code className="inline-code">=======</code> y <code className="inline-code">&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code> la que llega. Elige o edita a mano y
            borra los marcadores.
          </p>
          {conflicts.map((c, i) => (
            <div key={i} className="conflict-block">
              <div className="conflict-cols">
                <div>
                  <span className="clabel ours">Actual · {c.oursLabel}</span>
                  <pre>{c.ours.join('\n') || '(vacío)'}</pre>
                </div>
                <div>
                  <span className="clabel theirs">Entrante · {c.theirsLabel}</span>
                  <pre>{c.theirs.join('\n') || '(vacío)'}</pre>
                </div>
              </div>
              <div className="conflict-actions">
                <button type="button" className="btn btn-sm" onClick={() => setText((t) => resolveBlock(t, i, 'ours'))}>
                  Quedarme con la actual
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setText((t) => resolveBlock(t, i, 'theirs'))}>
                  Quedarme con la entrante
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setText((t) => resolveBlock(t, i, 'both'))}>
                  Quedarme con ambas
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <label htmlFor="file-editor" className="sr-only">
        Contenido de {name}
      </label>
      <textarea
        id="file-editor"
        className="editor-area"
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        rows={Math.min(22, Math.max(8, text.split('\n').length + 2))}
      />
    </Modal>
  );
}
