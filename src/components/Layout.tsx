import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { APP_NAME } from '../config';
import { updateSettings, useSettings } from '../state/settings';
import { Logo } from './Logo';
import './Layout.css';

const YEAR = new Date().getFullYear();

export function Layout() {
  const s = useSettings();
  const loc = useLocation();
  const fullBleed = loc.pathname.startsWith('/leccion') || loc.pathname.startsWith('/laboratorio');
  useEffect(() => {
    if (!loc.hash) window.scrollTo(0, 0);
  }, [loc.pathname, loc.hash]);
  return (
    <>
      <a href="#contenido" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus(); }}>
        Saltar al contenido
      </a>
      <header className="site-header">
        <div className="header-inner">
          <NavLink to="/" className="brand" aria-label={`${APP_NAME}, inicio`}>
            <Logo />
            <span className="brand-name">{APP_NAME}</span>
            {s.trainer && <span className="badge badge-accent">Formador</span>}
          </NavLink>
          <nav aria-label="Principal" className="main-nav">
            <NavLink to="/ruta">Ruta</NavLink>
            <NavLink to="/laboratorio">Laboratorio</NavLink>
            <NavLink to="/chuleta">Chuleta</NavLink>
            <NavLink to="/formador">Formador</NavLink>
          </nav>
          <div className="header-tools">
            <button
              type="button"
              className="icon-btn"
              onClick={() => updateSettings({ theme: s.theme === 'dark' ? 'light' : 'dark' })}
              aria-label={s.theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={s.theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
            >
              {s.theme === 'dark' ? '☀' : '☾'}
            </button>
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className={fullBleed ? 'main-full' : 'main'}>
        <Outlet />
      </main>
      {!fullBleed && (
        <footer className="site-footer">
          <div className="container">
            <p>
              {APP_NAME} · Un laboratorio para aprender Git y GitHub sin miedo a romper nada. Todo ocurre en tu navegador: no se sube nada real y no necesitas
              cuenta.
            </p>
            <p className="footer-credit">
              Creado por <strong>Daniel Roselló</strong> · © {YEAR}
            </p>
          </div>
        </footer>
      )}
    </>
  );
}
