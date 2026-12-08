import { hasConflictMarkers, run } from '../engine';
import { branchExists, commits, committed, contains, file, isClean, mergeCommitOn, onBranch, repoOf, staged, used } from './checks';
import type { Lesson } from './types';
import { withDivergedBranches, withHistory } from './scenarios';

const P = 'proyecto';
const repo = (w: Parameters<typeof repoOf>[0]) => repoOf(w, P);
const inMerge = (w: Parameters<typeof repoOf>[0]) => repo(w)?.op?.kind === 'merge';

export const PHASE4: Lesson[] = [
  {
    id: 'que-es-una-rama',
    phase: 4,
    title: 'Qué es una rama',
    minutes: 6,
    goal: 'Entender que una rama es solo una etiqueta que apunta a un commit.',
    setup: (w) => {
      withHistory(w);
    },
    theory: `
Una **rama** te deja trabajar en algo nuevo (una página, un arreglo, un experimento) sin tocar la versión que funciona.

Lo sorprendente es lo poco que es: una rama es **una etiqueta con nombre que apunta a un commit**. Crear una rama no copia archivos; solo crea una etiqueta nueva. Por eso es instantáneo.

- **main** es la rama principal (antes se llamaba *master*).
- **HEAD** indica en qué rama estás. Cuando haces commit, la rama a la que apunta HEAD avanza al commit nuevo.

| Comando | Qué hace |
|---|---|
| \`git branch\` | Lista las ramas (la actual lleva \`*\`) |
| \`git branch nombre\` | Crea una rama en el commit actual, **sin cambiarte** a ella |
| \`git log --oneline --all\` | Muestra los commits de todas las ramas |

> 💡 Mira el grafo mientras escribes: verás aparecer etiquetas nuevas sobre el mismo commit.
`,
    steps: [
      { text: 'Lista las ramas que hay ahora mismo.', command: 'git branch', check: (_w, c) => used(c, /^git\s+branch\s*$/) },
      {
        text: 'Crea una rama llamada **nueva-web**.',
        command: 'git branch nueva-web',
        check: (w) => branchExists(repo(w), 'nueva-web'),
        done: 'Fíjate en el grafo: main y nueva-web apuntan al mismo commit. Y sigues en main.',
      },
      { text: 'Comprueba que sigues en main: el asterisco lo indica.', command: 'git branch', check: (_w, c) => c.commands.filter((x) => /^git\s+branch\s*$/.test(x)).length >= 2 },
    ],
    challenge: {
      prompt: 'Crea dos ramas, **login** y **carrito**, que apunten al commit actual. Debes seguir en **main**.',
      checks: [
        { label: 'Existe la rama login', test: (w) => branchExists(repo(w), 'login') },
        { label: 'Existe la rama carrito', test: (w) => branchExists(repo(w), 'carrito') },
        { label: 'Sigues en main', test: (w) => onBranch(repo(w), 'main') },
      ],
      hints: ['git branch nombre crea una rama sin cambiarte.'],
      solution: ['git branch login', 'git branch carrito'],
    },
    quiz: [
      {
        q: '¿Qué es una rama en Git?',
        options: ['Una copia completa de la carpeta', 'Una etiqueta que apunta a un commit', 'Un repositorio distinto'],
        answer: 1,
        explain: 'Por eso crear ramas es instantáneo y no ocupa espacio.',
      },
      {
        q: 'Después de git branch nueva, ¿en qué rama estás?',
        options: ['En nueva', 'En la misma que antes', 'En ninguna'],
        answer: 1,
        explain: 'git branch solo crea la rama. Para cambiarte necesitas git switch.',
      },
      {
        q: '¿Qué indica HEAD?',
        options: ['El primer commit', 'La rama (o commit) en la que estás', 'La rama del remoto'],
        answer: 1,
        explain: 'HEAD es «estás aquí». Al hacer commit avanza la rama a la que apunta.',
      },
    ],
    trainer: {
      objectives: ['Comprender una rama como puntero a un commit.', 'Distinguir rama y HEAD.'],
      mistakes: ['Pensar que git branch cambia de rama.', 'Creer que crear ramas duplica archivos.'],
      tips: 'Dibujad en la pizarra los commits como bolas y las ramas como post-its que se pegan encima.',
    },
  },
  {
    id: 'branch-switch',
    phase: 4,
    title: 'Cambiar de rama con git switch',
    minutes: 8,
    goal: 'Moverte entre ramas y trabajar en una sin afectar a la otra.',
    setup: (w) => {
      withHistory(w);
    },
    theory: `
Para cambiar de rama se usa \`git switch\`:

\`\`\`
git switch nombre        # ir a una rama que ya existe
git switch -c nombre     # crearla y cambiarte en un solo paso
git switch -             # volver a la rama anterior
\`\`\`

Al cambiar de rama, Git **cambia los archivos de tu carpeta** para que coincidan con el último commit de esa rama. Si un archivo solo existe en otra rama, desaparece de tu carpeta… hasta que vuelvas a ella. No se ha perdido: está guardado en su commit.

> ⚠️ Si tienes cambios sin guardar que chocan con la otra rama, Git no te deja cambiar. Haz commit antes (o usa \`git stash\`, que verás en la fase 5).

En tutoriales antiguos verás \`git checkout nombre\` y \`git checkout -b nombre\`: funcionan igual, pero switch es más claro.
`,
    steps: [
      {
        text: 'Crea la rama **contacto** y cámbiate a ella.',
        command: 'git switch -c contacto',
        check: (w) => onBranch(repo(w), 'contacto'),
        done: 'HEAD ahora apunta a contacto. Los commits nuevos irán a esta rama.',
      },
      { text: 'Crea la página de contacto.', command: 'echo "<p>Escríbenos</p>" > contacto.html', check: (w) => file(w, repo(w), 'contacto.html') !== undefined },
      {
        text: 'Guárdala en un commit.',
        command: 'git add contacto.html && git commit -m "Añade contacto"',
        check: (w) => onBranch(repo(w), 'contacto') && committed(w, repo(w), 'contacto.html'),
        done: 'Mira el grafo: contacto ha avanzado y main se ha quedado atrás.',
      },
      {
        text: 'Vuelve a **main**. ¿Dónde está contacto.html?',
        command: 'git switch main',
        check: (w) => onBranch(repo(w), 'main') && file(w, repo(w), 'contacto.html') === undefined,
        done: 'contacto.html ha desaparecido de la carpeta porque en main no existe. Vuelve con git switch contacto y reaparecerá.',
      },
    ],
    challenge: {
      prompt: 'Crea la rama **blog**, haz en ella un commit con un archivo **blog.html** y vuelve a **main**. main no debe contener blog.html.',
      checks: [
        { label: 'La rama blog tiene blog.html', test: (w) => !!repo(w)?.branches.blog && 'blog.html' in w.objects[repo(w)!.branches.blog].tree },
        { label: 'Estás en main', test: (w) => onBranch(repo(w), 'main') },
        { label: 'main no tiene blog.html', test: (w) => !committed(w, repo(w), 'blog.html') && file(w, repo(w), 'blog.html') === undefined },
      ],
      hints: ['git switch -c blog crea la rama y te cambia.', 'Tras el commit, git switch main (o git switch -).'],
      solution: ['git switch -c blog', 'echo "<h2>Blog</h2>" > blog.html', 'git add blog.html', 'git commit -m "Añade el blog"', 'git switch main'],
    },
    quiz: [
      {
        q: '¿Qué hace git switch -c nueva?',
        options: ['Borra la rama nueva', 'Crea la rama nueva y se cambia a ella', 'Copia la rama actual a otra carpeta'],
        answer: 1,
        explain: 'Es el atajo de git branch nueva + git switch nueva.',
      },
      {
        q: 'Cambias a main y un archivo de tu rama desaparece. ¿Qué ha pasado?',
        options: ['Lo has perdido', 'Sigue en el commit de la otra rama; volverá al regresar', 'Está en la papelera'],
        answer: 1,
        explain: 'La carpeta refleja la rama en la que estás.',
      },
    ],
    trainer: {
      objectives: ['Crear ramas y cambiar entre ellas.', 'Ver que el directorio de trabajo cambia con la rama.'],
      mistakes: ['Asustarse al ver desaparecer archivos al cambiar de rama.', 'Trabajar en main sin darse cuenta: mirad siempre el prompt.'],
    },
  },
  {
    id: 'merge-ff',
    phase: 4,
    title: 'Fusionar ramas: fast-forward',
    minutes: 7,
    goal: 'Traer el trabajo de una rama a main cuando main no ha cambiado.',
    setup: (w) => {
      withHistory(w);
      run(w, 'git switch -c contacto', 'echo "<p>Escríbenos</p>" > contacto.html', 'git add . && git commit -m "Añade contacto"', 'echo "<form></form>" >> contacto.html', 'git commit -am "Añade formulario de contacto"', 'git switch main');
    },
    theory: `
Cuando terminas el trabajo en una rama, lo **fusionas** (*merge*) en la principal. Siempre se hace **desde la rama que recibe** los cambios:

\`\`\`
git switch main
git merge contacto
\`\`\`

Si main **no ha avanzado** desde que creaste la rama, Git no necesita mezclar nada: simplemente **adelanta la etiqueta main** hasta el último commit de contacto. Esto se llama **fast-forward** (avance rápido) y no crea ningún commit nuevo.

Después puedes borrar la rama, porque su trabajo ya está en main: \`git branch -d contacto\`.

> 💡 Si quieres que quede constancia de la fusión aunque sea fast-forward, usa \`git merge --no-ff rama\`: crea siempre un commit de merge.
`,
    steps: [
      { text: 'Mira el grafo de todas las ramas: contacto va dos commits por delante de main.', command: 'git log --oneline --graph --all', check: (_w, c) => used(c, /^git\s+log.*--all/) },
      {
        text: 'Estando en main, fusiona contacto.',
        command: 'git merge contacto',
        check: (w) => contains(w, repo(w), 'main', repo(w)?.branches.contacto) && !mergeCommitOn(w, repo(w), 'main'),
        done: 'Fast-forward: main ha saltado hasta el commit de contacto sin crear commits nuevos.',
      },
      { text: 'Borra la rama contacto: ya no hace falta.', command: 'git branch -d contacto', check: (w) => !branchExists(repo(w), 'contacto') && committed(w, repo(w), 'contacto.html') },
    ],
    challenge: {
      prompt: 'La rama **pie** tiene dos commits con el pie de página. Llévalos a **main** con un fast-forward (sin commit de merge) y borra la rama pie.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git switch -c pie', 'echo "<footer>2026</footer>" > pie.html', 'git add . && git commit -m "Añade pie"', 'echo "footer { color: gray; }" >> estilos.css', 'git commit -am "Estilos del pie"', 'git switch main');
      },
      checks: [
        { label: 'main tiene pie.html', test: (w) => committed(w, repo(w), 'pie.html') },
        { label: 'main tiene 5 commits y ninguno es de merge', test: (w) => commits(w, repo(w)) === 5 && !mergeCommitOn(w, repo(w), 'main') },
        { label: 'La rama pie ya no existe', test: (w) => !branchExists(repo(w), 'pie') },
      ],
      hints: ['Comprueba que estás en main.', 'git merge pie y luego git branch -d pie.'],
      solution: ['git merge pie', 'git branch -d pie'],
    },
    quiz: [
      {
        q: '¿Desde qué rama se ejecuta git merge?',
        options: ['Desde la rama que recibe los cambios', 'Desde la rama que se quiere fusionar', 'Da igual'],
        answer: 0,
        explain: 'git merge X trae X a la rama en la que estás.',
      },
      {
        q: '¿Cuándo ocurre un fast-forward?',
        options: ['Cuando hay conflictos', 'Cuando la rama actual no ha avanzado desde que se creó la otra', 'Siempre'],
        answer: 1,
        explain: 'Git solo tiene que mover la etiqueta hacia delante.',
      },
    ],
    trainer: {
      objectives: ['Hacer un merge fast-forward.', 'Borrar ramas ya fusionadas.'],
      mistakes: ['Hacer el merge desde la rama equivocada (git merge main estando en contacto).'],
    },
  },
  {
    id: 'merge-3-vias',
    phase: 4,
    title: 'Fusionar ramas que han divergido',
    minutes: 8,
    goal: 'Entender el commit de merge cuando las dos ramas han avanzado.',
    setup: (w) => {
      const base = withDivergedBranches(false);
      Object.assign(w, base);
    },
    theory: `
¿Y si mientras trabajabas en tu rama, main también ha avanzado? Ya no basta con mover la etiqueta: hay que **combinar** los dos trabajos.

Git busca el **ancestro común** (el commit donde se separaron las ramas) y compara lo que cambió cada una desde ahí. Si tocaron cosas distintas, las combina solo y crea un **commit de merge**: un commit especial con **dos padres**.

\`\`\`
git merge nueva-cabecera -m "Fusiona la nueva cabecera"
\`\`\`

Sin \`-m\`, Git propone el mensaje «Merge branch 'nueva-cabecera'».

> 💡 Esto se llama *merge de tres vías* porque usa tres versiones: el ancestro común, tu rama y la otra rama.
`,
    steps: [
      { text: 'Mira el grafo: main y nueva-cabecera se han separado.', command: 'git log --oneline --graph --all', check: (_w, c) => used(c, /^git\s+log.*--all/) },
      {
        text: 'Fusiona nueva-cabecera en main.',
        command: 'git merge nueva-cabecera -m "Fusiona la nueva cabecera"',
        check: (w) => mergeCommitOn(w, repo(w), 'main'),
        done: 'Mira el grafo: el commit de merge tiene dos líneas entrando, una por cada padre.',
      },
      { text: 'Comprueba que tienes los archivos de las dos ramas.', command: 'ls', check: (w, c) => used(c, /^ls/) && mergeCommitOn(w, repo(w), 'main') },
    ],
    challenge: {
      prompt: 'Dos compañeras han hecho las ramas **menu** y **galeria** y main también ha avanzado. Fusiona **las dos** en main.',
      setup: (w) => {
        withHistory(w);
        run(
          w,
          'git switch -c menu',
          'echo "<nav>Menú</nav>" > menu.html',
          'git add . && git commit -m "Añade menú"',
          'git switch main',
          'git switch -c galeria',
          'echo "<img src=foto.jpg>" > galeria.html',
          'git add . && git commit -m "Añade galería"',
          'git switch main',
          'echo "Proyecto de clase" >> README.md',
          'git commit -am "Amplía el README"',
        );
      },
      checks: [
        { label: 'main contiene el trabajo de menu', test: (w) => contains(w, repo(w), 'main', repo(w)?.branches.menu) },
        { label: 'main contiene el trabajo de galeria', test: (w) => contains(w, repo(w), 'main', repo(w)?.branches.galeria) },
        { label: 'Estás en main y no hay nada pendiente', test: (w) => onBranch(repo(w), 'main') && isClean(w, repo(w)) },
      ],
      hints: ['Haz un merge por rama.', 'Usa -m para poner el mensaje directamente.'],
      solution: ['git merge menu -m "Fusiona menu"', 'git merge galeria -m "Fusiona galeria"'],
    },
    quiz: [
      {
        q: '¿Cuántos padres tiene un commit de merge?',
        options: ['Uno', 'Dos (o más)', 'Ninguno'],
        answer: 1,
        explain: 'Uno por cada rama fusionada.',
      },
      {
        q: '¿Qué usa Git para combinar dos ramas que han divergido?',
        options: ['Solo la última versión de cada rama', 'El ancestro común y las dos ramas', 'El primer commit del proyecto'],
        answer: 1,
        explain: 'Compara lo que cambió cada rama desde el ancestro común.',
      },
    ],
    trainer: {
      objectives: ['Distinguir fast-forward y merge de tres vías.', 'Leer un commit de merge en el grafo.'],
      mistakes: ['Pensar que el commit de merge «duplica» los cambios.'],
    },
  },
  {
    id: 'conflictos',
    phase: 4,
    title: 'Resolver conflictos',
    minutes: 12,
    goal: 'Perderle el miedo a los conflictos y resolverlos paso a paso.',
    setup: (w) => {
      Object.assign(w, withDivergedBranches(true));
    },
    panels: ['graph', 'areas'],
    theory: `
Un **conflicto** ocurre cuando las dos ramas cambian **las mismas líneas** de un archivo. Git no sabe cuál quieres y te pide que decidas. No es un error: es una pregunta.

Git marca el archivo así:

\`\`\`
<<<<<<< HEAD
<h1>Hola a todos</h1>
=======
<h1>Bienvenida</h1>
>>>>>>> nueva-cabecera
\`\`\`

- Entre \`<<<<<<<\` y \`=======\`: tu versión (la rama en la que estás).
- Entre \`=======\` y \`>>>>>>>\`: la versión de la otra rama.

**Cómo resolverlo:**

1. \`git status\` te dice qué archivos tienen conflicto.
2. Edita el archivo (\`code index.html\` abre el editor con botones para elegir) y deja el contenido final **sin las marcas**.
3. \`git add archivo\` para marcarlo como resuelto.
4. \`git commit\` para terminar el merge.

> 🆘 ¿Te has liado? \`git merge --abort\` lo deja todo como antes del merge.
`,
    steps: [
      {
        text: 'Fusiona nueva-cabecera. Esta vez habrá conflicto.',
        command: 'git merge nueva-cabecera',
        check: (w) => inMerge(w),
        done: 'Git ha parado el merge a medias. Fíjate en el prompt: indica MERGING.',
      },
      { text: 'Mira qué archivos están en conflicto.', command: 'git status', check: (w, c) => inMerge(w) && used(c, /^git\s+status/) },
      { text: 'Mira el archivo con las marcas de conflicto.', command: 'cat index.html', check: (w, c) => inMerge(w) && used(c, /^cat\s+index\.html/) },
      {
        text: 'Resuélvelo: escribe la versión final combinando las dos ideas (o abre `code index.html` y usa los botones).',
        command: 'echo "<h1>Bienvenida a todos</h1>" > index.html',
        check: (w) => inMerge(w) && !hasConflictMarkers(file(w, repo(w), 'index.html') ?? '<<<<<<<'),
      },
      { text: 'Marca el conflicto como resuelto.', command: 'git add index.html', check: (w) => inMerge(w) && staged(w, repo(w), 'index.html') && !(repo(w)?.op?.conflicts.length) },
      {
        text: 'Termina el merge con un commit.',
        command: 'git commit -m "Fusiona nueva-cabecera resolviendo el título"',
        check: (w) => !inMerge(w) && mergeCommitOn(w, repo(w), 'main'),
        done: '¡Conflicto resuelto! El commit de merge guarda tu decisión.',
      },
    ],
    challenge: {
      prompt: 'Fusiona la rama **colores** en main. Habrá un conflicto en **estilos.css**: quédate con la versión de la rama colores (`body { background: navy; }`) y termina el merge.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git switch -c colores', 'echo "body { background: navy; }" > estilos.css', 'git commit -am "Fondo azul"', 'git switch main', 'echo "body { background: white; }" > estilos.css', 'git commit -am "Fondo blanco"');
      },
      checks: [
        { label: 'No hay ningún merge a medias', test: (w) => !inMerge(w) },
        { label: 'main tiene un commit de merge', test: (w) => mergeCommitOn(w, repo(w), 'main') },
        { label: 'estilos.css tiene el fondo azul y ninguna marca', test: (w) => (w.objects[repo(w)!.branches.main]?.tree['estilos.css'] ?? '') === 'body { background: navy; }\n' },
      ],
      hints: ['git merge colores', 'Sobrescribe el archivo con echo o usa code estilos.css y el botón «Aceptar la de ellos».', 'No olvides git add y git commit.'],
      solution: ['git merge colores', 'echo "body { background: navy; }" > estilos.css', 'git add estilos.css', 'git commit -m "Fusiona colores"'],
    },
    quiz: [
      {
        q: '¿Cuándo hay un conflicto?',
        options: ['Siempre que fusionas', 'Cuando las dos ramas cambian las mismas líneas', 'Cuando una rama tiene más commits'],
        answer: 1,
        explain: 'Si tocan partes distintas, Git las combina solo.',
      },
      {
        q: 'Ya has editado el archivo. ¿Cómo le dices a Git que está resuelto?',
        options: ['git resolve', 'git add archivo', 'git merge --continue sin más'],
        answer: 1,
        explain: 'git add marca el archivo como resuelto. Después, git commit.',
      },
      {
        q: '¿Qué hace git merge --abort?',
        options: ['Borra la otra rama', 'Cancela el merge y vuelve al estado anterior', 'Acepta tu versión en todos los conflictos'],
        answer: 1,
        explain: 'Es la salida de emergencia.',
      },
    ],
    trainer: {
      objectives: ['Leer las marcas de conflicto.', 'Resolver, preparar y confirmar un merge.'],
      mistakes: ['Dejar las marcas <<<<<<< en el archivo y hacer commit.', 'Entrar en pánico: recordad git merge --abort.'],
      tips: 'Provocad conflictos a propósito en parejas: cada persona cambia la misma línea en su rama.',
    },
  },
  {
    id: 'borrar-renombrar-ramas',
    phase: 4,
    title: 'Renombrar y borrar ramas',
    minutes: 6,
    goal: 'Mantener ordenada la lista de ramas.',
    setup: (w) => {
      withHistory(w);
      run(
        w,
        'git branch mi-rmaa',
        'git switch -c terminada',
        'echo "<p>FAQ</p>" > faq.html',
        'git add . && git commit -m "Añade FAQ"',
        'git switch main',
        'git merge terminada',
        'git switch -c experimento',
        'echo "locura" > prueba.txt',
        'git add . && git commit -m "Experimento fallido"',
        'git switch main',
      );
    },
    theory: `
Con el tiempo se acumulan ramas. Para tenerlas en orden:

| Comando | Qué hace |
|---|---|
| \`git branch -m viejo nuevo\` | Renombra una rama |
| \`git branch --merged\` | Lista las ramas ya fusionadas en la actual |
| \`git branch -d rama\` | Borra una rama **ya fusionada** |
| \`git branch -D rama\` | Borra una rama **aunque no esté fusionada** (pierdes sus commits) |

Git te protege: \`-d\` se niega a borrar una rama cuyo trabajo no está en ningún otro sitio. Si estás seguro, usa \`-D\`.

> 💡 Borrar una rama solo borra la etiqueta. Si te arrepientes, sus commits siguen un tiempo en el **reflog** (lo verás en la fase 10).
`,
    steps: [
      { text: 'La rama mi-rmaa tiene una errata. Renómbrala a **mi-rama**.', command: 'git branch -m mi-rmaa mi-rama', check: (w) => branchExists(repo(w), 'mi-rama') && !branchExists(repo(w), 'mi-rmaa') },
      { text: 'Mira qué ramas están ya fusionadas en main.', command: 'git branch --merged', check: (_w, c) => used(c, /^git\s+branch\s+--merged/) },
      { text: 'Borra la rama terminada.', command: 'git branch -d terminada', check: (w) => !branchExists(repo(w), 'terminada') },
      { text: 'Intenta borrar experimento con -d. Git se negará: no está fusionada.', command: 'git branch -d experimento', check: (w, c) => used(c, /^git\s+branch\s+-d\s+experimento/) && branchExists(repo(w), 'experimento') },
      { text: 'Estás seguro de que no la quieres: fuerza el borrado.', command: 'git branch -D experimento', check: (w) => !branchExists(repo(w), 'experimento') },
    ],
    challenge: {
      prompt: 'Deja el repositorio solo con las ramas **main** y **estilo-nuevo**: renombra **estilo-nuvo** a **estilo-nuevo** y borra **vieja** (fusionada) y **descartada** (sin fusionar).',
      setup: (w) => {
        withHistory(w);
        run(w, 'git branch estilo-nuvo', 'git branch vieja', 'git switch -c descartada', 'echo x > x.txt', 'git add . && git commit -m "Idea descartada"', 'git switch main');
      },
      checks: [
        { label: 'Existe estilo-nuevo y no estilo-nuvo', test: (w) => branchExists(repo(w), 'estilo-nuevo') && !branchExists(repo(w), 'estilo-nuvo') },
        { label: 'Solo quedan main y estilo-nuevo', test: (w) => Object.keys(repo(w)?.branches ?? {}).sort().join(',') === 'estilo-nuevo,main' },
      ],
      hints: ['git branch -m para renombrar.', 'descartada no está fusionada: necesitas -D.'],
      solution: ['git branch -m estilo-nuvo estilo-nuevo', 'git branch -d vieja', 'git branch -D descartada'],
    },
    quiz: [
      {
        q: '¿Qué diferencia hay entre git branch -d y -D?',
        options: ['Ninguna', '-d solo borra ramas fusionadas; -D borra aunque no lo estén', '-D borra también en GitHub'],
        answer: 1,
        explain: '-d es la versión segura.',
      },
      {
        q: '¿Puedes borrar la rama en la que estás?',
        options: ['Sí', 'No, primero cámbiate a otra'],
        answer: 1,
        explain: 'Git no te deja serrar la rama en la que estás sentado.',
      },
    ],
    trainer: {
      objectives: ['Renombrar y borrar ramas con seguridad.'],
      mistakes: ['Usar -D por costumbre y perder trabajo sin fusionar.'],
    },
  },
];
