import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="container" style={{ padding: '64px 0' }}>
      <h1>404 · Esta página no existe</h1>
      <p className="muted">Quizá hiciste un checkout de una rama que no existe 😉</p>
      <Link to="/" className="btn btn-primary">
        Volver al inicio
      </Link>
    </div>
  );
}
