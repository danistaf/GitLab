import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LESSONS, lessonsOfPhase, PHASES } from '../lessons';
import { SCENARIOS } from '../lessons/scenarios';
import { encodeScenario } from '../lessons/share';
import { importProgress, progressStore, resetProgress, useProgress } from '../state/progress';
import { updateSettings, useSettings } from '../state/settings';
import { APP_NAME } from '../config';
import './TrainerPage.css';

function Toggle({ id, label, help, checked, onChange }: { id: string; label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="tr-toggle">
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>
        <strong>{label}</strong>
        <span className="muted">{help}</span>
      </label>
    </div>
  );
}

export default function TrainerPage() {
  const settings = useSettings();
  const progress = useProgress();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const done = LESSONS.filter((l) => progress.lessons[l.id]?.done).length;
  const totalMinutes = LESSONS.reduce((a, l) => a + l.minutes, 0);

  const exportProgress = () => {
    const blob = new Blob([JSON.stringify(progressStore.get(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `progreso-${APP_NAME.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg('Progreso exportado.');
  };

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    try {
      const ok = importProgress(JSON.parse(await f.text()));
      setMsg(ok ? 'Progreso importado correctamente.' : 'El archivo no tiene un formato de progreso válido.');
    } catch {
      setMsg('No se ha podido leer el archivo.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="container trainer">
      <header className="tr-head">
        <h1>Modo formador</h1>
        <p className="muted">
          Herramientas para dar clase con {APP_NAME}: soluciones visibles, notas didácticas por lección, escenarios listos para proyectar y control del progreso.
        </p>
      </header>

      <section className="tr-card" aria-labelledby="tr-ajustes">
        <h2 id="tr-ajustes">Ajustes</h2>
        <div className="tr-toggles">
          <Toggle
            id="t-trainer"
            label="Modo formador"
            help="Muestra en cada lección los objetivos, errores típicos y la solución de los retos. En el laboratorio activa el botón de compartir escenario."
            checked={settings.trainer}
            onChange={(v) => updateSettings({ trainer: v })}
          />
          <Toggle
            id="t-present"
            label="Modo presentación"
            help="Letra más grande en toda la plataforma, pensada para proyectar en clase."
            checked={settings.present}
            onChange={(v) => updateSettings({ present: v })}
          />
          <Toggle
            id="t-motion"
            label="Reducir animaciones"
            help="Desactiva las animaciones del grafo y de la interfaz."
            checked={settings.reduceMotion}
            onChange={(v) => updateSettings({ reduceMotion: v })}
          />
          <Toggle
            id="t-theme"
            label="Tema claro"
            help="Mejor contraste en algunos proyectores."
            checked={settings.theme === 'light'}
            onChange={(v) => updateSettings({ theme: v ? 'light' : 'dark' })}
          />
        </div>
      </section>

      <section className="tr-card" aria-labelledby="tr-progreso">
        <h2 id="tr-progreso">Progreso en este navegador</h2>
        <p>
          <strong>
            {done} de {LESSONS.length}
          </strong>{' '}
          lecciones completadas.
        </p>
        <div className="progress-bar" aria-hidden="true">
          <span style={{ width: `${(done / LESSONS.length) * 100}%` }} />
        </div>
        <p className="muted tr-small">
          El progreso se guarda solo en el navegador de cada alumno (no hay cuentas ni servidor). Para entregarlo o cambiar de ordenador, se exporta como archivo JSON.
        </p>
        <div className="tr-row">
          <button type="button" className="btn btn-sm" onClick={exportProgress}>
            ⬇️ Exportar progreso
          </button>
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>
            ⬆️ Importar progreso
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
          {confirmReset ? (
            <>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  resetProgress();
                  setConfirmReset(false);
                  setMsg('Progreso borrado.');
                }}
              >
                Sí, borrar todo
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmReset(false)}>
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmReset(true)}>
              🗑️ Borrar progreso…
            </button>
          )}
        </div>
        <p className="tr-msg" role="status" aria-live="polite">
          {msg}
        </p>
      </section>

      <section className="tr-card" aria-labelledby="tr-escenarios">
        <h2 id="tr-escenarios">Escenarios para clase</h2>
        <p className="muted tr-small">
          Abren el laboratorio con un repositorio ya preparado. Úsalos para demostraciones en directo o como ejercicios abiertos. En el laboratorio, con el modo formador activo, puedes
          compartir un enlace que reproduce los comandos que hayas escrito.
        </p>
        <ul className="tr-scenarios">
          {SCENARIOS.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{s.title}</strong>
                <span className="muted">{s.description}</span>
              </div>
              <Link className="btn btn-sm" to={`/laboratorio?escenario=${encodeURIComponent(encodeScenario(s.id, []))}`}>
                Abrir
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="tr-card" aria-labelledby="tr-guia">
        <h2 id="tr-guia">Guía didáctica</h2>
        <p className="muted tr-small">
          {LESSONS.length} lecciones, unas {Math.round(totalMinutes / 60)} horas de práctica guiada en total (sin contar explicación ni debate). Cada fase puede ocupar una sesión de clase.
        </p>
        {PHASES.map((ph) => {
          const ls = lessonsOfPhase(ph.id);
          const mins = ls.reduce((a, l) => a + l.minutes, 0);
          return (
            <details key={ph.id} className="tr-phase">
              <summary>
                <span aria-hidden="true">{ph.icon}</span> Fase {ph.id}: {ph.title} <span className="muted">· {ls.length} lecciones · ~{mins} min</span>
              </summary>
              <ol>
                {ls.map((l) => (
                  <li key={l.id}>
                    <Link to={`/leccion/${l.id}`}>{l.title}</Link> <span className="muted">({l.minutes} min)</span>
                    <ul className="tr-notes">
                      {l.trainer.objectives.map((o) => (
                        <li key={o}>🎯 {o}</li>
                      ))}
                      {l.trainer.mistakes.map((m) => (
                        <li key={m}>⚠️ {m}</li>
                      ))}
                      {l.trainer.tips && <li>💡 {l.trainer.tips}</li>}
                    </ul>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      </section>
    </div>
  );
}
