import { Link } from 'react-router-dom';
import { LESSONS, lessonsOfPhase, PHASES } from '../lessons';
import { useProgress } from '../state/progress';
import './RoadmapPage.css';

export default function RoadmapPage() {
  const progress = useProgress();
  const doneCount = LESSONS.filter((l) => progress.lessons[l.id]?.done).length;
  const nextLesson = LESSONS.find((l) => !progress.lessons[l.id]?.done);
  return (
    <div className="container roadmap">
      <header className="roadmap-head">
        <div>
          <h1>Ruta de aprendizaje</h1>
          <p className="muted">
            {PHASES.length} fases, {LESSONS.length} lecciones. Cada lección tiene teoría breve, práctica guiada, un reto y preguntas de comprobación.
          </p>
        </div>
        <div className="roadmap-progress" aria-label={`Progreso: ${doneCount} de ${LESSONS.length} lecciones`}>
          <strong>
            {doneCount}/{LESSONS.length}
          </strong>{' '}
          lecciones
          <div className="progress-bar">
            <span style={{ width: `${(doneCount / LESSONS.length) * 100}%` }} />
          </div>
          {nextLesson && (
            <Link to={`/leccion/${nextLesson.id}`} className="btn btn-primary btn-sm">
              {doneCount ? 'Continuar' : 'Empezar'}: {nextLesson.title}
            </Link>
          )}
        </div>
      </header>
      <ol className="phases">
        {PHASES.map((ph) => {
          const ls = lessonsOfPhase(ph.id);
          const d = ls.filter((l) => progress.lessons[l.id]?.done).length;
          return (
            <li key={ph.id} id={`fase-${ph.id}`} className={`phase ${ls.length && d === ls.length ? 'phase-done' : ''}`}>
              <div className="phase-head">
                <span className="phase-icon" aria-hidden="true">
                  {ph.icon}
                </span>
                <div>
                  <h2>
                    <span className="phase-num">Fase {ph.id}</span> {ph.title}
                  </h2>
                  <p className="muted">{ph.summary}</p>
                </div>
                <span className={`badge ${ls.length && d === ls.length ? 'badge-ok' : ''}`}>
                  {d}/{ls.length}
                </span>
              </div>
              {ls.length > 0 ? (
                <ol className="phase-lessons">
                  {ls.map((l, i) => {
                    const p = progress.lessons[l.id];
                    return (
                      <li key={l.id}>
                        <Link to={`/leccion/${l.id}`} className={`lesson-card ${p?.done ? 'is-done' : p ? 'is-started' : ''}`}>
                          <span className="lc-num" aria-hidden="true">
                            {p?.done ? '✓' : i + 1}
                          </span>
                          <span className="lc-body">
                            <span className="lc-title">{l.title}</span>
                            <span className="lc-goal">{l.goal}</span>
                          </span>
                          <span className="lc-meta">
                            {l.minutes} min
                            {p?.done && <span className="sr-only"> · completada</span>}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="muted">Próximamente.</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
