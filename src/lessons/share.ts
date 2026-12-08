import { SCENARIOS } from './scenarios';

/** Escenarios del laboratorio compartidos por enlace: escenario de partida + comandos. */
export interface SharedScenario {
  scenario: string;
  cmds: string[];
}

export function encodeScenario(scenario: string, cmds: string[]) {
  return btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, scenario, cmds }))));
}

export function decodeScenario(s: string): SharedScenario | null {
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(s))));
    if (!Array.isArray(data.cmds)) return null;
    return {
      scenario: SCENARIOS.some((x) => x.id === data.scenario) ? data.scenario : 'vacio',
      cmds: data.cmds.filter((c: unknown) => typeof c === 'string').slice(0, 500),
    };
  } catch {
    return null;
  }
}
