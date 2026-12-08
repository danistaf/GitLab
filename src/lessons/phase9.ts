import { ghConfigurePages, HOME, pagesSite, run, type World } from '../engine';
import { file, remoteBranch, repoOf } from './checks';
import type { Lesson, SolveAction } from './types';
import { WEB_INDEX, withGitHub } from './scenarios';

const P = 'proyecto';
const FULL = 'alumno/proyecto';
const repo = (w: World) => repoOf(w, P);
const PANELS = ['graph', 'areas', 'github'] as const;
const act = (label: string, apply: (w: World) => void): SolveAction => ({ label, apply });

export const TEST_WORKFLOW = `name: Tests
on:
  push:
    branches: [main]
  pull_request:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v6
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
`;

export const DEPLOY_WORKFLOW = `name: Publicar en Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v6
        with:
          node-version: 22
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v4
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/deploy-pages@v4
`;

/** Escribe un archivo como si se hubiera guardado desde el editor. */
function writeAction(rel: string, content: string): SolveAction {
  return act(`Escribir ${rel} en el editor`, (w) => {
    const abs = `${HOME}/${P}/${rel}`;
    let d = abs.slice(0, abs.lastIndexOf('/'));
    while (d.length > HOME.length && !w.dirs.includes(d)) {
      w.dirs.push(d);
      d = d.slice(0, d.lastIndexOf('/'));
    }
    w.files[abs] = content;
  });
}

const lastRun = (w: World) => w.github.repos[FULL]?.runs[0];
const remoteMain = (w: World) => remoteBranch(w, FULL, 'main');

function withWeb(w: World) {
  Object.assign(w, withGitHub(true));
  run(w, 'echo "<!DOCTYPE html><title>Mi web</title><h1>Hola, mundo</h1>" > index.html', 'git commit -am "Portada en HTML completo"', 'git push');
  return w;
}

function withNodeProject(w: World, buggy = false) {
  Object.assign(w, withGitHub(true));
  run(
    w,
    'echo \'{ "name": "mi-web", "scripts": { "test": "vitest run", "build": "vite build" } }\' > package.json',
    `echo "export const suma = (a, b) => a + b;${buggy ? ' // BUG: resta en vez de sumar' : ''}" > suma.js`,
    'git add . && git commit -m "Proyecto con Node"',
    'git push',
  );
  return w;
}

export const PHASE9: Lesson[] = [
  {
    id: 'github-pages',
    phase: 9,
    title: 'Publica tu web con GitHub Pages',
    minutes: 8,
    goal: 'Publicar gratis una web estática directamente desde tu repositorio.',
    setup: withWeb,
    panels: [...PANELS],
    theory: `
**GitHub Pages** publica gratis los archivos HTML, CSS y JS de un repositorio como una web real, en una dirección como:

\`\`\`
https://tu-usuario.github.io/nombre-del-repo/
\`\`\`

Para activarlo: **Settings → Pages → Source: Deploy from a branch**, eliminas la rama (normalmente \`main\`) y la carpeta (\`/\` o \`/docs\`), y guardas. Necesitas un \`index.html\`.

Cada vez que haces **push** a esa rama, la web se actualiza sola en uno o dos minutos.

> 💡 Si el repositorio se llama exactamente \`tu-usuario.github.io\`, la web queda en la raíz: \`https://tu-usuario.github.io/\`.

> ⚠️ Pages publica sitios **estáticos**. Si usas Vite o React, hay que compilar antes (\`npm run build\`): eso se automatiza con GitHub Actions, en las siguientes lecciones.
`,
    steps: [
      {
        text: 'En la pestaña GitHub, abre **Settings → Pages**, elige la rama **main** y la carpeta **/** y guarda.',
        solve: [act('Activar Pages desde main', (w) => ghConfigurePages(w, FULL, { branch: 'main', folder: '/', source: 'branch' }))],
        check: (w) => !!pagesSite(w, FULL),
        done: 'Tu web está publicada. Pulsa «Visitar el sitio» para verla.',
      },
      { text: 'Cambia el saludo de la portada.', command: 'echo "<!DOCTYPE html><title>Mi web</title><h1>¡Mi web ya está en internet!</h1>" > index.html', check: (w) => (file(w, repo(w), 'index.html') ?? '').includes('internet') },
      {
        text: 'Haz commit y push. La web se actualizará sola.',
        command: 'git commit -am "Nuevo saludo" && git push',
        check: (w) => (pagesSite(w, FULL)?.files['index.html'] ?? '').includes('internet'),
        done: 'Mira la vista previa del sitio en Settings → Pages.',
      },
    ],
    challenge: {
      prompt: 'Este repositorio tiene la web dentro de la carpeta **docs/** (y otras cosas en la raíz). Publica en Pages **solo la carpeta docs** de la rama main.',
      setup: (w) => {
        Object.assign(w, withGitHub(false));
        run(w, 'mkdir docs', `echo "<h1>Documentación</h1>" > docs/index.html`, 'git add . && git commit -m "Añade documentación"', 'git remote add origin https://github.com/alumno/proyecto.git');
      },
      checks: [
        { label: 'main está subida a GitHub', test: (w) => !!remoteMain(w) },
        { label: 'Pages publica docs/index.html como portada', test: (w) => pagesSite(w, FULL)?.files['index.html'] === '<h1>Documentación</h1>\n' },
      ],
      hints: ['Primero tienes que hacer push: git push -u origin main.', 'En Settings → Pages elige la carpeta /docs.'],
      solution: ['git push -u origin main', act('Activar Pages desde main /docs', (w) => ghConfigurePages(w, FULL, { branch: 'main', folder: '/docs', source: 'branch' }))],
    },
    quiz: [
      {
        q: '¿Qué tipo de webs publica GitHub Pages?',
        options: ['Cualquier web con base de datos', 'Sitios estáticos: HTML, CSS y JS', 'Solo blogs'],
        answer: 1,
        explain: 'No ejecuta código de servidor (PHP, bases de datos…).',
      },
      {
        q: 'Ya tienes Pages activo desde main. ¿Cómo actualizas la web?',
        options: ['Volviendo a activarlo', 'Haciendo push a main', 'Escribiendo a GitHub'],
        answer: 1,
        explain: 'Cada push vuelve a publicar el sitio.',
      },
    ],
    trainer: {
      objectives: ['Publicar una web estática con Pages.'],
      mistakes: ['No tener index.html en la carpeta publicada.', 'Esperar que Pages compile un proyecto de Vite sin Actions.'],
      tips: 'Que cada alumno publique su portfolio y comparta la URL en clase.',
    },
  },
  {
    id: 'actions-intro',
    phase: 9,
    title: 'GitHub Actions: tu primer workflow',
    minutes: 10,
    goal: 'Ejecutar los tests automáticamente en cada push.',
    setup: (w) => {
      withNodeProject(w);
    },
    panels: [...PANELS],
    theory: `
**GitHub Actions** ejecuta tareas automáticamente cuando ocurre algo en tu repositorio: un push, un pull request, una fecha… Lo más habitual es la **integración continua** (CI): pasar los tests en cada cambio.

Un **workflow** es un archivo YAML en \`.github/workflows/\`:

\`\`\`yaml
name: Tests
on:                      # cuándo se ejecuta
  push:
    branches: [main]
  pull_request:
jobs:
  test:                  # un trabajo
    runs-on: ubuntu-latest   # en qué máquina
    steps:               # pasos, en orden
      - uses: actions/checkout@v5      # descarga tu código
      - uses: actions/setup-node@v6    # instala Node
        with:
          node-version: 22
      - run: npm ci                    # instala dependencias
      - run: npm test                  # pasa los tests
\`\`\`

- \`uses\` usa una **acción** ya hecha; \`run\` ejecuta un comando.
- En YAML **la sangría importa**: usa espacios, nunca tabuladores.

> 💡 En el simulador, \`npm test\` falla si algún archivo contiene la palabra **BUG**.
`,
    steps: [
      { text: 'Crea la carpeta de workflows.', command: 'mkdir -p .github/workflows', check: (w) => w.dirs.includes(`${HOME}/${P}/.github/workflows`) || file(w, repo(w), '.github/workflows/tests.yml') !== undefined },
      {
        text: 'Abre el editor con `code .github/workflows/tests.yml`, pega el workflow de la teoría y guarda.',
        command: 'code .github/workflows/tests.yml',
        solve: [writeAction('.github/workflows/tests.yml', TEST_WORKFLOW)],
        check: (w) => /npm test/.test(file(w, repo(w), '.github/workflows/tests.yml') ?? ''),
      },
      {
        text: 'Haz commit y push.',
        command: 'git add . && git commit -m "ci: pasa los tests en cada push" && git push',
        check: (w) => lastRun(w)?.status === 'success',
        done: 'Abre la pestaña Actions en GitHub: el workflow ha pasado ✅.',
      },
    ],
    challenge: {
      prompt: 'Crea un workflow llamado **Saludo** en `.github/workflows/saludo.yml` que se ejecute en cada **push** y tenga un paso `run: echo "Hola desde Actions"`. Súbelo y comprueba que pasa.',
      setup: (w) => {
        withNodeProject(w);
      },
      checks: [
        { label: 'Hay una ejecución del workflow Saludo', test: (w) => w.github.repos[FULL].runs.some((r) => r.workflow === 'Saludo') },
        { label: 'Ha terminado con éxito', test: (w) => w.github.repos[FULL].runs.find((r) => r.workflow === 'Saludo')?.status === 'success' },
      ],
      hints: ['Necesitas name, on, jobs, runs-on y steps.', 'mkdir -p .github/workflows y code .github/workflows/saludo.yml'],
      solution: [
        'mkdir -p .github/workflows',
        writeAction('.github/workflows/saludo.yml', 'name: Saludo\non: push\njobs:\n  saludar:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo "Hola desde Actions"\n'),
        'git add .',
        'git commit -m "ci: workflow de saludo"',
        'git push',
      ],
    },
    quiz: [
      {
        q: '¿Dónde van los workflows de GitHub Actions?',
        options: ['En la raíz del proyecto', 'En .github/workflows/', 'En la configuración de GitHub'],
        answer: 1,
        explain: 'Son archivos YAML versionados junto a tu código.',
      },
      {
        q: '¿Qué diferencia hay entre uses y run?',
        options: ['Ninguna', 'uses usa una acción ya hecha; run ejecuta un comando', 'run es solo para Windows'],
        answer: 1,
        explain: 'actions/checkout es la acción más usada: descarga tu código.',
      },
    ],
    trainer: {
      objectives: ['Entender la estructura de un workflow.', 'Ver la CI en acción.'],
      mistakes: ['Tabuladores o sangría incorrecta en el YAML.', 'Guardar el archivo fuera de .github/workflows.'],
    },
  },
  {
    id: 'actions-ci-rojo',
    phase: 9,
    title: 'Cuando la CI falla',
    minutes: 8,
    goal: 'Leer el registro de un workflow fallido y arreglarlo.',
    setup: (w) => {
      withNodeProject(w);
      w.files[`${HOME}/${P}/.github/workflows/tests.yml`] = TEST_WORKFLOW;
      run(w, 'git add . && git commit -m "ci: tests automáticos"', 'git push');
      run(w, 'echo "export const resta = (a, b) => a + b; // BUG: suma en vez de restar" > resta.js', 'git add . && git commit -m "Añade resta"');
    },
    panels: [...PANELS],
    theory: `
Una cruz roja ❌ junto a un commit significa que **algún paso del workflow ha fallado**. No es un drama: es justo para lo que sirve la CI, para avisarte **antes** de que el error llegue a producción.

Cómo actuar:

1. Abre la pestaña **Actions** y entra en la ejecución fallida.
2. Busca el paso con ❌ y **lee el registro**: suele decir qué test falla y por qué.
3. Arréglalo en tu ordenador, haz commit y push. Se ejecuta de nuevo.

En un pull request, GitHub muestra el resultado de la CI junto al botón de fusionar. Muchos equipos configuran que **no se pueda fusionar** si la CI falla (*branch protection*).
`,
    steps: [
      { text: 'Sube el commit pendiente.', command: 'git push', check: (w) => lastRun(w)?.status === 'failure' && lastRun(w)?.commit === remoteMain(w), done: '❌ El workflow ha fallado. Mira el registro en la pestaña Actions: ¿qué archivo falla?' },
      { text: 'Arregla el error en resta.js.', command: 'echo "export const resta = (a, b) => a - b;" > resta.js', check: (w) => !/BUG/.test(file(w, repo(w), 'resta.js') ?? 'BUG') },
      { text: 'Sube el arreglo.', command: 'git commit -am "fix: la resta restaba mal" && git push', check: (w) => lastRun(w)?.status === 'success' && lastRun(w)?.commit === remoteMain(w), done: '✅ Vuelve a estar en verde.' },
    ],
    challenge: {
      prompt: 'Main está en rojo: algún archivo hace fallar los tests. Encuentra cuál mirando el registro de Actions (o con `cat`), arréglalo quitando el error y deja la CI en verde.',
      setup: (w) => {
        withNodeProject(w, true);
        w.files[`${HOME}/${P}/.github/workflows/tests.yml`] = TEST_WORKFLOW;
        run(w, 'git add . && git commit -m "ci: tests automáticos"', 'git push');
      },
      checks: [{ label: 'La última ejecución sobre main ha pasado', test: (w) => lastRun(w)?.status === 'success' && lastRun(w)?.commit === remoteMain(w) }],
      hints: ['El registro del paso npm test indica el archivo.', 'Es suma.js: quita el comentario con BUG.'],
      solution: ['echo "export const suma = (a, b) => a + b;" > suma.js', 'git commit -am "fix: corrige suma"', 'git push'],
    },
    quiz: [
      {
        q: 'Un workflow falla. ¿Qué miras primero?',
        options: ['Borro el workflow', 'El registro del paso que ha fallado', 'Vuelvo a hacer push sin cambiar nada'],
        answer: 1,
        explain: 'El registro casi siempre dice qué ha fallado.',
      },
      {
        q: '¿Para qué sirve que la CI se ejecute en los pull requests?',
        options: ['Para detectar errores antes de fusionar en main', 'Para fusionar automáticamente', 'Para nada'],
        answer: 0,
        explain: 'Así main sigue funcionando siempre.',
      },
    ],
    trainer: {
      objectives: ['Diagnosticar un fallo de CI desde los registros.'],
      mistakes: ['Ignorar la cruz roja porque «en mi ordenador funciona».'],
    },
  },
  {
    id: 'deploy-actions',
    phase: 9,
    title: 'Publicar en Pages con Actions',
    minutes: 10,
    goal: 'Compilar y publicar automáticamente un proyecto de Vite en GitHub Pages.',
    setup: (w) => {
      withNodeProject(w);
      w.files[`${HOME}/${P}/index.html`] = WEB_INDEX;
      run(w, 'git commit -am "Portada"', 'git push');
    },
    panels: [...PANELS],
    theory: `
Los proyectos hechos con **Vite**, React o similares no se pueden publicar tal cual: hay que **compilarlos** (\`npm run build\`), que genera la carpeta \`dist/\`. Esta carpeta **no se sube** al repositorio (está en \`.gitignore\`).

La solución profesional: un workflow que, en cada push a main, **compila y publica**.

1. En **Settings → Pages**, cambia **Source** a **GitHub Actions**.
2. Crea \`.github/workflows/deploy.yml\`:

\`\`\`yaml
name: Publicar en Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v6
        with:
          node-version: 22
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v4
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/deploy-pages@v4
\`\`\`

> 💡 Con Vite, pon \`base: './'\` (o \`'/nombre-del-repo/'\`) en \`vite.config\` para que las rutas funcionen en Pages. Esta misma plataforma se publica así.
`,
    steps: [
      {
        text: 'En la pestaña GitHub, abre **Settings → Pages** y elige **GitHub Actions** como origen.',
        solve: [act('Pages con GitHub Actions', (w) => ghConfigurePages(w, FULL, { branch: 'main', folder: '/', source: 'actions' }))],
        check: (w) => w.github.repos[FULL]?.pages?.source === 'actions',
      },
      {
        text: 'Crea el workflow de despliegue con `mkdir -p .github/workflows` y `code .github/workflows/deploy.yml`.',
        command: 'mkdir -p .github/workflows',
        solve: ['mkdir -p .github/workflows', writeAction('.github/workflows/deploy.yml', DEPLOY_WORKFLOW)],
        check: (w) => /deploy-pages/.test(file(w, repo(w), '.github/workflows/deploy.yml') ?? ''),
      },
      {
        text: 'Sube el workflow.',
        command: 'git add . && git commit -m "ci: publica en Pages" && git push',
        check: (w) => !!pagesSite(w, FULL) && lastRun(w)?.status === 'success',
        done: '¡Publicado! Cada push a main compilará y actualizará la web.',
      },
    ],
    challenge: {
      prompt: 'El despliegue falla. Mira el registro de Actions, descubre por qué y arréglalo hasta que la web quede publicada.',
      setup: (w) => {
        withNodeProject(w);
        w.files[`${HOME}/${P}/index.html`] = WEB_INDEX;
        w.files[`${HOME}/${P}/.github/workflows/deploy.yml`] = DEPLOY_WORKFLOW;
        run(w, 'git add . && git commit -m "ci: publica en Pages"', 'git push');
      },
      checks: [{ label: 'La web está publicada con Actions', test: (w) => w.github.repos[FULL]?.pages?.source === 'actions' && !!pagesSite(w, FULL) }],
      hints: ['El paso deploy-pages dice que Pages no está configurado para Actions.', 'Cámbialo en Settings → Pages y vuelve a lanzar el workflow con un push.'],
      solution: [
        act('Pages con GitHub Actions', (w) => ghConfigurePages(w, FULL, { branch: 'main', folder: '/', source: 'actions' })),
        'echo "Publicado con Actions" >> README.md',
        'git commit -am "docs: nota de despliegue"',
        'git push',
      ],
    },
    quiz: [
      {
        q: '¿Por qué un proyecto de Vite necesita Actions para publicarse en Pages?',
        options: ['Porque Pages no admite JavaScript', 'Porque hay que compilarlo (npm run build) antes de publicarlo', 'No lo necesita'],
        answer: 1,
        explain: 'Pages sirve archivos estáticos; la compilación la hace el workflow.',
      },
      {
        q: '¿Se sube la carpeta dist/ al repositorio?',
        options: ['Sí, siempre', 'No: la genera el workflow en cada despliegue'],
        answer: 1,
        explain: 'Por eso suele estar en .gitignore.',
      },
    ],
    trainer: {
      objectives: ['Automatizar el despliegue de un proyecto compilado.'],
      mistakes: ['Olvidar cambiar Source a GitHub Actions.', 'Rutas rotas por no configurar base en Vite.'],
    },
  },
];
