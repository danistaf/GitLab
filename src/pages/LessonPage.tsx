import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Markdown, Inline } from '../components/Markdown';
import { useWorkspace } from '../components/useWorkspace';
import { WorkspaceView } from '../components/WorkspaceView';
import { lessonById, neighbours, PHASES } from '../lessons';
import { applySolve, challengeWorld, lessonWorld, solveLabel } from '../lessons/runtime';
import type { CheckCtx, Lesson } from '../lessons/types';
import { updateLesson, useProgress } from '../state/progress';
import { useSettings } from '../state/settings';
import NotFound from './NotFound';
import './LessonPage.css';

export default function LessonPage() {
  const { id } = useParams();
  const lesson = id ? lessonById(id) : undefined;
  if (!lesson) return <NotFound />;
  return <LessonView key={lesson.id} lesson={lesson} />;
}

function LessonView({ lesson }: { lesson: Lesson }) {
  const settings = useSettings();
  const progress = useProgress();
  const saved = progress.lessons[lesson.id];
  const phase = PHASES.find((p) => p.id === lesson.phase)!;
  const { prev, next } = neighbours(lesson.id);
  const ctxRef = useRef<CheckCtx>({ commands: [] });
  const chCtxRef = useRef<CheckCtx>({ commands: [] });
  const [tick, setTick] = useState(0);
  const [stepsDone, setStepsDone] = useState(0);
  const [challenge, setChallenge] = useState<'idle' | 'active' | 'done'>('idle');
  const [hints, setHints] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [mobileTab, setMobileTab] = useState<'guia' | 'practica'>('guia');
  const [theoryOpen, setTheoryOpen] = useState(!saved?.done);

  const ws = useWorkspace(() => lessonWorld(lesson), {
    intro: [`Lección: ${lesson.title}`, 'Sigue los pasos de la guía. Puedes escribir help en cualquier momento.'],
    onCommand: (line) => {
      ctxRef.current.commands.push(line);
      if (challenge === 'active') chCtxRef.current.commands.push(line);
      setTick((t) => t + 1);
    },
  });

  // Pasos: se marcan en orden y quedan hechos
  useEffect(() => {
    let n = stepsDone;
    while (n < lesson.steps.length && lesson.steps[n].check(ws.world, ctxRef.current)) n++;
    if (n !== stepsDone) setStepsDone(n);
  }, [ws.world, tick, stepsDone, lesson]);

  const challengeChecks = useMemo(
    () => (lesson.challenge && challenge !== 'idle' ? lesson.challenge.checks.map((c) => c.test(ws.world, chCtxRef.current)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ws.world, tick, challenge, lesson],
  );

  useEffect(() => {
    if (challenge === 'active' && challengeChecks.length && challengeChecks.every(Boolean)) setChallenge('done');
  }, [challengeChecks, challenge]);

  const stepsComplete = stepsDone >= lesson.steps.length;
  const challengeComplete = !lesson.challenge || challenge === 'done' || !!saved?.challenge;
  const [quizOk, setQuizOk] = useState(!!saved?.quiz);
  const done = stepsComplete && challengeComplete && quizOk;

  useEffect(() => {
    const patch: Parameters<typeof updateLesson>[1] = {};
    if (stepsDone > (saved?.steps ?? 0)) patch.steps = stepsDone;
    if (challenge === 'done' && !saved?.challenge) patch.challenge = true;
    if (quizOk && !saved?.quiz) patch.quiz = true;
    if (done && !saved?.done) patch.done = true;
    if (Object.keys(patch).length) updateLesson(lesson.id, patch);
  }, [stepsDone, challenge, quizOk, done, saved, lesson.id]);

  const startChallenge = () => {
    chCtxRef.current = { commands: [] };
    const w = challengeWorld(lesson, ws.world);
    if (w !== ws.world) ws.reset(w, ['Reto: escenario nuevo preparado.', lesson.challenge!.prompt.replace(/\*\*/g, '')]);
    setChallenge('active');
    setHints(0);
    setShowSolution(false);
    setMobileTab('practica');
  };

  const restart = () => {
    ctxRef.current = { commands: [] };
    chCtxRef.current = { commands: [] };
    setStepsDone(0);
    setChallenge('idle');
    setHints(0);
    ws.reset(lessonWorld(lesson), ['Lección reiniciada.']);
  };

  const solveStep = () => {
    const step = lesson.steps[stepsDone];
    if (!step) return;
    const actions = step.solve ?? (step.command ? [step.command] : []);
    for (const a of actions) {
      if (typeof a === 'string') ws.exec(a);
      else {
        const r = applySolve(ws.world, [a], ctxRef.current);
        ws.setWorld(r.world, `Formador: ${a.label}`);
      }
    }
  };

  const solveChallenge = () => {
    if (!lesson.challenge) return;
    for (const a of lesson.challenge.solution) {
      if (typeof a === 'string') ws.exec(a);
      else {
        const r = applySolve(ws.world, [a], chCtxRef.current);
        ws.setWorld(r.world, `Formador: ${a.label}`);
      }
    }
  };

  const insert = (cmd: string) => {
    ws.insertCommand(cmd);
    setMobileTab('practica');
  };

  return (
    <div className="lesson" data-mobile={mobileTab}>
      <div className="lesson-mtabs" role="tablist" aria-label="Vista de la lección">
        <button type="button" role="tab" aria-selected={mobileTab === 'guia'} onClick={() => setMobileTab('guia')}>
          📖 Guía
        </button>
        <button type="button" role="tab" aria-selected={mobileTab === 'practica'} onClick={() => setMobileTab('practica')}>
          ⌨️ Práctica
        </button>
      </div>
      <aside className="lesson-guide" aria-label="Guía de la lección">
        <nav className="lesson-crumbs" aria-label="Ruta">
          <Link to="/ruta">Ruta</Link> <span aria-hidden="true">›</span>{' '}
          <Link to={`/ruta#fase-${phase.id}`}>
            Fase {phase.id} · {phase.title}
          </Link>
        </nav>
        <header className="lesson-head">
          <h1>{lesson.title}</h1>
          <p className="lesson-goal">{lesson.goal}</p>
          <p className="lesson-meta">
            <span className="badge">⏱ {lesson.minutes} min</span>
            {saved?.done && <span className="badge badge-ok">✔ Completada</span>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={restart}>
              ↺ Reiniciar lección
            </button>
          </p>
        </header>

        {settings.trainer && (
          <section className="trainer-box" aria-label="Notas para formadores">
            <h2>🎓 Modo formador</h2>
            <h3>Objetivos</h3>
            <ul>
              {lesson.trainer.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
            <h3>Errores frecuentes</h3>
            <ul>
              {lesson.trainer.mistakes.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
            {lesson.trainer.tips && <p className="trainer-tip">💡 {lesson.trainer.tips}</p>}
            <div className="trainer-actions">
              {!stepsComplete && (
                <button type="button" className="btn btn-sm" onClick={solveStep}>
                  Resolver el paso {stepsDone + 1}
                </button>
              )}
              {!saved?.done && (
                <button type="button" className="btn btn-sm" onClick={() => updateLesson(lesson.id, { steps: lesson.steps.length, challenge: true, quiz: true, done: true })}>
                  Marcar como completada
                </button>
              )}
            </div>
          </section>
        )}

        <section className="lesson-section">
          <button type="button" className="section-toggle" aria-expanded={theoryOpen} onClick={() => setTheoryOpen((o) => !o)}>
            <h2>1 · Teoría</h2>
            <span aria-hidden="true">{theoryOpen ? '−' : '+'}</span>
          </button>
          {theoryOpen && <Markdown text={lesson.theory} onCommand={insert} />}
        </section>

        {lesson.steps.length > 0 && (
          <section className="lesson-section">
            <h2>
              2 · Práctica guiada{' '}
              <span className="badge">
                {Math.min(stepsDone, lesson.steps.length)}/{lesson.steps.length}
              </span>
            </h2>
            <ol className="steps">
              {lesson.steps.map((s, i) => {
                const state = i < stepsDone ? 'done' : i === stepsDone ? 'current' : 'todo';
                return (
                  <li key={i} className={`step step-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
                    <span className="step-mark" aria-hidden="true">
                      {state === 'done' ? '✓' : i + 1}
                    </span>
                    <div className="step-body">
                      <p>
                        <Inline text={s.text} />
                        {state === 'done' && <span className="sr-only"> (hecho)</span>}
                      </p>
                      {s.command && state !== 'todo' && (
                        <button type="button" className="cmd-chip" onClick={() => insert(s.command!)} title="Escribir este comando en la terminal">
                          <code>{s.command}</code>
                          <span>Escribir ↵</span>
                        </button>
                      )}
                      {state === 'done' && s.done && <p className="step-done-text">{s.done}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {stepsComplete && <p className="ok-banner">✔ ¡Práctica guiada completada!</p>}
          </section>
        )}

        {lesson.challenge && (
          <section className="lesson-section challenge">
            <h2>3 · Reto</h2>
            <Markdown text={lesson.challenge.prompt} />
            {challenge === 'idle' && !saved?.challenge && (
              <button type="button" className="btn btn-primary" onClick={startChallenge}>
                {lesson.challenge.setup || lesson.challenge.world ? 'Empezar el reto (escenario nuevo)' : 'Empezar el reto'}
              </button>
            )}
            {challenge === 'idle' && saved?.challenge && (
              <p className="ok-banner">
                ✔ Reto superado.{' '}
                <button type="button" className="btn btn-sm" onClick={startChallenge}>
                  Repetir
                </button>
              </p>
            )}
            {challenge !== 'idle' && (
              <>
                <ul className="checks" aria-live="polite">
                  {lesson.challenge.checks.map((c, i) => (
                    <li key={c.label} className={challengeChecks[i] ? 'ok' : ''}>
                      <span aria-hidden="true">{challengeChecks[i] ? '✅' : '⬜'}</span> {c.label}
                      <span className="sr-only">{challengeChecks[i] ? ': cumplido' : ': pendiente'}</span>
                    </li>
                  ))}
                </ul>
                {challenge === 'done' && <p className="ok-banner">🏆 ¡Reto superado!</p>}
                {challenge === 'active' && (
                  <div className="hint-area">
                    {lesson.challenge.hints.slice(0, hints).map((h, i) => (
                      <p key={i} className="hint">
                        💡 <Inline text={h} />
                      </p>
                    ))}
                    {hints < lesson.challenge.hints.length && (
                      <button type="button" className="btn btn-sm" onClick={() => setHints((h) => h + 1)}>
                        {hints === 0 ? 'Necesito una pista' : 'Otra pista'}
                      </button>
                    )}
                    {settings.trainer && (
                      <span className="trainer-inline">
                        <button type="button" className="btn btn-sm" onClick={() => setShowSolution((s) => !s)}>
                          {showSolution ? 'Ocultar solución' : 'Ver solución'}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={solveChallenge}>
                          Aplicar solución
                        </button>
                      </span>
                    )}
                    {showSolution && (
                      <pre className="solution">{lesson.challenge.solution.map(solveLabel).join('\n')}</pre>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        <section className="lesson-section">
          <h2>{lesson.challenge ? 4 : 3} · Comprueba lo aprendido</h2>
          <Quiz lesson={lesson} solved={quizOk} onSolved={() => setQuizOk(true)} />
        </section>

        {done && (
          <section className="lesson-complete" aria-live="polite">
            <h2>🎉 ¡Lección completada!</h2>
            {next ? (
              <Link to={`/leccion/${next.id}`} className="btn btn-primary">
                Siguiente: {next.title} →
              </Link>
            ) : (
              <Link to="/ruta" className="btn btn-primary">
                Has terminado la ruta. Ver tu progreso →
              </Link>
            )}
          </section>
        )}

        <nav className="lesson-nav" aria-label="Lecciones">
          {prev ? (
            <Link to={`/leccion/${prev.id}`} className="btn btn-ghost btn-sm">
              ← {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link to={`/leccion/${next.id}`} className="btn btn-ghost btn-sm">
              {next.title} →
            </Link>
          )}
        </nav>
      </aside>
      <section className="lesson-ws" aria-label="Espacio de práctica">
        <WorkspaceView ws={ws} panels={lesson.panels ?? (lesson.phase >= 6 ? ['graph', 'areas', 'github'] : ['graph', 'areas'])} />
      </section>
    </div>
  );
}

function Quiz({ lesson, solved, onSolved }: { lesson: Lesson; solved: boolean; onSolved: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => lesson.quiz.map(() => null));
  const [checked, setChecked] = useState(false);
  const allOk = answers.every((a, i) => a === lesson.quiz[i].answer);
  return (
    <form
      className="quiz"
      onSubmit={(e) => {
        e.preventDefault();
        setChecked(true);
        if (allOk) onSolved();
      }}
    >
      {lesson.quiz.map((q, qi) => {
        const name = `${lesson.id}-q${qi}`;
        const isOk = answers[qi] === q.answer;
        return (
          <fieldset key={qi} className={`quiz-q ${checked ? (isOk ? 'ok' : 'ko') : ''}`}>
            <legend>
              {qi + 1}. <Inline text={q.q} />
            </legend>
            {q.options.map((o, oi) => (
              <label key={oi} className="quiz-opt">
                <input
                  type="radio"
                  name={name}
                  checked={answers[qi] === oi}
                  onChange={() => {
                    setAnswers((a) => a.map((x, j) => (j === qi ? oi : x)));
                    setChecked(false);
                  }}
                />{' '}
                <Inline text={o} />
              </label>
            ))}
            {checked && (
              <p className="quiz-feedback" role="status">
                {isOk ? '✔ Correcto. ' : answers[qi] === null ? 'Elige una respuesta. ' : '✖ No es esa. '}
                {isOk && <Inline text={q.explain} />}
              </p>
            )}
          </fieldset>
        );
      })}
      <div className="quiz-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={answers.some((a) => a === null)}>
          Comprobar respuestas
        </button>
        {(solved || (checked && allOk)) && <span className="badge badge-ok">✔ Todo correcto</span>}
      </div>
    </form>
  );
}
