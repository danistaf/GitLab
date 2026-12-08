import { ghCommitFiles, ghCreatePR, ghMergePR, run, type World } from '../engine';
import { branchExists, file, headTreeOf, isClean, messages, onBranch, remoteBranch, repoOf, staged, used } from './checks';
import type { Lesson, SolveAction } from './types';
import { withGitHub, withHistory } from './scenarios';

const P = 'proyecto';
const FULL = 'alumno/proyecto';
const repo = (w: World) => repoOf(w, P);
const PANELS = ['graph', 'areas', 'github'] as const;
const act = (label: string, apply: (w: World) => void): SolveAction => ({ label, apply });

const CONVENTIONAL = /^(feat|fix|docs|style|refactor|test|chore|perf|build|ci)(\([\w-]+\))?!?: \S/;

/** Mensajes de los commits que están en HEAD pero no en el commit base. */
function newMessages(w: World, baseCount: number) {
  const m = messages(w, repo(w));
  return m.slice(0, Math.max(0, m.length - baseCount));
}

/** Archivos que cambian en cada uno de los commits nuevos (del más reciente al más antiguo). */
function changedPerCommit(w: World, n: number): string[][] {
  const r = repo(w);
  const out: string[][] = [];
  let id = r?.head.kind === 'branch' ? r.branches[r.head.name] : undefined;
  for (let i = 0; i < n && id; i++) {
    const c = w.objects[id];
    const prev = c.parents[0] ? w.objects[c.parents[0]].tree : {};
    const paths = new Set([...Object.keys(c.tree), ...Object.keys(prev)]);
    out.push([...paths].filter((p) => c.tree[p] !== prev[p]).sort());
    id = c.parents[0];
  }
  return out;
}

export const PHASE8: Lesson[] = [
  {
    id: 'github-flow',
    phase: 8,
    title: 'GitHub Flow: el flujo de trabajo en equipo',
    minutes: 10,
    goal: 'Seguir de principio a fin el flujo de trabajo más usado en GitHub.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
      ghCommitFiles(w, FULL, 'main', { 'aviso.html': '<p>Aviso legal</p>\n' }, 'Añade aviso legal', 'sofia');
    },
    panels: [...PANELS],
    theory: `
**GitHub Flow** es un flujo de trabajo sencillo con una sola regla de oro: **main siempre funciona**. Nadie trabaja directamente en main.

1. **Actualiza** main: \`git switch main\` y \`git pull\`.
2. **Crea una rama** con un nombre descriptivo: \`git switch -c arregla-menu-movil\`.
3. **Haz commits** pequeños y con buenos mensajes.
4. **Sube la rama** y abre un **pull request** pronto (aunque no esté terminado, puedes marcarlo como borrador).
5. **Revisión** y tests automáticos.
6. **Fusiona** en main.
7. **Limpia**: borra la rama, vuelve a main y haz \`git pull\`.

Existen flujos más complejos (como *Git Flow*, con ramas develop, release y hotfix), pero para la mayoría de proyectos GitHub Flow es suficiente.
`,
    steps: [
      { text: 'Empieza el día actualizando main. Sofía subió algo ayer.', command: 'git pull', check: (w) => repo(w)?.branches.main === remoteBranch(w, FULL, 'main') },
      { text: 'Crea una rama para tu tarea.', command: 'git switch -c pagina-equipo', check: (w) => onBranch(repo(w), 'pagina-equipo') },
      { text: 'Trabaja y haz commit.', command: 'echo "<h2>Nuestro equipo</h2>" > equipo.html && git add . && git commit -m "Añade página del equipo"', check: (w) => file(w, repo(w), 'equipo.html') !== undefined && isClean(w, repo(w)) },
      { text: 'Sube la rama.', command: 'git push -u origin pagina-equipo', check: (w) => !!remoteBranch(w, FULL, 'pagina-equipo') },
      {
        text: 'Abre el pull request y fusiónalo en la pestaña GitHub.',
        solve: [
          act('Crear el pull request', (w) => void ghCreatePR(w, FULL, { title: 'Añade página del equipo', base: 'main', head: 'pagina-equipo' })),
          act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 1)),
        ],
        check: (w) => w.github.repos[FULL].pulls[0]?.state === 'merged',
      },
      {
        text: 'Limpia: vuelve a main, trae el resultado y borra la rama local.',
        command: 'git switch main && git pull && git branch -d pagina-equipo',
        check: (w) => onBranch(repo(w), 'main') && !branchExists(repo(w), 'pagina-equipo') && repo(w)?.branches.main === remoteBranch(w, FULL, 'main'),
        done: 'Ciclo completo. Así es un día normal en un equipo que usa GitHub.',
      },
    ],
    challenge: {
      prompt: 'Haz el ciclo completo de GitHub Flow para añadir **faq.html**: rama, commit, push, PR, fusión, y deja tu main local actualizada y sin la rama.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
      },
      checks: [
        { label: 'main en GitHub tiene faq.html a través de un PR', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && 'faq.html' in w.objects[id].tree && w.github.repos[FULL].pulls.some((p) => p.state === 'merged'); } },
        { label: 'Estás en main y coincide con GitHub', test: (w) => onBranch(repo(w), 'main') && repo(w)?.branches.main === remoteBranch(w, FULL, 'main') },
        { label: 'Solo queda la rama main en local', test: (w) => Object.keys(repo(w)?.branches ?? {}).join() === 'main' },
      ],
      hints: ['Si no puedes borrar la rama con -d, ¿has hecho git pull en main?'],
      solution: [
        'git switch -c faq',
        'echo "<h2>Preguntas frecuentes</h2>" > faq.html',
        'git add . && git commit -m "Añade preguntas frecuentes"',
        'git push -u origin faq',
        act('Crear el pull request', (w) => void ghCreatePR(w, FULL, { title: 'Añade preguntas frecuentes', base: 'main', head: 'faq' })),
        act('Fusionar el pull request', (w) => void ghMergePR(w, FULL, 1)),
        'git switch main',
        'git pull',
        'git branch -d faq',
      ],
    },
    quiz: [
      {
        q: '¿Cuál es la regla de oro de GitHub Flow?',
        options: ['Hacer commits solo los viernes', 'main siempre debe funcionar; se trabaja en ramas', 'Usar siempre rebase'],
        answer: 1,
        explain: 'Todo pasa por ramas y pull requests.',
      },
      {
        q: '¿Qué haces antes de crear una rama nueva?',
        options: ['git pull en main para partir de lo último', 'git push --force', 'Nada'],
        answer: 0,
        explain: 'Así evitas conflictos innecesarios.',
      },
    ],
    trainer: {
      objectives: ['Interiorizar el ciclo rama → PR → merge → limpieza.'],
      mistakes: ['Crear la rama desde una main desactualizada.', 'Acumular ramas viejas sin borrar.'],
      tips: 'Proponed un mini proyecto en grupos de 3 donde todo cambio entre por PR.',
    },
  },
  {
    id: 'mensajes-commit',
    phase: 8,
    title: 'Buenos mensajes de commit',
    minutes: 8,
    goal: 'Escribir mensajes de commit claros y conocer Conventional Commits.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<input type=search>" > buscador.html');
    },
    theory: `
Dentro de seis meses, \`git log\` será tu diario. Compara:

| ❌ Malo | ✅ Bueno |
|---|---|
| \`cambios\` | \`Añade buscador a la cabecera\` |
| \`arreglo\` | \`Corrige el enlace roto del menú en móvil\` |
| \`asdf\` | \`Elimina estilos duplicados del pie\` |

**Reglas prácticas:**
- Primera línea **corta** (unos 50 caracteres) que diga **qué hace** el commit, en imperativo o presente: «Añade», «Corrige», «Elimina».
- Si hace falta, deja una línea en blanco y explica el **por qué** en el cuerpo.

**Conventional Commits** es una convención muy usada que añade un tipo delante:

| Tipo | Para |
|---|---|
| \`feat:\` | Una funcionalidad nueva |
| \`fix:\` | Un arreglo |
| \`docs:\` | Documentación |
| \`style:\` | Formato, sin cambiar la lógica |
| \`refactor:\` | Reorganizar código sin cambiar lo que hace |
| \`test:\` / \`chore:\` | Pruebas / tareas de mantenimiento |

Ejemplo: \`feat: añade buscador a la cabecera\`. Hay herramientas que generan el registro de cambios automáticamente a partir de estos prefijos.
`,
    steps: [
      { text: 'Prepara el buscador.', command: 'git add buscador.html', check: (w) => staged(w, repo(w), 'buscador.html') },
      {
        text: 'Haz commit con un mensaje que siga Conventional Commits (tipo **feat**).',
        command: 'git commit -m "feat: añade buscador a la cabecera"',
        check: (w) => { const m = newMessages(w, 3); return m.length === 1 && CONVENTIONAL.test(m[0]) && m[0].startsWith('feat'); },
      },
      { text: 'Mira el historial: ¿qué mensaje se entiende mejor?', command: 'git log --oneline', check: (_w, c) => used(c, /^git\s+log/) },
    ],
    challenge: {
      prompt: 'Tienes dos cambios pendientes: **README.md** (documentación) y una corrección en **index.html**. Haz **un commit para cada uno** con el tipo de Conventional Commits que corresponda (**docs** y **fix**).',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "Cómo instalarlo: abre index.html" >> README.md', 'echo "<h1>Hola</h1><a href=\'/\'>Inicio</a>" > index.html');
      },
      checks: [
        { label: 'Hay un commit docs: con README.md', test: (w) => newMessages(w, 3).some((m) => /^docs(\(.+\))?: \S/.test(m)) },
        { label: 'Hay un commit fix: con index.html', test: (w) => newMessages(w, 3).some((m) => /^fix(\(.+\))?: \S/.test(m)) },
        { label: 'Cada commit cambia un solo archivo y no queda nada pendiente', test: (w) => isClean(w, repo(w)) && changedPerCommit(w, 2).every((f) => f.length === 1) },
      ],
      hints: ['git add README.md y git commit -m "docs: …"', 'Después lo mismo con index.html y fix:'],
      solution: ['git add README.md', 'git commit -m "docs: explica cómo abrir el proyecto"', 'git add index.html', 'git commit -m "fix: añade el enlace de inicio"'],
    },
    quiz: [
      {
        q: '¿Cuál es el mejor mensaje?',
        options: ['update', 'Corrige el cálculo del total del carrito', 'cambios varios'],
        answer: 1,
        explain: 'Dice qué hace el commit y dónde.',
      },
      {
        q: 'En Conventional Commits, ¿qué tipo usarías para un arreglo de un error?',
        options: ['feat:', 'fix:', 'chore:'],
        answer: 1,
        explain: 'feat es para funcionalidades nuevas.',
      },
    ],
    trainer: {
      objectives: ['Escribir mensajes de commit útiles.', 'Conocer Conventional Commits.'],
      mistakes: ['Mensajes que describen el proceso («he estado probando…») en vez del resultado.'],
    },
  },
  {
    id: 'commits-atomicos',
    phase: 8,
    title: 'Commits atómicos',
    minutes: 8,
    goal: 'Hacer commits pequeños que contengan una sola idea.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "h1 { color: teal; }" >> estilos.css', 'echo "<p>Contacto</p>" > contacto.html', 'echo "# Mi proyecto web" > README.md');
    },
    panels: ['graph', 'areas'],
    theory: `
Un **commit atómico** contiene **un único cambio lógico**: completo, pero sin mezclar cosas distintas.

¿Por qué importa?
- Si algo falla, \`git revert\` deshace **solo** ese cambio.
- Las revisiones son más fáciles.
- \`git log\` cuenta una historia que se entiende.

La clave es el **staging**: no hace falta hacer \`git add .\` siempre. Elige qué archivos entran en cada commit:

\`\`\`
git add estilos.css
git commit -m "style: título en color turquesa"
git add contacto.html
git commit -m "feat: añade página de contacto"
\`\`\`

> 💡 En Git real, \`git add -p\` incluso te deja elegir **partes** de un archivo.
`,
    steps: [
      { text: 'Mira el estado: hay tres cambios que no tienen nada que ver.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) },
      { text: 'Prepara solo el cambio de estilos.', command: 'git add estilos.css', check: (w) => staged(w, repo(w), 'estilos.css') && !staged(w, repo(w), 'contacto.html') },
      { text: 'Haz commit solo de eso.', command: 'git commit -m "style: título en color turquesa"', check: (w) => newMessages(w, 3).length === 1 && changedPerCommit(w, 1)[0]?.join() === 'estilos.css' },
      { text: 'Ahora la página de contacto.', command: 'git add contacto.html && git commit -m "feat: añade página de contacto"', check: (w) => newMessages(w, 3).length === 2 && changedPerCommit(w, 1)[0]?.join() === 'contacto.html' },
      { text: 'Y por último el README.', command: 'git add README.md && git commit -m "docs: cambia el título del README"', check: (w) => newMessages(w, 3).length === 3 && changedPerCommit(w, 1)[0]?.join() === 'README.md' && isClean(w, repo(w)), done: 'Tres commits, tres ideas. Mira el grafo.' },
    ],
    challenge: {
      prompt: 'Tienes cambios en **menu.html**, **menu.css** (los dos forman parte del mismo menú nuevo) y **politica.html** (sin relación). Haz **dos** commits atómicos: uno con el menú (los dos archivos) y otro con la política.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "<nav></nav>" > menu.html', 'echo "nav { display: flex; }" > menu.css', 'echo "<p>Privacidad</p>" > politica.html');
      },
      checks: [
        { label: 'Hay un commit con exactamente menu.css y menu.html', test: (w) => changedPerCommit(w, 2).some((f) => f.join() === 'menu.css,menu.html') },
        { label: 'Hay un commit con solo politica.html', test: (w) => changedPerCommit(w, 2).some((f) => f.join() === 'politica.html') },
        { label: 'No queda nada pendiente', test: (w) => isClean(w, repo(w)) },
      ],
      hints: ['git add acepta varios archivos: git add menu.html menu.css'],
      solution: ['git add menu.html menu.css', 'git commit -m "feat: añade menú de navegación"', 'git add politica.html', 'git commit -m "feat: añade política de privacidad"'],
    },
    quiz: [
      {
        q: '¿Qué es un commit atómico?',
        options: ['Un commit muy grande', 'Un commit con un único cambio lógico completo', 'Un commit sin mensaje'],
        answer: 1,
        explain: 'Puede tocar varios archivos si forman parte de la misma idea.',
      },
      {
        q: '¿Qué ventaja tiene?',
        options: ['Ocupa menos espacio', 'Puedes revertir o revisar cada cambio por separado', 'Es obligatorio en GitHub'],
        answer: 1,
        explain: 'Un error se deshace sin arrastrar otros cambios.',
      },
    ],
    trainer: {
      objectives: ['Usar el staging para separar cambios.'],
      mistakes: ['git add . por costumbre.', 'Commits de fin de día con todo mezclado.'],
    },
  },
  {
    id: 'readme',
    phase: 8,
    title: 'Un buen README',
    minutes: 8,
    goal: 'Escribir un README que explique tu proyecto y publicarlo.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
    },
    panels: [...PANELS],
    theory: `
El **README.md** es la portada de tu repositorio: GitHub lo muestra debajo de la lista de archivos. Se escribe en **Markdown**.

Un buen README responde a:

1. **Qué es** el proyecto (título y una frase).
2. **Cómo se usa** o se instala.
3. **Cómo contribuir** (si aceptas ayuda).
4. **Licencia**.

Markdown básico:

| Escribes | Obtienes |
|---|---|
| \`# Título\` | Título grande |
| \`## Sección\` | Subtítulo |
| \`- elemento\` | Lista |
| \`**negrita**\` | **negrita** |
| \`[texto](https://…)\` | Un enlace |

Otros archivos habituales: **.gitignore** (qué no subir) y **LICENSE** (en qué condiciones se puede usar tu código; MIT es la más sencilla).
`,
    steps: [
      { text: 'Escribe el título y la descripción.', command: 'echo "# Mi web de clase" > README.md && echo "Web personal hecha para aprender HTML y CSS." >> README.md', check: (w) => (file(w, repo(w), 'README.md') ?? '').startsWith('# Mi web de clase') },
      { text: 'Añade una sección de uso.', command: 'echo "## Uso" >> README.md && echo "Abre index.html en tu navegador." >> README.md', check: (w) => (file(w, repo(w), 'README.md') ?? '').includes('## Uso') },
      { text: 'Haz commit y súbelo.', command: 'git commit -am "docs: completa el README" && git push', check: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && (w.objects[id].tree['README.md'] ?? '').includes('## Uso'); }, done: 'Mira la pestaña GitHub: el README aparece en la portada del repositorio.' },
    ],
    challenge: {
      prompt: 'Sube a GitHub un README.md con un título (`#`), una sección **## Instalación** y otra **## Licencia**, y un archivo **LICENSE**.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
      },
      checks: [
        { label: 'El README de GitHub tiene título, Instalación y Licencia', test: (w) => { const id = remoteBranch(w, FULL, 'main'); const t = id ? w.objects[id].tree['README.md'] ?? '' : ''; return /^# \S/m.test(t) && t.includes('## Instalación') && t.includes('## Licencia'); } },
        { label: 'GitHub tiene un archivo LICENSE', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && 'LICENSE' in w.objects[id].tree; } },
        { label: 'Tu main local coincide con GitHub', test: (w) => repo(w)?.branches.main === remoteBranch(w, FULL, 'main') && 'LICENSE' in headTreeOf(w, repo(w)) },
      ],
      hints: ['Usa echo con >> para ir añadiendo líneas, o code README.md para editarlo.', 'echo "MIT License" > LICENSE'],
      solution: [
        'echo "# Mi proyecto" > README.md',
        'echo "## Instalación" >> README.md',
        'echo "Clona el repositorio y abre index.html." >> README.md',
        'echo "## Licencia" >> README.md',
        'echo "MIT" >> README.md',
        'echo "MIT License" > LICENSE',
        'git add .',
        'git commit -m "docs: README y licencia"',
        'git push',
      ],
    },
    quiz: [
      {
        q: '¿Dónde muestra GitHub el README.md?',
        options: ['En la portada del repositorio', 'Solo si lo abres', 'En las issues'],
        answer: 0,
        explain: 'Es lo primero que ve quien visita tu repositorio.',
      },
      {
        q: '¿Para qué sirve el archivo LICENSE?',
        options: ['Para que el código funcione', 'Para indicar en qué condiciones se puede usar tu código', 'Para ocultar el repositorio'],
        answer: 1,
        explain: 'Sin licencia, legalmente nadie puede reutilizarlo.',
      },
    ],
    trainer: {
      objectives: ['Documentar un proyecto con Markdown.'],
      mistakes: ['README vacío o con solo el título.'],
    },
  },
];
