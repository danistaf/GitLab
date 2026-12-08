import { createWorld, execute, type World } from '..';

/** Ejecuta comandos en cadena y devuelve el mundo final y la salida de cada uno. */
export function sim(w: World = createWorld({ dir: 'proyecto' })) {
  let world = w;
  const api = {
    get world() {
      return world;
    },
    run(line: string) {
      const r = execute(world, line);
      world = r.world;
      return { ...r, text: r.lines.map((l) => l.text).join('\n') };
    },
    ok(...lines: string[]) {
      let last = '';
      for (const line of lines) {
        const r = api.run(line);
        if (!r.ok) throw new Error(`Falló «${line}»:\n${r.text}`);
        last = r.text;
      }
      return last;
    },
    fails(line: string) {
      const r = api.run(line);
      if (r.ok) throw new Error(`Se esperaba fallo en «${line}» pero salió:\n${r.text}`);
      return r.text;
    },
    repo() {
      return world.repos[world.cwd] ?? Object.values(world.repos).find((r) => world.cwd.startsWith(r.root))!;
    },
  };
  return api;
}
