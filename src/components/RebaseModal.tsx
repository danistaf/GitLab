import { useState } from 'react';
import { short, type RebaseAction, type RebaseStep, type World } from '../engine';
import { Modal } from './Modal';

const ACTIONS: { value: RebaseAction; label: string; help: string }[] = [
  { value: 'pick', label: 'pick', help: 'usar el commit tal cual' },
  { value: 'reword', label: 'reword', help: 'usar el commit pero cambiar su mensaje' },
  { value: 'squash', label: 'squash', help: 'unirlo al commit anterior (juntando los mensajes)' },
  { value: 'fixup', label: 'fixup', help: 'unirlo al anterior descartando su mensaje' },
  { value: 'drop', label: 'drop', help: 'eliminar el commit' },
];

interface Props {
  world: World;
  base: string;
  steps: RebaseStep[];
  onConfirm: (steps: RebaseStep[]) => void;
  onClose: () => void;
}

export function RebaseModal({ world, base, steps, onConfirm, onClose }: Props) {
  const [todo, setTodo] = useState(() => steps.map((s) => ({ ...s, message: world.objects[s.id].message.split('\n')[0] })));
  const move = (i: number, d: number) =>
    setTodo((t) => {
      const n = [...t];
      const j = i + d;
      if (j < 0 || j >= n.length) return t;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const firstIsSquash = todo.find((s) => s.action !== 'drop')?.action === 'squash' || todo.find((s) => s.action !== 'drop')?.action === 'fixup';
  const confirm = () =>
    onConfirm(
      todo.map((s) => ({
        action: s.action,
        id: s.id,
        message: s.action === 'reword' && s.message !== world.objects[s.id].message.split('\n')[0] ? s.message : undefined,
      })),
    );
  return (
    <Modal
      title={`Rebase interactivo sobre ${base}`}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={confirm} disabled={firstIsSquash}>
            Empezar el rebase
          </button>
        </>
      }
    >
      <p className="muted">
        Git aplicará estos commits de arriba (el más antiguo) a abajo. Elige qué hacer con cada uno y reordénalos con las flechas.
      </p>
      {todo.length === 0 && <p>No hay commits que reorganizar.</p>}
      <ol className="rebase-list">
        {todo.map((s, i) => (
          <li key={s.id} className={`rebase-row a-${s.action}`}>
            <select
              aria-label={`Acción para el commit ${short(s.id)}`}
              value={s.action}
              onChange={(e) => setTodo((t) => t.map((x, j) => (j === i ? { ...x, action: e.target.value as RebaseAction } : x)))}
            >
              {ACTIONS.map((a) => (
                <option key={a.value} value={a.value} title={a.help}>
                  {a.label} · {a.help}
                </option>
              ))}
            </select>
            <code>{short(s.id)}</code>
            {s.action === 'reword' ? (
              <input
                aria-label="Nuevo mensaje"
                value={s.message}
                onChange={(e) => setTodo((t) => t.map((x, j) => (j === i ? { ...x, message: e.target.value } : x)))}
              />
            ) : (
              <span className="rebase-msg">{world.objects[s.id].message.split('\n')[0]}</span>
            )}
            <span className="rebase-move">
              <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir">
                ↑
              </button>
              <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === todo.length - 1} aria-label="Bajar">
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
      {firstIsSquash && <p className="badge badge-danger">El primer commit no puede ser squash ni fixup: no hay un commit anterior al que unirlo.</p>}
      <style>{`
        .rebase-list { list-style: none; padding: 0; margin: 12px 0; display: grid; gap: 6px; }
        .rebase-row { display: grid; grid-template-columns: minmax(130px, 220px) auto 1fr auto; gap: 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
        .rebase-row.a-drop .rebase-msg { text-decoration: line-through; opacity: .6; }
        .rebase-row.a-squash, .rebase-row.a-fixup { margin-left: 24px; }
        .rebase-move { display: flex; gap: 4px; }
        .rebase-msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        @media (max-width: 600px) { .rebase-row { grid-template-columns: 1fr auto; } }
      `}</style>
    </Modal>
  );
}
