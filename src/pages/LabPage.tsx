import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { createWorld, run, type World } from '../engine';
import { SCENARIOS } from '../lessons/scenarios';
import { useWorkspace } from '../components/useWorkspace';
import { WorkspaceView } from '../components/WorkspaceView';
import { loadRaw, save } from '../state/storage';
import { useSettings } from '../state/settings';
import { decodeScenario, encodeScenario, type SharedScenario } from '../lessons/share';
import './LabPage.css';

const KEY = 'gitlab.lab.v1';

const INTRO = [
  'Bienvenida al laboratorio libre. Aquí puedes experimentar sin miedo: nada es real.',
  'Escribe help para ver los comandos de la terminal y git help para los de Git.',
];

export function worldFromShared(sh: SharedScenario): World {
  const w = SCENARIOS.find((x) => x.id === sh.scenario)!.build();
  for (const c of sh.cmds) {
    try {
      run(w, c);
    } catch {
      /* los comandos que fallan se ignoran, igual que en la terminal */
    }
  }
  return w;
}

export function LabPage() {
  const [params, setParams] = useSearchParams();
  const shared = params.get('escenario');
  const sharedData = useMemo(() => (shared ? decodeScenario(shared) : null), [shared]);
  const settings = useSettings();
  const [log, setLog] = useState<string[]>(() => loadRaw<{ log: string[] }>(KEY)?.log ?? []);
  const [scenarioId, setScenarioId] = useState<string>(() => loadRaw<{ scenario: string }>(KEY)?.scenario ?? 'vacio');
  const [copied, setCopied] = useState(false);
  const [panels, setPanels] = useState<('graph' | 'areas' | 'github')[]>(['graph', 'areas', 'github']);

  const ws = useWorkspace(
    () => {
      if (sharedData) return worldFromShared(sharedData);
      const saved = loadRaw<{ world: World }>(KEY);
      if (saved?.world?.repos) return saved.world;
      return createWorld({ dir: 'proyecto' });
    },
    {
      intro: sharedData ? ['Has abierto un escenario compartido. Todo lo que hagas aquí es tuyo.', ...INTRO.slice(1)] : INTRO,
      onCommand: (line) => {
        if (!line.startsWith('#')) setLog((l) => [...l, line].slice(-300));
      },
    },
  );

  useEffect(() => {
    if (sharedData) {
      setLog(sharedData.cmds);
      setScenarioId(sharedData.scenario);
      setParams({}, { replace: true });
    }
  }, [sharedData, setParams]);

  useEffect(() => {
    const t = setTimeout(() => save(KEY, { world: ws.world, log, scenario: scenarioId }), 400);
    return () => clearTimeout(t);
  }, [ws.world, log, scenarioId]);

  const load = (id: string) => {
    const sc = SCENARIOS.find((s) => s.id === id)!;
    setScenarioId(id);
    setLog([]);
    if (sc.panels) setPanels(['graph', 'areas', 'github']);
    ws.reset(sc.build(), [`Escenario cargado: ${sc.title}.`, sc.description]);
  };

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/laboratorio?escenario=${encodeScenario(scenarioId, log)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copia este enlace:', url);
    }
  };

  const current = SCENARIOS.find((s) => s.id === scenarioId);

  return (
    <div className="lab">
      <div className="lab-bar">
        <div>
          <h1 className="lab-title">Laboratorio libre</h1>
          <p className="lab-sub muted">{current ? current.description : 'Experimenta con cualquier comando.'}</p>
        </div>
        <div className="lab-actions">
          <label htmlFor="scenario" className="sr-only">
            Escenario
          </label>
          <select id="scenario" value={scenarioId} onChange={(e) => load(e.target.value)}>
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm" onClick={() => load(scenarioId)}>
            ↺ Reiniciar
          </button>
          {settings.trainer && (
            <button type="button" className="btn btn-sm" onClick={share} title="Copia un enlace que reproduce los comandos que has escrito sobre una carpeta vacía">
              {copied ? '✔ Enlace copiado' : '🔗 Compartir escenario'}
            </button>
          )}
        </div>
      </div>
      <div className="lab-ws">
        <WorkspaceView ws={ws} panels={panels} />
      </div>
    </div>
  );
}
