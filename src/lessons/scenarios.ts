import { createWorld, ghCommitFiles, ghCreateIssue, ghCreateRepo, run, type World } from '../engine';

export interface Scenario {
  id: string;
  title: string;
  description: string;
  build: () => World;
  panels?: ('graph' | 'areas' | 'github')[];
}

export const WEB_INDEX = '<!DOCTYPE html>\n<html lang="es">\n<head>\n  <title>Mi web</title>\n</head>\n<body>\n  <h1>Hola, mundo</h1>\n</body>\n</html>\n';

/** Repositorio con unos cuantos commits en main. */
export function withHistory(w: World = createWorld({ dir: 'proyecto' })) {
  return run(
    w,
    'git init',
    `echo "# Mi proyecto" > README.md`,
    'git add . && git commit -m "Primer commit"',
    'echo "<h1>Hola</h1>" > index.html',
    'git add . && git commit -m "Añade la portada"',
    'echo "body { margin: 0; }" > estilos.css',
    'git add . && git commit -m "Añade estilos"',
  );
}

export function withDivergedBranches(conflict: boolean) {
  const w = withHistory();
  run(w, 'git switch -c nueva-cabecera');
  run(w, conflict ? 'echo "<h1>Bienvenida</h1>" > index.html' : 'echo "<header>Menú</header>" > cabecera.html', 'git add . && git commit -m "Cambia la cabecera"');
  run(w, 'git switch main');
  run(w, conflict ? 'echo "<h1>Hola a todos</h1>" > index.html' : 'echo "footer { color: gray; }" >> estilos.css', 'git add . && git commit -m "Ajusta la portada"');
  return w;
}

export function withGitHub(push = true) {
  const w = withHistory();
  ghCreateRepo(w, { name: 'proyecto', description: 'Mi primer proyecto en GitHub' });
  if (push) run(w, 'git remote add origin https://github.com/alumno/proyecto.git', 'git push -u origin main');
  return w;
}

export const SCENARIOS: Scenario[] = [
  { id: 'vacio', title: 'Carpeta vacía', description: 'Una carpeta sin nada. Empieza desde git init.', build: () => createWorld({ dir: 'proyecto' }) },
  { id: 'historial', title: 'Proyecto con historial', description: 'Un repositorio con tres commits en main.', build: () => withHistory() },
  { id: 'ramas', title: 'Dos ramas para fusionar', description: 'main y nueva-cabecera han avanzado por separado, sin conflictos.', build: () => withDivergedBranches(false) },
  { id: 'conflicto', title: 'Conflicto preparado', description: 'Las dos ramas cambian la misma línea de index.html. Prueba git merge nueva-cabecera.', build: () => withDivergedBranches(true) },
  {
    id: 'github',
    title: 'Proyecto conectado a GitHub',
    description: 'Repositorio local con origin configurado y main ya subida.',
    build: () => withGitHub(true),
    panels: ['graph', 'areas', 'github'],
  },
  {
    id: 'remoto-adelantado',
    title: 'El remoto va por delante',
    description: 'Ana ha subido cambios a GitHub y tú tienes un commit local sin subir. Prueba git push y verás qué pasa.',
    build: () => {
      const w = withGitHub(true);
      ghCommitFiles(w, 'alumno/proyecto', 'main', { 'contacto.html': '<p>Escríbenos</p>\n' }, 'Añade página de contacto', 'ana');
      run(w, 'echo "<p>Sobre nosotros</p>" > sobre.html', 'git add . && git commit -m "Añade página sobre nosotros"');
      return w;
    },
    panels: ['graph', 'areas', 'github'],
  },
  {
    id: 'proyecto-ajeno',
    title: 'Contribuir a un proyecto ajeno',
    description: 'Ana tiene un repositorio público de recetas con una issue abierta. Haz un fork, clónalo y propón un cambio.',
    build: () => {
      const w = createWorld();
      ghCreateRepo(w, {
        owner: 'ana',
        name: 'recetas',
        description: 'Recetas fáciles para estudiantes',
        files: { 'README.md': '# Recetas\n\nRecetas fáciles y baratas.\n', 'pasta.md': '# Pasta con tomate\n\n- Pasta\n- Tomate\n' },
        message: 'Primeras recetas',
      });
      ghCreateIssue(w, 'ana/recetas', { title: 'Falta una receta de tortilla', body: '¿Alguien se anima?', labels: ['good first issue'], author: 'ana' });
      return w;
    },
    panels: ['graph', 'areas', 'github'],
  },
  {
    id: 'rescate',
    title: 'Rescate: commits perdidos',
    description: 'Alguien hizo git reset --hard y desaparecieron dos commits. Recupéralos con git reflog.',
    build: () => {
      const w = withHistory();
      run(w, 'echo "<p>Contacto</p>" > contacto.html', 'git add . && git commit -m "Añade contacto"', 'echo "<p>Blog</p>" > blog.html', 'git add . && git commit -m "Añade blog"', 'git reset --hard HEAD~2');
      return w;
    },
  },
  {
    id: 'detached',
    title: 'HEAD separado',
    description: 'Estás viendo un commit antiguo y has hecho un commit nuevo sin rama. Sálvalo creando una rama.',
    build: () => {
      const w = withHistory();
      run(w, 'git checkout HEAD~1', 'echo "experimento" > prueba.txt', 'git add . && git commit -m "Experimento"');
      return w;
    },
  },
];
