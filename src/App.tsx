import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';

const RoadmapPage = lazy(() => import('./pages/RoadmapPage'));
const LessonPage = lazy(() => import('./pages/LessonPage'));
const LabPage = lazy(() => import('./pages/LabPage').then((m) => ({ default: m.LabPage })));
const CheatSheetPage = lazy(() => import('./pages/CheatSheetPage'));
const TrainerPage = lazy(() => import('./pages/TrainerPage'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<p className="container muted" style={{ padding: 24 }}>Cargando…</p>}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="ruta" element={<RoadmapPage />} />
            <Route path="leccion/:id" element={<LessonPage />} />
            <Route path="laboratorio" element={<LabPage />} />
            <Route path="chuleta" element={<CheatSheetPage />} />
            <Route path="formador" element={<TrainerPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
