import { ghCommitFiles, ghCreateRepo, headId, HOME, isAncestor, run, type World } from '../engine';
import { committed, file, inDir, isClean, onBranch, remoteBranch, repoOf, used } from './checks';
import type { Lesson } from './types';
import { withGitHub, withHistory } from './scenarios';

const P = 'proyecto';
const FULL = 'alumno/proyecto';
const URL = 'https://github.com/alumno/proyecto.git';
const repo = (w: World) => repoOf(w, P);
const localMain = (w: World, dir = P) => w.repos[`${HOME}/${dir}`]?.branches.main;
const synced = (w: World, full = FULL, dir = P) => !!localMain(w, dir) && remoteBranch(w, full, 'main') === localMain(w, dir);
const PANELS = ['graph', 'areas', 'github'] as const;

const createOnGitHub = (name: string, description = '') => ({
  label: `Crear el repositorio ${name} en GitHub`,
  apply: (w: World) => {
    ghCreateRepo(w, { name, description });
  },
});

export const PHASE6: Lesson[] = [
  {
    id: 'crear-repo-github',
    phase: 6,
    title: 'Crear un repositorio en GitHub',
    minutes: 8,
    goal: 'Crear un repositorio vacío en GitHub y conectarlo con tu proyecto local.',
    setup: (w) => {
      withHistory(w);
    },
    panels: [...PANELS],
    theory: `
Hasta ahora todo vivía en tu ordenador. **GitHub** guarda una copia de tu repositorio en internet para tenerla a salvo, compartirla y colaborar.

1. En GitHub, pulsa **New repository**, ponle nombre y créalo. Si ya tienes un proyecto local, **no marques** «Add a README»: el repositorio debe estar vacío.
2. GitHub te enseña la URL del repositorio: \`https://github.com/tu-usuario/proyecto.git\`.
3. En tu terminal, conecta tu repositorio local con ese **remoto**:

\`\`\`
git remote add origin https://github.com/alumno/proyecto.git
\`\`\`

\`origin\` es solo un nombre (el habitual) para no tener que escribir la URL cada vez. \`git remote -v\` lista los remotos.

> 💡 En este simulador tu usuario de GitHub es **alumno**. Usa la pestaña **GitHub** del panel derecho como si fuera la web.
`,
    steps: [
      {
        text: 'Abre la pestaña **GitHub**, pulsa **Nuevo repositorio** y crea uno llamado **proyecto** (sin README).',
        solve: [createOnGitHub('proyecto', 'Mi primer proyecto en GitHub')],
        check: (w) => !!w.github.repos[FULL],
        done: 'Repositorio creado. Está vacío: GitHub te muestra los comandos para conectarlo.',
      },
      { text: 'Conecta tu repositorio local con el de GitHub.', command: `git remote add origin ${URL}`, check: (w) => repo(w)?.remotes.origin?.url === URL },
      { text: 'Comprueba los remotos configurados.', command: 'git remote -v', check: (_w, c) => used(c, /^git\s+remote\s+-v/) },
    ],
    challenge: {
      prompt: 'Crea en GitHub un repositorio llamado **portfolio** y conéctalo a tu proyecto local con el nombre **origin**. Cuidado: el proyecto ya tiene un remoto origin que apunta a una URL equivocada.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git remote add origin https://github.com/alumno/portafolio-viejo.git');
      },
      checks: [
        { label: 'Existe alumno/portfolio en GitHub', test: (w) => !!w.github.repos['alumno/portfolio'] },
        { label: 'origin apunta a https://github.com/alumno/portfolio.git', test: (w) => repo(w)?.remotes.origin?.url === 'https://github.com/alumno/portfolio.git' },
      ],
      hints: ['git remote set-url origin URL cambia la URL de un remoto.', 'También puedes hacer git remote remove origin y volver a añadirlo.'],
      solution: [createOnGitHub('portfolio'), 'git remote set-url origin https://github.com/alumno/portfolio.git'],
    },
    quiz: [
      {
        q: '¿Qué es origin?',
        options: ['Un comando de Git', 'El nombre habitual del remoto principal', 'La primera rama'],
        answer: 1,
        explain: 'Es un alias de la URL del repositorio remoto. Podría llamarse de otra forma.',
      },
      {
        q: 'Ya tienes un proyecto local. Al crear el repositorio en GitHub, ¿marcas «Add a README»?',
        options: ['Sí, siempre', 'No: mejor crearlo vacío para subir tu historia sin conflictos'],
        answer: 1,
        explain: 'Si GitHub crea un commit propio, tu primer push será rechazado por historias distintas.',
      },
    ],
    trainer: {
      objectives: ['Crear un repositorio remoto.', 'Entender qué es un remoto y origin.'],
      mistakes: ['Crear el repositorio con README y luego no poder hacer push.', 'Copiar mal la URL (falta .git o el usuario).'],
      tips: 'En clase real, que cada alumno cree su cuenta de GitHub antes de la sesión.',
    },
  },
  {
    id: 'git-push',
    phase: 6,
    title: 'git push: subir tus commits',
    minutes: 8,
    goal: 'Publicar tus commits en GitHub y entender la rama de seguimiento.',
    setup: (w) => {
      Object.assign(w, withGitHub(false));
      run(w, `git remote add origin ${URL}`);
    },
    panels: [...PANELS],
    theory: `
\`git push\` envía tus commits al remoto.

La **primera vez** que subes una rama, añade \`-u\` (*upstream*):

\`\`\`
git push -u origin main
\`\`\`

Así tu \`main\` local queda **enlazada** con \`origin/main\`. A partir de ahí basta con \`git push\` y \`git pull\`, y \`git status\` te dirá si vas por delante o por detrás.

En el grafo verás una etiqueta nueva, **origin/main**: es la última posición conocida de main en GitHub. Si haces commits sin subirlos, main se adelanta a origin/main.

> 💡 Cada rama se sube por separado: \`git push -u origin nombre-rama\`.
`,
    steps: [
      {
        text: 'Sube main a GitHub y enlázala.',
        command: 'git push -u origin main',
        check: (w) => synced(w) && repo(w)?.upstream.main === 'origin/main',
        done: 'Mira la pestaña GitHub: ahí están tus archivos y tus 3 commits.',
      },
      { text: 'Haz un commit nuevo.', command: 'echo "<p>Contacto</p>" > contacto.html && git add . && git commit -m "Añade contacto"', check: (w) => committed(w, repo(w), 'contacto.html') },
      { text: 'Mira el estado: vas 1 commit por delante de origin/main.', command: 'git status', check: (w, c) => used(c, /^git\s+status/) && !synced(w) },
      { text: 'Súbelo. Ya no hace falta indicar origin main.', command: 'git push', check: (w) => synced(w) },
    ],
    challenge: {
      prompt: 'Crea la rama **blog**, haz en ella un commit con **blog.html** y súbela a GitHub enlazada con su rama remota.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
      },
      checks: [
        { label: 'GitHub tiene la rama blog con blog.html', test: (w) => { const id = remoteBranch(w, FULL, 'blog'); return !!id && 'blog.html' in w.objects[id].tree; } },
        { label: 'blog está enlazada con origin/blog', test: (w) => repo(w)?.upstream.blog === 'origin/blog' },
      ],
      hints: ['git switch -c blog', 'git push -u origin blog'],
      solution: ['git switch -c blog', 'echo "<h2>Blog</h2>" > blog.html', 'git add blog.html', 'git commit -m "Añade blog"', 'git push -u origin blog'],
    },
    quiz: [
      {
        q: '¿Para qué sirve -u en git push -u origin main?',
        options: ['Para subir más rápido', 'Para enlazar la rama local con la remota', 'Para subir todas las ramas'],
        answer: 1,
        explain: 'Después bastará con git push y git pull.',
      },
      {
        q: '¿Qué es origin/main en el grafo?',
        options: ['Una rama que puedes editar', 'La última posición conocida de main en el remoto', 'Una copia de seguridad automática'],
        answer: 1,
        explain: 'Se actualiza al hacer push, fetch o pull.',
      },
    ],
    trainer: {
      objectives: ['Subir ramas y enlazarlas.', 'Interpretar «ahead/behind» en git status.'],
      mistakes: ['Pensar que git commit ya sube a GitHub.', 'Olvidar -u y no entender el error de git pull.'],
    },
  },
  {
    id: 'git-clone',
    phase: 6,
    title: 'git clone: descargar un repositorio',
    minutes: 6,
    goal: 'Copiar un repositorio de GitHub a tu ordenador, con toda su historia.',
    world: {},
    setup: (w) => {
      ghCreateRepo(w, {
        owner: 'ana',
        name: 'apuntes',
        description: 'Apuntes de clase',
        files: { 'README.md': '# Apuntes\n', 'tema1.md': '# Tema 1\n\nIntroducción.\n' },
        message: 'Primeros apuntes',
      });
      ghCommitFiles(w, 'ana/apuntes', 'main', { 'tema2.md': '# Tema 2\n' }, 'Añade tema 2', 'ana');
    },
    panels: [...PANELS],
    theory: `
Si el repositorio ya existe en GitHub (tuyo o de otra persona), no hace falta \`init\`: lo **clonas**.

\`\`\`
git clone https://github.com/ana/apuntes.git
\`\`\`

Esto crea la carpeta \`apuntes\`, descarga **toda la historia** y deja configurado el remoto \`origin\` y la rama \`main\` enlazada. Entra con \`cd apuntes\`.

> 💡 \`git clone URL otra-carpeta\` lo clona con otro nombre de carpeta.

Clonar un repositorio público no te da permiso para hacer push en él. Para proponer cambios a proyectos ajenos se usan los **forks** (fase 7).
`,
    steps: [
      {
        text: 'Clona el repositorio de apuntes de Ana.',
        command: 'git clone https://github.com/ana/apuntes.git',
        check: (w) => !!w.repos[`${HOME}/apuntes`],
        done: 'Se ha creado la carpeta apuntes con toda la historia.',
      },
      { text: 'Entra en la carpeta.', command: 'cd apuntes', check: (w) => inDir(w, 'apuntes') },
      { text: 'Mira la historia: está completa, con los commits de Ana.', command: 'git log --oneline', check: (w, c) => inDir(w, 'apuntes') && used(c, /^git\s+log/) },
      { text: 'Comprueba que origin ya está configurado.', command: 'git remote -v', check: (_w, c) => used(c, /^git\s+remote\s+-v/) },
    ],
    challenge: {
      prompt: 'Clona el repositorio **leo/juego** en una carpeta llamada **mi-juego** y entra en ella.',
      setup: (w) => {
        ghCreateRepo(w, { owner: 'leo', name: 'juego', files: { 'README.md': '# Juego\n', 'main.js': 'console.log("hola")\n' }, message: 'Primer commit' });
      },
      checks: [
        { label: 'Existe el repositorio en ~/mi-juego', test: (w) => !!w.repos[`${HOME}/mi-juego`] && file(w, w.repos[`${HOME}/mi-juego`], 'main.js') !== undefined },
        { label: 'Estás dentro de mi-juego', test: (w) => inDir(w, 'mi-juego') },
      ],
      hints: ['git clone URL nombre-de-carpeta'],
      solution: ['git clone https://github.com/leo/juego.git mi-juego', 'cd mi-juego'],
    },
    quiz: [
      {
        q: 'Después de git clone, ¿hace falta git init?',
        options: ['Sí', 'No: el repositorio ya viene inicializado y con origin configurado'],
        answer: 1,
        explain: 'clone hace init, añade el remoto y descarga la historia.',
      },
      {
        q: '¿Qué descarga git clone?',
        options: ['Solo la última versión de los archivos', 'Toda la historia del repositorio'],
        answer: 1,
        explain: 'Por eso puedes ver git log sin conexión.',
      },
    ],
    trainer: {
      objectives: ['Clonar repositorios y entrar en ellos.'],
      mistakes: ['Clonar dentro de otro repositorio.', 'Olvidar hacer cd a la carpeta clonada.'],
    },
  },
  {
    id: 'fetch-pull',
    phase: 6,
    title: 'git fetch y git pull: traer cambios',
    minutes: 8,
    goal: 'Actualizar tu repositorio con lo que otras personas han subido.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
      ghCommitFiles(w, FULL, 'main', { 'contacto.html': '<p>Escríbenos</p>\n' }, 'Añade contacto', 'ana');
      ghCommitFiles(w, FULL, 'main', { 'README.md': '# Mi proyecto\n\nHecho entre Ana y yo.\n' }, 'Amplía el README', 'ana');
    },
    panels: [...PANELS],
    theory: `
Ana ha subido commits a GitHub. Tu repositorio local no se entera solo: tienes que pedírselo.

| Comando | Qué hace |
|---|---|
| \`git fetch\` | **Descarga** los commits nuevos y actualiza \`origin/main\`, pero **no toca** tu rama ni tus archivos |
| \`git pull\` | \`fetch\` + **fusiona** origin/main en tu rama |
| \`git pull --rebase\` | \`fetch\` + **rebase** de tus commits sobre origin/main |

\`fetch\` es la opción prudente: miras qué ha llegado (\`git log main..origin/main\`) y luego decides.

> 💡 Costumbre sana: haz \`git pull\` antes de empezar a trabajar cada día.
`,
    steps: [
      { text: 'Descarga lo nuevo sin tocar tu rama.', command: 'git fetch', check: (w) => repo(w)?.remoteBranches['origin/main'] === remoteBranch(w, FULL, 'main') && !synced(w), done: 'Mira el grafo: origin/main se ha adelantado, pero tu main sigue donde estaba.' },
      { text: 'Mira el estado.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) },
      { text: 'Mira qué commits han llegado.', command: 'git log --oneline main..origin/main', check: (_w, c) => used(c, /^git\s+log.*origin\/main/) },
      { text: 'Tráelos a tu rama.', command: 'git pull', check: (w) => synced(w) && file(w, repo(w), 'contacto.html') !== undefined, done: 'Fast-forward: ya tienes el trabajo de Ana.' },
    ],
    challenge: {
      prompt: 'Leo ha subido un commit a main en GitHub y tú tienes un commit local sin subir. Trae sus cambios **con rebase** (sin commit de merge) y sube los tuyos.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        ghCommitFiles(w, FULL, 'main', { 'aviso.html': '<p>Aviso legal</p>\n' }, 'Añade aviso legal', 'leo');
        run(w, 'echo "<p>Blog</p>" > blog.html', 'git add . && git commit -m "Añade blog"');
      },
      checks: [
        { label: 'GitHub tiene tu commit y el de Leo', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && 'blog.html' in w.objects[id].tree && 'aviso.html' in w.objects[id].tree; } },
        { label: 'Tu main y la de GitHub coinciden', test: (w) => synced(w) },
        { label: 'No hay commits de merge', test: (w) => { const id = localMain(w); return !!id && w.objects[id].parents.length === 1; } },
      ],
      hints: ['git pull --rebase', 'Después, git push.'],
      solution: ['git pull --rebase', 'git push'],
    },
    quiz: [
      {
        q: '¿Qué diferencia hay entre git fetch y git pull?',
        options: ['Ninguna', 'fetch descarga sin tocar tu rama; pull descarga y fusiona', 'pull solo funciona con ramas nuevas'],
        answer: 1,
        explain: 'pull = fetch + merge (o rebase).',
      },
      {
        q: 'Después de git fetch, ¿cambian tus archivos?',
        options: ['Sí', 'No, solo se actualizan las ramas remotas como origin/main'],
        answer: 1,
        explain: 'Por eso fetch es siempre seguro.',
      },
    ],
    trainer: {
      objectives: ['Distinguir fetch y pull.', 'Mantener el repositorio local al día.'],
      mistakes: ['Trabajar días sin hacer pull y acumular conflictos.'],
    },
  },
  {
    id: 'push-rechazado',
    phase: 6,
    title: 'Cuando GitHub rechaza tu push',
    minutes: 8,
    goal: 'Entender el error «rejected» y solucionarlo sin forzar.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
      ghCommitFiles(w, FULL, 'main', { 'contacto.html': '<p>Escríbenos</p>\n' }, 'Añade página de contacto', 'ana');
      run(w, 'echo "<p>Sobre nosotros</p>" > sobre.html', 'git add . && git commit -m "Añade página sobre nosotros"');
    },
    panels: [...PANELS],
    theory: `
Es el error más típico al trabajar en equipo:

\`\`\`
 ! [rejected]        main -> main (fetch first)
error: failed to push some refs
\`\`\`

Significa: **GitHub tiene commits que tú no tienes**. Si aceptara tu push, esos commits se perderían. La solución es traerlos primero:

\`\`\`
git pull          # o git pull --rebase
git push
\`\`\`

Si hay conflictos en el pull, se resuelven como ya sabes.

> ⛔ Verás en internet \`git push --force\`. **No lo uses** en ramas compartidas: sobrescribe el remoto y borra el trabajo de otras personas. Si algún día de verdad lo necesitas (tras un rebase de tu propia rama), usa \`git push --force-with-lease\`, que se niega si alguien ha subido algo que no has visto.
`,
    steps: [
      { text: 'Intenta subir tu commit.', command: 'git push', check: (w, c) => used(c, /^git\s+push/) && !synced(w), done: 'Rechazado: Ana subió un commit mientras tanto.' },
      { text: 'Trae sus cambios (se creará un commit de merge).', command: 'git pull', check: (w) => { const r = repo(w); const rid = remoteBranch(w, FULL, 'main'); return !!r && !!rid && isAncestor(w, rid, headId(r)!); } },
      { text: 'Ahora sí, sube.', command: 'git push', check: (w) => synced(w), done: 'Mira GitHub: están los dos trabajos.' },
    ],
    challenge: {
      prompt: 'Sofía y tú habéis cambiado **la misma línea** de index.html. Tu push será rechazado. Consigue subir tu trabajo dejando el título `<h1>Hola desde el equipo</h1>`.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        ghCommitFiles(w, FULL, 'main', { 'index.html': '<h1>Hola equipo</h1>\n' }, 'Cambia el saludo', 'sofia');
        run(w, 'echo "<h1>Hola desde casa</h1>" > index.html', 'git commit -am "Nuevo saludo"');
      },
      checks: [
        { label: 'Tu main y la de GitHub coinciden', test: (w) => synced(w) },
        { label: 'GitHub tiene el título pedido', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && w.objects[id].tree['index.html'] === '<h1>Hola desde el equipo</h1>\n'; } },
        { label: 'No queda nada a medias', test: (w) => isClean(w, repo(w)) && !repo(w)?.op && onBranch(repo(w), 'main') },
      ],
      hints: ['git pull traerá el conflicto.', 'Resuelve, git add, git commit y git push.'],
      solution: ['git push', 'git pull', 'echo "<h1>Hola desde el equipo</h1>" > index.html', 'git add index.html', 'git commit -m "Fusiona el saludo de Sofía"', 'git push'],
    },
    quiz: [
      {
        q: 'GitHub rechaza tu push con «fetch first». ¿Qué haces?',
        options: ['git push --force', 'git pull y después git push', 'Borrar el repositorio y volver a crearlo'],
        answer: 1,
        explain: 'Traes lo que falta y vuelves a intentarlo.',
      },
      {
        q: '¿Por qué es peligroso git push --force en una rama compartida?',
        options: ['Porque es lento', 'Porque sobrescribe el remoto y puede borrar commits de otros', 'Porque GitHub cobra por usarlo'],
        answer: 1,
        explain: 'Si lo necesitas, mejor --force-with-lease.',
      },
    ],
    trainer: {
      objectives: ['Interpretar el rechazo de push.', 'Integrar cambios remotos antes de subir.'],
      mistakes: ['Usar --force «porque lo dice Stack Overflow».'],
      tips: 'Simulad en parejas: los dos hacen commit y push a la vez; quien llega segundo ve el rechazo.',
    },
  },
];

