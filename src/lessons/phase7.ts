import {
  ghCommitFiles,
  ghCreateIssue,
  ghCreatePR,
  ghCreateRepo,
  ghFork,
  ghMergePR,
  HOME,
  isAncestor,
  prMergeable,
  run,
  simulateReview,
  type World,
} from '../engine';
import { file, inDir, isClean, onBranch, remoteBranch, repoOf, used } from './checks';
import type { Lesson, SolveAction } from './types';
import { withGitHub } from './scenarios';

const P = 'proyecto';
const FULL = 'alumno/proyecto';
const repo = (w: World) => repoOf(w, P);
const PANELS = ['graph', 'areas', 'github'] as const;

const pr = (w: World, full: string, n = 1) => w.github.repos[full]?.pulls.find((p) => p.number === n);
const issue = (w: World, full: string, n = 1) => w.github.repos[full]?.issues.find((i) => i.number === n);

function act(label: string, fn: (w: World) => void): SolveAction {
  return { label, apply: fn };
}

/** Repositorio de recetas de Ana con una issue «good first issue». */
function recetas(w: World) {
  ghCreateRepo(w, {
    owner: 'ana',
    name: 'recetas',
    description: 'Recetas fáciles para estudiantes',
    files: { 'README.md': '# Recetas\n\nRecetas fáciles y baratas.\n', 'pasta.md': '# Pasta con tomate\n\n- Pasta\n- Tomate\n' },
    message: 'Primeras recetas',
  });
  ghCreateIssue(w, 'ana/recetas', { title: 'Falta una receta de tortilla', body: '¿Alguien se anima?', labels: ['good first issue'], author: 'ana' });
  return w;
}

/** Proyecto propio en GitHub con una rama contacto ya subida. */
function withBranchPushed(w: World, content = '<p>Escríbenos</p>\n') {
  Object.assign(w, withGitHub(true));
  run(w, 'git switch -c contacto', `echo "${content.trim()}" > contacto.html`, 'git add . && git commit -m "Añade página de contacto"', 'git push -u origin contacto');
  return w;
}

export const PHASE7: Lesson[] = [
  {
    id: 'forks',
    phase: 7,
    title: 'Forks: tu copia de un proyecto ajeno',
    minutes: 9,
    goal: 'Hacer un fork, clonarlo y enlazarlo con el proyecto original.',
    world: {},
    setup: recetas,
    panels: [...PANELS],
    theory: `
Quieres mejorar el repositorio de otra persona, pero no tienes permiso para hacer push en él. La solución es un **fork**: una copia del repositorio **en tu cuenta de GitHub**, donde sí puedes escribir.

El flujo completo:

1. Pulsa **Fork** en el repositorio original (\`ana/recetas\`). Se crea \`alumno/recetas\`.
2. Clona **tu fork**: \`git clone https://github.com/alumno/recetas.git\`
3. Añade el original como segundo remoto, llamado **upstream**:
   \`git remote add upstream https://github.com/ana/recetas.git\`
4. Trabaja en una rama, súbela a tu fork y abre un **pull request** hacia el original.

| Remoto | Apunta a | Para qué |
|---|---|---|
| origin | Tu fork | Subir tu trabajo |
| upstream | El original | Traer novedades del proyecto |
`,
    steps: [
      {
        text: 'En la pestaña GitHub, abre **ana/recetas** y pulsa **Fork**.',
        solve: [act('Fork de ana/recetas', (w) => void ghFork(w, 'ana/recetas'))],
        check: (w) => w.github.repos['alumno/recetas']?.forkOf === 'ana/recetas',
        done: 'Ahora tienes alumno/recetas, una copia en tu cuenta.',
      },
      { text: 'Clona **tu** fork (no el de Ana).', command: 'git clone https://github.com/alumno/recetas.git', check: (w) => w.repos[`${HOME}/recetas`]?.remotes.origin?.url === 'https://github.com/alumno/recetas.git' },
      { text: 'Entra en la carpeta.', command: 'cd recetas', check: (w) => inDir(w, 'recetas') },
      { text: 'Añade el repositorio original como upstream.', command: 'git remote add upstream https://github.com/ana/recetas.git', check: (w) => w.repos[`${HOME}/recetas`]?.remotes.upstream?.url === 'https://github.com/ana/recetas.git' },
      { text: 'Comprueba los dos remotos.', command: 'git remote -v', check: (_w, c) => used(c, /^git\s+remote\s+-v/) },
    ],
    challenge: {
      prompt: 'Haz un fork de **leo/juego**, clónalo en tu ordenador y configura **upstream** apuntando al original.',
      world: {},
      setup: (w) => {
        ghCreateRepo(w, { owner: 'leo', name: 'juego', files: { 'README.md': '# Juego\n' }, message: 'Primer commit' });
      },
      checks: [
        { label: 'Existe tu fork alumno/juego', test: (w) => w.github.repos['alumno/juego']?.forkOf === 'leo/juego' },
        { label: 'Lo has clonado desde tu fork', test: (w) => w.repos[`${HOME}/juego`]?.remotes.origin?.url === 'https://github.com/alumno/juego.git' },
        { label: 'upstream apunta a leo/juego', test: (w) => w.repos[`${HOME}/juego`]?.remotes.upstream?.url === 'https://github.com/leo/juego.git' },
      ],
      hints: ['El botón Fork está en la cabecera del repositorio en la pestaña GitHub.', 'Después: git clone, cd juego y git remote add upstream …'],
      solution: [act('Fork de leo/juego', (w) => void ghFork(w, 'leo/juego')), 'git clone https://github.com/alumno/juego.git', 'cd juego', 'git remote add upstream https://github.com/leo/juego.git'],
    },
    quiz: [
      {
        q: '¿Qué es un fork?',
        options: ['Una rama', 'Una copia de un repositorio en tu cuenta de GitHub', 'Un tipo de commit'],
        answer: 1,
        explain: 'Vive en GitHub; luego lo clonas a tu ordenador.',
      },
      {
        q: 'En un fork, ¿a qué apunta normalmente upstream?',
        options: ['A tu fork', 'Al repositorio original', 'A tu rama main'],
        answer: 1,
        explain: 'origin es tu fork; upstream, el original.',
      },
    ],
    trainer: {
      objectives: ['Diferenciar fork, clone y rama.', 'Configurar origin y upstream.'],
      mistakes: ['Clonar el repositorio original en vez del fork y no poder hacer push.'],
    },
  },
  {
    id: 'pull-requests',
    phase: 7,
    title: 'Pull requests',
    minutes: 10,
    goal: 'Proponer cambios con un pull request y fusionarlo.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
    },
    panels: [...PANELS],
    theory: `
Un **pull request** (PR) es una propuesta: «tengo estos commits en mi rama, ¿los fusionamos en main?». Es donde el equipo **revisa, comenta y aprueba** antes de que nada llegue a main.

El ciclo:

1. Rama nueva → commits → \`git push -u origin rama\`
2. En GitHub: **Compare & pull request**. Escribe un título claro y explica **qué** cambias y **por qué**.
3. Revisión y, si todo va bien, **Merge pull request**.
4. En tu ordenador: \`git switch main\` y \`git pull\` para traer el resultado.

Al fusionar puedes elegir:

| Método | Resultado en main |
|---|---|
| Merge commit | Todos los commits + un commit de merge |
| Squash and merge | Un único commit con todo el PR |
| Rebase and merge | Los commits, en línea, sin commit de merge |
`,
    steps: [
      { text: 'Crea una rama para tu cambio.', command: 'git switch -c contacto', check: (w) => onBranch(repo(w), 'contacto') },
      { text: 'Haz el cambio y un commit.', command: 'echo "<p>Escríbenos</p>" > contacto.html && git add . && git commit -m "Añade página de contacto"', check: (w) => file(w, repo(w), 'contacto.html') !== undefined && isClean(w, repo(w)) },
      { text: 'Sube la rama.', command: 'git push -u origin contacto', check: (w) => !!remoteBranch(w, FULL, 'contacto'), done: 'Git te muestra el enlace para crear el pull request.' },
      {
        text: 'En la pestaña GitHub, abre **Pull requests → Nuevo**, compara **contacto** con **main** y crea el PR.',
        solve: [act('Crear el pull request', (w) => void ghCreatePR(w, FULL, { title: 'Añade página de contacto', body: 'Añade una página para que nos escriban.', base: 'main', head: 'contacto' }))],
        check: (w) => pr(w, FULL)?.state === 'open',
      },
      {
        text: 'Fusiona el pull request (el método que prefieras).',
        solve: [act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 1))],
        check: (w) => pr(w, FULL)?.state === 'merged',
        done: 'main en GitHub ya tiene tu cambio. Pero tu main local aún no.',
      },
      { text: 'Vuelve a main y trae el resultado.', command: 'git switch main && git pull', check: (w) => { const r = repo(w); return !!r && r.branches.main === remoteBranch(w, FULL, 'main') && file(w, r, 'contacto.html') !== undefined; } },
    ],
    challenge: {
      prompt: 'Crea un pull request desde la rama **galeria** (que debes crear, con un commit y subir) hacia main, y fusiónalo con **Squash and merge**.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
      },
      checks: [
        { label: 'Hay un pull request de galeria fusionado', test: (w) => w.github.repos[FULL]?.pulls.some((p) => p.head === 'galeria' && p.state === 'merged') ?? false },
        { label: 'Se fusionó con squash (sin commit de merge)', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && w.objects[id].parents.length === 1 && /\(#\d+\)$/.test(w.objects[id].message); } },
      ],
      hints: ['git switch -c galeria, commit y git push -u origin galeria.', 'En el PR, elige «Squash and merge» en el desplegable antes de fusionar.'],
      solution: [
        'git switch -c galeria',
        'echo "<img src=foto.jpg>" > galeria.html',
        'git add . && git commit -m "Añade galería"',
        'git push -u origin galeria',
        act('Crear el pull request', (w) => void ghCreatePR(w, FULL, { title: 'Añade galería', base: 'main', head: 'galeria' })),
        act('Squash and merge', (w) => void ghMergePR(w, FULL, 1, 'squash')),
      ],
    },
    quiz: [
      {
        q: '¿Qué es un pull request?',
        options: ['Un comando de Git', 'Una propuesta en GitHub para fusionar una rama, con revisión', 'Una forma de descargar código'],
        answer: 1,
        explain: 'git pull y «pull request» no tienen nada que ver, aunque se parezcan.',
      },
      {
        q: 'Has fusionado tu PR en GitHub. ¿Tu main local ya lo tiene?',
        options: ['Sí, automáticamente', 'No, tienes que hacer git pull'],
        answer: 1,
        explain: 'GitHub y tu ordenador solo se sincronizan cuando tú lo pides.',
      },
    ],
    trainer: {
      objectives: ['Recorrer el ciclo completo de un pull request.', 'Conocer los tres métodos de fusión.'],
      mistakes: ['Hacer commits directamente en main en vez de en una rama.', 'Olvidar el git pull después de fusionar.'],
    },
  },
  {
    id: 'revisiones',
    phase: 7,
    title: 'Revisiones de código',
    minutes: 9,
    goal: 'Pedir una revisión, atender los cambios pedidos y conseguir la aprobación.',
    setup: (w) => {
      withBranchPushed(w, '<p>Escríbenos</p><!-- TODO: añadir formulario -->\n');
      ghCreatePR(w, FULL, { title: 'Añade página de contacto', body: 'Primera versión de la página de contacto.', base: 'main', head: 'contacto' });
    },
    panels: [...PANELS],
    theory: `
Revisar código es leer los cambios de otra persona **antes** de que lleguen a main. Sirve para encontrar errores, compartir conocimiento y mantener un estilo común.

Como **autor**:
- Pide revisión a alguien concreto.
- Si te piden cambios, **no abras otro PR**: haz commits nuevos **en la misma rama** y súbelos. El PR se actualiza solo.

Como **revisor**:
- Comenta con respeto y concreción: «¿Podemos sacar esto a una función?» mejor que «esto está mal».
- Tres opciones: **Comentar**, **Aprobar** o **Pedir cambios**.

> 💡 En este simulador, Ana, Leo y Sofía revisan tus PR. Pedirán cambios si encuentran un **TODO** pendiente en el código.
`,
    steps: [
      {
        text: 'Abre tu PR #1 en la pestaña GitHub y pide revisión a **ana**.',
        solve: [act('Pedir revisión a ana', (w) => { w.github.repos[FULL].pulls[0].reviewers.push('ana'); simulateReview(w, FULL, 1, 'ana'); })],
        check: (w) => pr(w, FULL)?.reviews.some((r) => r.state === 'CHANGES_REQUESTED') ?? false,
        done: 'Ana ha pedido cambios: hay un TODO pendiente en contacto.html.',
      },
      { text: 'Arregla el archivo quitando el TODO.', command: 'echo "<p>Escríbenos</p><form></form>" > contacto.html', check: (w) => !/TODO/.test(file(w, repo(w), 'contacto.html') ?? 'TODO') },
      { text: 'Haz commit y súbelo a la **misma rama**.', command: 'git commit -am "Añade el formulario de contacto" && git push', check: (w) => { const id = remoteBranch(w, FULL, 'contacto'); return !!id && !/TODO/.test(w.objects[id].tree['contacto.html']); }, done: 'El PR se ha actualizado con tu nuevo commit.' },
      {
        text: 'Vuelve a pedir revisión a **ana**.',
        solve: [act('Pedir revisión a ana', (w) => simulateReview(w, FULL, 1, 'ana'))],
        check: (w) => pr(w, FULL)?.reviews.slice(-1)[0]?.state === 'APPROVED',
        done: '¡Aprobado! Ya podrías fusionarlo.',
      },
    ],
    challenge: {
      prompt: 'Tu PR #1 (rama **menu**) necesita la aprobación de **leo**. Consíguela y **fusiona** el PR.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        run(w, 'git switch -c menu', 'echo "<nav>TODO</nav>" > menu.html', 'git add . && git commit -m "Añade menú"', 'git push -u origin menu');
        ghCreatePR(w, FULL, { title: 'Añade menú', base: 'main', head: 'menu' });
      },
      checks: [
        { label: 'leo ha aprobado el PR', test: (w) => pr(w, FULL)?.reviews.some((r) => r.author === 'leo' && r.state === 'APPROVED') ?? false },
        { label: 'El PR está fusionado', test: (w) => pr(w, FULL)?.state === 'merged' },
        { label: 'main en GitHub no tiene ningún TODO', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && !/TODO/.test(w.objects[id].tree['menu.html'] ?? 'TODO'); } },
      ],
      hints: ['Si pides revisión con el TODO, Leo pedirá cambios.', 'Quita el TODO, commit, push y vuelve a pedir revisión.'],
      solution: [
        'echo "<nav>Inicio | Blog</nav>" > menu.html',
        'git commit -am "Completa el menú"',
        'git push',
        act('Pedir revisión a leo', (w) => simulateReview(w, FULL, 1, 'leo')),
        act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 1)),
      ],
    },
    quiz: [
      {
        q: 'Te piden cambios en tu PR. ¿Qué haces?',
        options: ['Cierro el PR y abro otro', 'Hago commits nuevos en la misma rama y los subo', 'Fusiono igualmente'],
        answer: 1,
        explain: 'El PR muestra siempre el estado actual de la rama.',
      },
      {
        q: '¿Cuál es un buen comentario de revisión?',
        options: ['«Esto está fatal»', '«¿Y si movemos esta parte a estilos.css para reutilizarla?»', '«No»'],
        answer: 1,
        explain: 'Concreto, con propuesta y en tono de colaboración.',
      },
    ],
    trainer: {
      objectives: ['Atender una revisión actualizando el PR.', 'Dar feedback constructivo.'],
      mistakes: ['Abrir un PR nuevo por cada corrección.', 'Revisiones que solo dicen «LGTM» sin leer.'],
      tips: 'Organizad revisiones cruzadas entre alumnos con una pequeña rúbrica de comentarios.',
    },
  },
  {
    id: 'issues',
    phase: 7,
    title: 'Issues: organizar el trabajo',
    minutes: 8,
    goal: 'Crear issues y cerrarlas automáticamente desde un pull request.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
    },
    panels: [...PANELS],
    theory: `
Las **issues** son la lista de tareas del proyecto: errores, ideas, preguntas. Cada una tiene un número (\`#1\`, \`#2\`…), etiquetas (\`bug\`, \`good first issue\`…) y una conversación.

Una buena issue de error dice **qué esperabas**, **qué ha pasado** y **cómo reproducirlo**.

El truco más útil: si en la descripción de un PR (o en un commit) escribes

\`\`\`
Closes #3
\`\`\`

la issue #3 **se cierra sola** cuando se fusiona el PR. También vale \`Fixes #3\` o \`Resolves #3\`.
`,
    steps: [
      {
        text: 'En la pestaña GitHub, abre **Issues** y crea una: «El enlace de la portada no funciona», con la etiqueta **bug**.',
        solve: [act('Crear la issue', (w) => void ghCreateIssue(w, FULL, { title: 'El enlace de la portada no funciona', body: 'Al pulsar «Inicio» no pasa nada.', labels: ['bug'] }))],
        check: (w) => issue(w, FULL)?.state === 'open',
      },
      { text: 'Crea una rama para arreglarla.', command: 'git switch -c arregla-enlace', check: (w) => onBranch(repo(w), 'arregla-enlace') },
      {
        text: 'Arregla y haz commit mencionando la issue en el mensaje, y sube la rama.',
        command: 'echo \'<h1>Hola</h1><a href="/">Inicio</a>\' > index.html && git commit -am "Arregla el enlace de inicio (closes #1)" && git push -u origin arregla-enlace',
        check: (w) => !!remoteBranch(w, FULL, 'arregla-enlace'),
      },
      {
        text: 'Crea el PR y fusiónalo. Después mira la issue #1.',
        solve: [
          act('Crear el pull request', (w) => void ghCreatePR(w, FULL, { title: 'Arregla el enlace de inicio', body: 'Closes #1', base: 'main', head: 'arregla-enlace' })),
          act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 2)),
        ],
        check: (w) => issue(w, FULL)?.state === 'closed',
        done: 'La issue #1 se ha cerrado sola y enlaza al PR que la resolvió.',
      },
    ],
    challenge: {
      prompt: 'Hay una issue abierta: **#1 Falta el pie de página**. Resuélvela con una rama y un PR que la **cierre automáticamente** al fusionarse.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        ghCreateIssue(w, FULL, { title: 'Falta el pie de página', labels: ['enhancement'], author: 'sofia' });
      },
      checks: [
        { label: 'La issue #1 está cerrada por un PR', test: (w) => { const i = issue(w, FULL); return i?.state === 'closed' && !!i.closedBy; } },
        { label: 'main en GitHub tiene pie.html', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && 'pie.html' in w.objects[id].tree; } },
      ],
      hints: ['Rama, commit con pie.html y push.', 'Pon «Closes #1» en la descripción del PR.'],
      solution: [
        'git switch -c pie',
        'echo "<footer>2026</footer>" > pie.html',
        'git add . && git commit -m "Añade pie de página"',
        'git push -u origin pie',
        act('Crear el pull request con «Closes #1»', (w) => void ghCreatePR(w, FULL, { title: 'Añade pie de página', body: 'Closes #1', base: 'main', head: 'pie' })),
        act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 2)),
      ],
    },
    quiz: [
      {
        q: '¿Qué escribes en un PR para que cierre la issue #7 al fusionarse?',
        options: ['Issue 7', 'Closes #7', '@7'],
        answer: 1,
        explain: 'También Fixes #7 o Resolves #7.',
      },
      {
        q: '¿Qué debe tener un buen informe de error?',
        options: ['Solo «no funciona»', 'Qué esperabas, qué pasó y cómo reproducirlo'],
        answer: 1,
        explain: 'Así cualquiera puede reproducirlo y arreglarlo.',
      },
    ],
    trainer: {
      objectives: ['Usar issues para planificar.', 'Enlazar PR e issues.'],
      mistakes: ['Issues vagas sin pasos para reproducir.'],
    },
  },
  {
    id: 'sincronizar-fork',
    phase: 7,
    title: 'Conflictos en PR y sincronizar un fork',
    minutes: 10,
    goal: 'Resolver un PR con conflictos y mantener tu fork al día.',
    setup: (w) => {
      withBranchPushed(w);
      ghCreatePR(w, FULL, { title: 'Añade página de contacto', base: 'main', head: 'contacto' });
      ghCommitFiles(w, FULL, 'main', { 'contacto.html': '<p>Llámanos</p>\n' }, 'Contacto por teléfono', 'leo');
    },
    panels: [...PANELS],
    theory: `
**PR con conflictos.** Mientras tu PR esperaba, alguien fusionó en main un cambio que choca con el tuyo. GitHub dice *«This branch has conflicts that must be resolved»*. Se arregla **en tu ordenador**:

\`\`\`
git switch tu-rama
git pull origin main      # trae main y fusiónala en tu rama
# resuelve, git add, git commit
git push
\`\`\`

El PR se actualiza y vuelve a poder fusionarse.

**Sincronizar un fork.** Tu fork no se actualiza solo cuando el original avanza. Para ponerte al día:

\`\`\`
git switch main
git fetch upstream
git merge upstream/main
git push origin main
\`\`\`

(GitHub también tiene un botón **Sync fork** que hace lo mismo en la web.)
`,
    steps: [
      { text: 'Mira el PR #1 en la pestaña GitHub: tiene conflictos. Trae main a tu rama.', command: 'git pull origin main', check: (w) => repo(w)?.op?.kind === 'merge', done: 'Conflicto en contacto.html, como esperábamos.' },
      { text: 'Resuelve combinando las dos ideas.', command: 'echo "<p>Escríbenos o llámanos</p>" > contacto.html', check: (w) => file(w, repo(w), 'contacto.html') === '<p>Escríbenos o llámanos</p>\n' },
      { text: 'Termina el merge.', command: 'git add contacto.html && git commit -m "Fusiona main en contacto"', check: (w) => !repo(w)?.op && isClean(w, repo(w)) },
      {
        text: 'Sube la rama. El PR deja de tener conflictos.',
        command: 'git push',
        check: (w) => { const p = pr(w, FULL); return !!p && prMergeable(w, FULL, p).ok; },
      },
    ],
    challenge: {
      prompt: 'Tienes un fork **alumno/recetas** clonado en ~/recetas. Ana ha añadido una receta nueva al original. Sincroniza tu **main local** y la de **tu fork** con el original.',
      world: {},
      setup: (w) => {
        recetas(w);
        ghFork(w, 'ana/recetas');
        run(w, 'git clone https://github.com/alumno/recetas.git', 'cd recetas', 'git remote add upstream https://github.com/ana/recetas.git');
        ghCommitFiles(w, 'ana/recetas', 'main', { 'tortilla.md': '# Tortilla\n\n- Huevos\n- Patatas\n' }, 'Añade tortilla', 'ana');
      },
      checks: [
        { label: 'Tu main local tiene tortilla.md', test: (w) => file(w, w.repos[`${HOME}/recetas`] ?? null, 'tortilla.md') !== undefined },
        { label: 'Tu fork en GitHub está al día con ana/recetas', test: (w) => { const a = remoteBranch(w, 'ana/recetas', 'main'); const b = remoteBranch(w, 'alumno/recetas', 'main'); return !!a && !!b && isAncestor(w, a, b); } },
      ],
      hints: ['git fetch upstream', 'git merge upstream/main y luego git push origin main.'],
      solution: ['git fetch upstream', 'git merge upstream/main', 'git push origin main'],
    },
    quiz: [
      {
        q: 'Tu PR tiene conflictos con main. ¿Dónde se resuelven normalmente?',
        options: ['Borrando el PR', 'En tu ordenador, trayendo main a tu rama y subiendo el resultado', 'No se pueden resolver'],
        answer: 1,
        explain: 'Después de push, el PR se actualiza.',
      },
      {
        q: '¿Tu fork recibe automáticamente los cambios del original?',
        options: ['Sí', 'No, hay que sincronizarlo'],
        answer: 1,
        explain: 'Con fetch upstream + merge + push, o con el botón Sync fork.',
      },
    ],
    trainer: {
      objectives: ['Resolver conflictos de PR.', 'Mantener un fork sincronizado.'],
      mistakes: ['Hacer push a upstream en lugar de a origin.', 'Dejar el fork meses sin sincronizar.'],
    },
  },
];

