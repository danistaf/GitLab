import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { lessonById } from '../lessons';
import { CHEATSHEET } from './cheatsheet';
import './CheatSheetPage.css';

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export default function CheatSheetPage() {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const sections = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return CHEATSHEET;
    return CHEATSHEET.map((s) => ({ ...s, items: s.items.filter((i) => normalize(`${i.cmd} ${i.desc} ${s.title}`).includes(q)) })).filter((s) => s.items.length);
  }, [query]);

  const copy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
      setTimeout(() => setCopied((c) => (c === cmd ? null : c)), 1500);
    } catch {
      /* el portapapeles puede no estar disponible */
    }
  };

  return (
    <div className="container cheat">
      <header className="cheat-head">
        <div>
          <h1>Chuleta de comandos</h1>
          <p className="muted">Los comandos de Git que usarás el 95 % del tiempo. Pulsa en un comando para copiarlo, o en la lección para practicarlo.</p>
        </div>
        <div className="cheat-tools">
          <label className="sr-only" htmlFor="cheat-search">
            Buscar comando
          </label>
          <input id="cheat-search" type="search" className="input" placeholder="Buscar: rama, deshacer, push…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            🖨️ Imprimir
          </button>
        </div>
      </header>

      {!query && (
        <nav className="cheat-index" aria-label="Secciones">
          {CHEATSHEET.map((s) => (
            <a key={s.id} href={`#/chuleta`} onClick={(e) => { e.preventDefault(); document.getElementById(`chuleta-${s.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>
              {s.icon} {s.title}
            </a>
          ))}
        </nav>
      )}

      <p className="sr-only" aria-live="polite">
        {copied ? `Copiado: ${copied}` : ''}
      </p>

      {sections.length === 0 ? (
        <p className="muted">No hay comandos que coincidan con «{query}».</p>
      ) : (
        <div className="cheat-grid">
          {sections.map((s) => (
            <section key={s.id} id={`chuleta-${s.id}`} className="cheat-section" aria-labelledby={`h-${s.id}`}>
              <h2 id={`h-${s.id}`}>
                <span aria-hidden="true">{s.icon}</span> {s.title}
              </h2>
              <ul>
                {s.items.map((i) => {
                  const lesson = i.lesson ? lessonById(i.lesson) : undefined;
                  return (
                    <li key={i.cmd}>
                      <button type="button" className={`cheat-cmd ${i.danger ? 'is-danger' : ''}`} onClick={() => copy(i.cmd)} title="Copiar">
                        <code>{i.cmd}</code>
                        <span className="cheat-copy" aria-hidden="true">
                          {copied === i.cmd ? '✔' : '⧉'}
                        </span>
                      </button>
                      <span className="cheat-desc">
                        {i.danger && (
                          <span className="badge badge-warn" title="Puede hacerte perder trabajo">
                            ⚠️ cuidado
                          </span>
                        )}{' '}
                        {i.desc}
                        {lesson && (
                          <>
                            {' '}
                            <Link to={`/leccion/${lesson.id}`} className="cheat-lesson">
                              Lección →
                            </Link>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <aside className="cheat-tip card">
        <strong>¿Atascado?</strong> Escribe <code>git status</code>: casi siempre te dice qué hacer a continuación. En la terminal del laboratorio, <code>help</code> lista todos los comandos y <code>git help comando</code> explica cada uno.{' '}
        <Link to="/laboratorio">Abrir el laboratorio →</Link>
      </aside>
    </div>
  );
}
