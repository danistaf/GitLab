import { Link } from 'react-router-dom';
import { APP_NAME } from '../config';
import { LESSONS, PHASES } from '../lessons';
import { useProgress } from '../state/progress';
import './HomePage.css';

const FEATURES = [
  { icon: '⌨️', title: 'Terminal simulada', text: 'Escribe comandos de Git de verdad. Si te equivocas, recibes una pista en español.' },
  { icon: '🌳', title: 'Grafo en tiempo real', text: 'Cada commit, rama, fusión o rebase se dibuja y se anima al instante.' },
  { icon: '🗂️', title: 'Las tres áreas a la vista', text: 'Observa cómo los archivos pasan del directorio de trabajo al staging y al repositorio.' },
  { icon: '☁️', title: 'GitHub simulado', text: 'Crea repositorios, haz push, abre pull requests, revisa código y gestiona issues sin cuenta.' },
  { icon: '🏆', title: 'Retos que se comprueban solos', text: 'Cada lección acaba con un reto práctico y preguntas para asegurar lo aprendido.' },
  { icon: '🎓', title: 'Modo formador', text: 'Soluciones, notas didácticas, escenarios preparados y enlaces para compartir con tu grupo.' },
];

export function HomePage() {
  const progress = useProgress();
  const done = LESSONS.filter((l) => progress.lessons[l.id]?.done).length;
  const next = LESSONS.find((l) => !progress.lessons[l.id]?.done) ?? LESSONS[0];
  return (
    <div className="home">
      <section className="hero">
        <div className="container hero-inner">
          <div className="hero-text">
            <p className="hero-kicker">Aprende. Experimenta. Colabora.</p>
            <h1>
              Aprende <span className="hl">Git</span> y <span className="hl">GitHub</span> rompiendo cosas sin miedo
            </h1>
            <p className="hero-sub">
              {APP_NAME} es un laboratorio interactivo: escribes comandos en una terminal simulada y ves en directo cómo cambian el grafo de commits, las
              ramas, el staging y el repositorio remoto. Sin vídeos, sin instalar nada, sin cuenta.
            </p>
            <div className="hero-cta">
              <Link to={`/leccion/${next.id}`} className="btn btn-primary">
                {done ? 'Continuar donde lo dejé' : 'Empezar la primera lección'}
              </Link>
              <Link to="/laboratorio" className="btn">
                Abrir el laboratorio libre
              </Link>
            </div>
            {done > 0 && (
              <div className="hero-progress">
                <span>
                  {done} de {LESSONS.length} lecciones completadas
                </span>
                <div className="progress-bar">
                  <span style={{ width: `${(done / LESSONS.length) * 100}%` }} />
                </div>
              </div>
            )}
          </div>
          <HeroDemo />
        </div>
      </section>

      <section className="container features" aria-labelledby="features-title">
        <h2 id="features-title">Todo lo que necesitas para entender Git de verdad</h2>
        <ul className="feature-grid">
          {FEATURES.map((f) => (
            <li key={f.title} className="feature">
              <span className="feature-icon" aria-hidden="true">
                {f.icon}
              </span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="container path" aria-labelledby="path-title">
        <div className="path-head">
          <h2 id="path-title">De cero a avanzado en {PHASES.length} fases</h2>
          <Link to="/ruta" className="btn btn-sm">
            Ver la ruta completa →
          </Link>
        </div>
        <ol className="path-list">
          {PHASES.map((p) => (
            <li key={p.id}>
              <Link to={`/ruta#fase-${p.id}`} className="path-item">
                <span className="path-icon" aria-hidden="true">
                  {p.icon}
                </span>
                <span>
                  <strong>
                    {p.id}. {p.title}
                  </strong>
                  <small>{p.summary}</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/** Pequeña demostración estática del aspecto de la app. */
function HeroDemo() {
  return (
    <div className="hero-demo" aria-hidden="true">
      <div className="demo-term">
        <div className="demo-bar">
          <i />
          <i />
          <i />
        </div>
        <pre>
          <span className="p">$</span> git switch -c nueva-portada{'\n'}
          <span className="o">Switched to a new branch &apos;nueva-portada&apos;</span>
          {'\n'}
          <span className="p">$</span> git commit -am &quot;Rediseña la portada&quot;{'\n'}
          <span className="g">[nueva-portada 3f9c2a1] Rediseña la portada</span>
          {'\n'}
          <span className="p">$</span> git switch main{'\n'}
          <span className="p">$</span> git merge nueva-portada{'\n'}
          <span className="o">Merge made by the &apos;ort&apos; strategy.</span>
          {'\n'}
          <span className="p">$</span> <span className="cursor">▌</span>
        </pre>
      </div>
      <svg className="demo-graph" viewBox="0 0 220 230" width="220" height="230">
        <path d="M40 205 L40 40" stroke="#ff6a3d" strokeWidth="4" fill="none" />
        <path d="M40 160 C40 140 110 145 110 125 L110 80 C110 60 40 62 40 42" stroke="#34d399" strokeWidth="4" fill="none" />
        <circle cx="40" cy="205" r="11" fill="#ff6a3d" />
        <circle cx="40" cy="160" r="11" fill="#ff6a3d" />
        <circle cx="40" cy="105" r="11" fill="#ff6a3d" />
        <circle cx="110" cy="125" r="11" fill="#34d399" />
        <circle cx="110" cy="80" r="11" fill="#34d399" />
        <circle cx="40" cy="40" r="12" fill="#ff6a3d" stroke="#fff" strokeWidth="3" />
        <rect x="62" y="27" width="112" height="26" rx="13" fill="#ff6a3d" />
        <text x="74" y="45" fontFamily="monospace" fontSize="13" fill="#1a0d07" fontWeight="700">
          HEAD → main
        </text>
        <rect x="128" y="67" width="86" height="26" rx="13" fill="rgba(52,211,153,.15)" stroke="#34d399" />
        <text x="138" y="85" fontFamily="monospace" fontSize="12" fill="#34d399">
          portada
        </text>
      </svg>
    </div>
  );
}
