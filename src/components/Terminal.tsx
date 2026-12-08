import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { LineKind } from '../engine';
import './Terminal.css';

export interface TermLine {
  id: number;
  kind: LineKind;
  text: string;
  prompt?: string;
}

export interface PromptParts {
  path: string;
  branch: string | null;
  state: string;
}

interface Props {
  lines: TermLine[];
  prompt: PromptParts;
  onRun: (line: string) => void;
  complete: (line: string) => string[];
  /** texto que se quiere insertar en la entrada (cambia `nonce` para repetir) */
  insert?: { text: string; nonce: number } | null;
  history: string[];
  autoFocus?: boolean;
}

export function promptText(p: PromptParts) {
  return `alumno ${p.path}${p.branch ? ` (${p.branch}${p.state ? '|' + p.state : ''})` : ''} $`;
}

export function Terminal({ lines, prompt, onRun, complete, insert, history, autoFocus }: Props) {
  const [value, setValue] = useState('');
  const [hIndex, setHIndex] = useState<number | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (insert) {
      setValue(insert.text);
      inputRef.current?.focus();
    }
  }, [insert]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const submit = () => {
    const line = value;
    setValue('');
    setHIndex(null);
    setSuggest([]);
    onRun(line);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp') {
      if (!history.length) return;
      e.preventDefault();
      const idx = hIndex === null ? history.length - 1 : Math.max(0, hIndex - 1);
      setHIndex(idx);
      setValue(history[idx]);
    } else if (e.key === 'ArrowDown') {
      if (hIndex === null) return;
      e.preventDefault();
      const idx = hIndex + 1;
      if (idx >= history.length) {
        setHIndex(null);
        setValue('');
      } else {
        setHIndex(idx);
        setValue(history[idx]);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const opts = complete(value);
      if (opts.length === 1) {
        const parts = value.split(/\s+/);
        parts[parts.length - 1] = opts[0];
        setValue(parts.join(' ') + (opts[0].endsWith('/') ? '' : ' '));
        setSuggest([]);
      } else if (opts.length > 1) {
        // completa el prefijo común
        const parts = value.split(/\s+/);
        let prefix = opts[0];
        for (const o of opts) while (!o.startsWith(prefix)) prefix = prefix.slice(0, -1);
        parts[parts.length - 1] = prefix;
        setValue(parts.join(' '));
        setSuggest(opts.slice(0, 12));
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      onRun('clear');
    } else if (suggest.length) setSuggest([]);
  };

  return (
    <div className="term" onClick={() => window.getSelection()?.isCollapsed && inputRef.current?.focus({ preventScroll: true })}>
      <div className="term-bar" aria-hidden="true">
        <span className="dot r" />
        <span className="dot y" />
        <span className="dot g" />
        <span className="term-title">terminal · {prompt.path}</span>
      </div>
      <div className="term-scroll" ref={scrollRef} role="log" aria-live="polite" aria-label="Salida de la terminal">
        {lines.map((l) =>
          l.kind === 'cmd' ? (
            <div key={l.id} className="tl tl-cmd">
              <span className="tp">{l.prompt}</span> {l.text}
            </div>
          ) : (
            <div key={l.id} className={`tl tl-${l.kind}`}>
              {l.text || ' '}
            </div>
          ),
        )}
        <div className="term-input-row">
          <label htmlFor="term-input" className="tp">
            <span className="tp-user">alumno</span> <span className="tp-path">{prompt.path}</span>
            {prompt.branch && (
              <span className="tp-branch">
                {' '}
                ({prompt.branch}
                {prompt.state && <span className="tp-state">|{prompt.state}</span>})
              </span>
            )}{' '}
            $<span className="sr-only">: escribe un comando y pulsa Intro</span>
          </label>
          <input
            id="term-input"
            ref={inputRef}
            className="term-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onKey}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
          />
        </div>
        {suggest.length > 0 && <div className="tl tl-meta">{suggest.join('   ')}</div>}
      </div>
      <div className="term-mobile-bar">
        <button type="button" className="btn btn-sm" onClick={submit} aria-label="Ejecutar comando">
          Ejecutar ⏎
        </button>
      </div>
    </div>
  );
}
