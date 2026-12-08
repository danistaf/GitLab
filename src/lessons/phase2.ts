import { HOME, run } from '../engine';
import { commits, committed, file, isClean, messages, repoOf, staged, status, tracked, used } from './checks';
import type { Lesson } from './types';

const P = 'proyecto';
const repo = (w: Parameters<typeof repoOf>[0]) => repoOf(w, P);

export const PHASE2: Lesson[] = [
  {
    id: 'git-init',
    phase: 2,
    title: 'git init: crea tu primer repositorio',
    minutes: 6,
    goal: 'Convertir una carpeta normal en un repositorio de Git.',
    world: { dir: P },
    setup: (w) => run(w, 'echo "<h1>Mi web</h1>" > index.html'),
    theory: `
Un **repositorio** es una carpeta cuyo historial controla Git. Para crearlo, entra en la carpeta y ejecuta:

\`\`\`bash
git init
\`\`\`

Git crea una carpeta oculta llamada **.git**. Ahí guarda **toda** la historia: commits, ramas, configuración… Tus archivos siguen exactamente donde estaban.

> ⚠️ Nunca edites ni borres la carpeta .git a mano. Si la borras, la carpeta deja de ser un repositorio y **pierdes todo el historial**.

Comandos de terminal que vas a necesitar:

| Comando | Qué hace |
|---|---|
| \`pwd\` | muestra en qué carpeta estás |
| \`ls\` / \`ls -a\` | lista archivos (con \`-a\`, también los ocultos) |
| \`cd carpeta\` / \`cd ..\` | entra en una carpeta / sube un nivel |
| \`mkdir carpeta\` | crea una carpeta |
`,
    steps: [
      { text: 'Comprueba en qué carpeta estás.', command: 'pwd', check: (_w, c) => used(c, /^pwd$/) },
      {
        text: 'Pregunta a Git por el estado. Como aún no es un repositorio, verás un error: es normal.',
        command: 'git status',
        check: (_w, c) => used(c, /^git\s+status/),
        done: '«not a git repository»: Git todavía no vigila esta carpeta.',
      },
      { text: 'Convierte la carpeta en un repositorio.', command: 'git init', check: (w) => !!repo(w), done: 'Fíjate en el prompt: ahora muestra (main), la rama actual.' },
      { text: 'Lista también los archivos ocultos para ver la carpeta .git.', command: 'ls -a', check: (_w, c) => used(c, /^ls\s+(-a|-la|-al)/) },
    ],
    challenge: {
      prompt: 'Crea un repositorio nuevo en una carpeta llamada **blog** dentro de tu carpeta personal (~). No debe quedar dentro del repositorio «proyecto».',
      checks: [
        { label: 'Existe ~/blog', test: (w) => w.dirs.includes(`${HOME}/blog`) || !!w.repos[`${HOME}/blog`] },
        { label: '~/blog es un repositorio', test: (w) => !!w.repos[`${HOME}/blog`] },
      ],
      hints: ['Sube a tu carpeta personal con cd .. o cd ~.', 'Crea la carpeta con mkdir blog, entra con cd blog y ejecuta git init. O directamente: git init ~/blog'],
      solution: ['cd ~', 'mkdir blog', 'cd blog', 'git init'],
    },
    quiz: [
      {
        q: '¿Dónde guarda Git la historia del repositorio?',
        options: ['En GitHub', 'En la carpeta oculta .git', 'En cada archivo, al final'],
        answer: 1,
        explain: 'Todo vive en .git, dentro de la carpeta del proyecto.',
      },
      {
        q: '¿Qué pasa si borras la carpeta .git?',
        options: ['Nada, Git la vuelve a crear', 'Se borran tus archivos', 'La carpeta deja de ser un repositorio y se pierde el historial'],
        answer: 2,
        explain: 'Tus archivos actuales se quedan, pero toda la historia desaparece.',
      },
    ],
    trainer: {
      objectives: ['Crear un repositorio con git init.', 'Saber qué es la carpeta .git.', 'Moverse por carpetas con cd, ls y pwd.'],
      mistakes: ['Ejecutar git init en la carpeta personal entera (~) y versionar todo el disco.', 'Crear un repositorio dentro de otro.'],
    },
  },
  {
    id: 'tres-areas',
    phase: 2,
    title: 'Las tres áreas de Git',
    minutes: 8,
    goal: 'Entender el directorio de trabajo, el área de preparación (staging) y el repositorio.',
    world: { dir: P },
    setup: (w) => run(w, 'git init'),
    panels: ['areas', 'graph'],
    theory: `
Este es **el concepto más importante de Git**. Tus cambios pasan por tres zonas:

1. **Directorio de trabajo**: los archivos tal y como los ves y editas.
2. **Área de preparación** (*staging* o *índice*): la lista de cambios que entrarán en la próxima foto. Los añades con \`git add\`.
3. **Repositorio**: la historia de fotos (commits) ya guardadas. Las creas con \`git commit\`.

\`\`\`
  Directorio de trabajo  ──git add──▶  Staging  ──git commit──▶  Repositorio
\`\`\`

¿Por qué un paso intermedio? Porque te deja elegir **qué** cambios van juntos en cada commit. Si has arreglado un error y además has empezado una función nueva, puedes guardarlos en commits separados.

> 💡 Abre la pestaña **Áreas** de la derecha y observa cómo se mueve el archivo en cada paso.
`,
    steps: [
      {
        text: 'Crea un archivo en el directorio de trabajo.',
        command: 'echo "Hola, Git" > saludo.txt',
        check: (w) => file(w, repo(w), 'saludo.txt') !== undefined,
        done: 'Aparece en «Directorio de trabajo» con una U: sin seguimiento (untracked). Git lo ve, pero no lo vigila.',
      },
      {
        text: 'Pásalo al área de preparación.',
        command: 'git add saludo.txt',
        check: (w) => tracked(w, repo(w), 'saludo.txt'),
        done: 'Ahora está en Staging con una A (añadido): entrará en el próximo commit.',
      },
      {
        text: 'Guarda la foto en el repositorio.',
        command: 'git commit -m "Añade saludo"',
        check: (w) => committed(w, repo(w), 'saludo.txt'),
        done: '¡Tu primer commit! El archivo ya está en el Repositorio y el grafo muestra un punto.',
      },
      {
        text: 'Modifica el archivo y fíjate en qué área aparece el cambio.',
        command: 'echo "Segunda línea" >> saludo.txt',
        check: (w) => !!status(w, repo(w))?.unstaged.some((c) => c.path === 'saludo.txt'),
        done: 'Está modificado (M) en el directorio de trabajo, pero no preparado: si haces commit ahora, este cambio no entrará.',
      },
    ],
    quiz: [
      {
        q: '¿Qué hace git add?',
        options: ['Guarda un commit', 'Pasa cambios del directorio de trabajo al área de preparación', 'Sube los cambios a GitHub'],
        answer: 1,
        explain: 'git add prepara cambios; git commit los guarda en la historia.',
      },
      {
        q: 'Modificas un archivo y haces git commit sin git add. ¿Qué pasa con ese cambio?',
        options: ['Entra en el commit', 'No entra: solo se guarda lo que está en staging', 'Se pierde'],
        answer: 1,
        explain: 'El cambio sigue en tu directorio de trabajo, pero el commit solo incluye lo preparado.',
      },
      {
        q: '¿Para qué sirve el área de preparación?',
        options: ['Para elegir qué cambios van juntos en el próximo commit', 'Para guardar copias de seguridad', 'Para compartir archivos con el equipo'],
        answer: 0,
        explain: 'Te permite construir commits con sentido, aunque hayas tocado muchas cosas.',
      },
    ],
    trainer: {
      objectives: ['Nombrar y explicar las tres áreas.', 'Relacionar git add y git commit con el paso entre áreas.'],
      mistakes: ['Pensar que git add guarda los cambios «para siempre».', 'Creer que el commit incluye todo lo modificado.'],
      tips: 'La analogía de la foto funciona bien: el staging es la gente que colocas delante de la cámara; el commit es pulsar el botón.',
    },
  },
  {
    id: 'git-status',
    phase: 2,
    title: 'git status y el ciclo de vida de un archivo',
    minutes: 7,
    goal: 'Leer git status e identificar el estado de cada archivo.',
    world: { dir: P },
    setup: (w) => run(w, 'git init', 'echo "# Proyecto" > README.md', 'git add . && git commit -m "Primer commit"', 'echo "- comprar dominio" > notas.txt'),
    theory: `
\`git status\` es tu brújula: úsalo **siempre** antes y después de cada paso. Un archivo puede estar:

| Estado | Significa | En git status |
|---|---|---|
| Sin seguimiento | Git no lo ha guardado nunca | *Untracked files* |
| Preparado | Su cambio entrará en el próximo commit | *Changes to be committed* |
| Modificado | Cambió desde el último commit pero no está preparado | *Changes not staged for commit* |
| Sin cambios | Igual que en el último commit | no aparece |

El formato corto \`git status -s\` muestra dos columnas: la primera es el staging y la segunda el directorio de trabajo. \`??\` = sin seguimiento, \`A\` = añadido, \`M\` = modificado.

> 💡 Lee también las líneas entre paréntesis: Git te sugiere el comando para el siguiente paso.
`,
    steps: [
      { text: 'Mira el estado del repositorio.', command: 'git status', check: (_w, c) => used(c, /^git\s+status$/), done: 'notas.txt aparece en «Untracked files».' },
      { text: 'Prepara notas.txt y vuelve a mirar.', command: 'git add notas.txt', check: (w) => staged(w, repo(w), 'notas.txt') },
      { text: 'Modifica README.md.', command: 'echo "Descripción del proyecto" >> README.md', check: (w) => !!status(w, repo(w))?.unstaged.some((c) => c.path === 'README.md') },
      { text: 'Usa el formato corto para verlo todo de un vistazo.', command: 'git status -s', check: (_w, c) => used(c, /^git\s+status\s+(-s|--short)/), done: '«A  notas.txt» (preparado) y « M README.md» (modificado sin preparar).' },
    ],
    challenge: {
      prompt: 'Deja el repositorio exactamente así: **tareas.txt** nuevo y preparado, **README.md** modificado pero **sin** preparar, y **borrador.txt** sin seguimiento.',
      setup: (w) => run(w, 'git init', 'echo "# Proyecto" > README.md', 'git add . && git commit -m "Primer commit"'),
      world: { dir: P },
      checks: [
        { label: 'tareas.txt está preparado como nuevo', test: (w) => !!status(w, repo(w))?.staged.some((c) => c.path === 'tareas.txt' && c.kind === 'new') },
        { label: 'README.md está modificado sin preparar', test: (w) => !!status(w, repo(w))?.unstaged.some((c) => c.path === 'README.md') && !staged(w, repo(w), 'README.md') },
        { label: 'borrador.txt está sin seguimiento', test: (w) => !!status(w, repo(w))?.untracked.includes('borrador.txt') },
      ],
      hints: ['Crea los archivos con echo "..." > nombre.', 'Solo hay que hacer git add de tareas.txt.'],
      solution: ['echo "- estudiar Git" > tareas.txt', 'git add tareas.txt', 'echo "más texto" >> README.md', 'echo "idea" > borrador.txt'],
    },
    quiz: [
      {
        q: 'En git status -s ves «?? foto.png». ¿Qué significa?',
        options: ['El archivo está en conflicto', 'El archivo no tiene seguimiento', 'El archivo se ha borrado'],
        answer: 1,
        explain: '?? indica un archivo que Git todavía no sigue.',
      },
      {
        q: 'Preparas un archivo y luego lo vuelves a modificar. ¿Qué entrará en el commit?',
        options: ['La versión que preparaste', 'La versión más reciente', 'Las dos'],
        answer: 0,
        explain: 'El staging guarda la versión del momento del git add. Para incluir lo nuevo, vuelve a hacer git add.',
      },
    ],
    trainer: {
      objectives: ['Interpretar las secciones de git status.', 'Usar git status -s.'],
      mistakes: ['No leer las sugerencias que da git status.', 'Pensar que un archivo preparado se actualiza solo si lo vuelves a modificar.'],
    },
  },
  {
    id: 'git-add',
    phase: 2,
    title: 'git add: preparar cambios',
    minutes: 6,
    goal: 'Preparar archivos sueltos, por patrón o todos a la vez.',
    world: { dir: P },
    setup: (w) =>
      run(
        w,
        'git init',
        'echo "# Web" > README.md',
        'git add . && git commit -m "Primer commit"',
        'echo "<h1>Inicio</h1>" > index.html',
        'echo "h1 { color: tomato; }" > estilos.css',
        'echo "p { margin: 0; }" > textos.css',
        'echo "console.log(1)" > app.js',
        'echo "contraseña: 1234" > notas-privadas.txt',
      ),
    theory: `
Formas de usar \`git add\`:

| Comando | Qué prepara |
|---|---|
| \`git add index.html\` | un archivo concreto |
| \`git add index.html app.js\` | varios archivos |
| \`git add *.css\` | todos los que encajan con el patrón |
| \`git add carpeta/\` | todo lo que hay en una carpeta |
| \`git add .\` | todo lo de la carpeta actual (y subcarpetas), incluidos borrados |
| \`git add -A\` | todos los cambios del repositorio |

> ⚠️ \`git add .\` es cómodo pero peligroso: puede colar archivos que no querías (contraseñas, archivos enormes…). Revisa siempre con \`git status\` antes de hacer commit. En la lección de .gitignore verás cómo evitarlo.
`,
    steps: [
      { text: 'Prepara solo index.html.', command: 'git add index.html', check: (w) => staged(w, repo(w), 'index.html') },
      { text: 'Prepara todas las hojas de estilo con un patrón.', command: 'git add *.css', check: (w) => staged(w, repo(w), 'estilos.css') && staged(w, repo(w), 'textos.css') },
      { text: 'Comprueba qué falta por preparar.', command: 'git status', check: (_w, c) => c.commands.filter((x) => /^git\s+status/.test(x)).length >= 1 },
    ],
    challenge: {
      prompt: 'Prepara **todos** los archivos nuevos **excepto** notas-privadas.txt, que nunca debe acabar en el repositorio.',
      checks: [
        { label: 'index.html, estilos.css, textos.css y app.js preparados', test: (w) => ['index.html', 'estilos.css', 'textos.css', 'app.js'].every((f) => staged(w, repo(w), f)) },
        { label: 'notas-privadas.txt sigue sin seguimiento', test: (w) => !tracked(w, repo(w), 'notas-privadas.txt') },
      ],
      hints: ['Puedes nombrar varios archivos en un solo git add.', 'Si se te cuela, sácalo del staging con git restore --staged notas-privadas.txt (o git rm --cached).'],
      solution: ['git add index.html estilos.css textos.css app.js'],
    },
    quiz: [
      {
        q: '¿Qué hace git add . ?',
        options: ['Prepara solo los archivos nuevos', 'Prepara todos los cambios de la carpeta actual y sus subcarpetas', 'Hace un commit de todo'],
        answer: 1,
        explain: 'Incluye nuevos, modificados y borrados dentro de la carpeta actual.',
      },
      {
        q: '¿Cuál es el riesgo de usar siempre git add . ?',
        options: ['Ninguno', 'Que entren archivos que no querías, como contraseñas', 'Que Git vaya más lento'],
        answer: 1,
        explain: 'Por eso hay que revisar con git status y usar .gitignore.',
      },
    ],
    trainer: {
      objectives: ['Preparar archivos de forma selectiva.', 'Usar patrones con git add.'],
      mistakes: ['Usar git add . por costumbre y subir secretos.', 'Olvidar que git add también registra borrados.'],
    },
  },
  {
    id: 'git-commit',
    phase: 2,
    title: 'git commit: guardar una instantánea',
    minutes: 7,
    goal: 'Crear commits con buenos mensajes y entender qué contiene cada uno.',
    world: { dir: P },
    setup: (w) => run(w, 'git init', 'echo "<h1>Inicio</h1>" > index.html', 'echo "h1 { color: tomato; }" > estilos.css', 'git add .'),
    theory: `
Un **commit** es una instantánea del proyecto. Cada commit tiene:

- Un **identificador** (hash), por ejemplo \`3f9c2a1\`: es único y lo calcula Git a partir del contenido.
- **Autor**, **correo** y **fecha**.
- Un **mensaje** que explica el cambio.
- Un enlace a su **commit padre** (el anterior). Así se forma la historia.

\`\`\`bash
git commit -m "Añade la portada"
\`\`\`

Atajo: \`git commit -am "mensaje"\` prepara **los archivos que ya tienen seguimiento** y hace el commit de una vez. Ojo: no incluye archivos nuevos.

> 💡 Un buen mensaje empieza con un verbo y dice **qué** hace el commit: «Añade formulario de contacto», «Corrige enlace roto del menú». Evita «cambios», «arreglos» o «asdf».

En la terminal real, \`git commit\` sin \`-m\` abre un editor para escribir el mensaje. En esta terminal simulada usa siempre \`-m\`.
`,
    steps: [
      { text: 'Guarda lo preparado en un commit.', command: 'git commit -m "Añade portada y estilos"', check: (w) => commits(w, repo(w)) >= 1, done: 'Mira el grafo: un punto con HEAD → main.' },
      { text: 'Modifica un archivo que ya tiene seguimiento.', command: 'echo "h2 { color: teal; }" >> estilos.css', check: (w) => !!status(w, repo(w))?.unstaged.length },
      { text: 'Prepara y guarda en un solo paso con -am.', command: 'git commit -am "Añade estilo para subtítulos"', check: (w) => commits(w, repo(w)) >= 2, done: 'Dos commits: el segundo apunta al primero como padre.' },
    ],
    challenge: {
      prompt: 'Haz **dos commits más**: uno que **añada** un archivo nuevo contacto.html y otro que **modifique** index.html. Usa mensajes que empiecen por un verbo.',
      checks: [
        { label: 'Hay al menos 4 commits', test: (w) => commits(w, repo(w)) >= 4 },
        { label: 'contacto.html está en el último commit', test: (w) => committed(w, repo(w), 'contacto.html') },
        { label: 'No quedan cambios sin guardar', test: (w) => isClean(w, repo(w)) },
        { label: 'Los mensajes no están vacíos ni son «cambios»', test: (w) => messages(w, repo(w)).every((m) => m.trim().length > 3 && !/^(cambios?|arreglos?|asdf|update)$/i.test(m.trim())) },
      ],
      hints: ['git commit -am no incluye archivos nuevos: para contacto.html necesitas git add.', 'Haz un commit para cada cambio.'],
      solution: ['echo "<p>Escríbenos</p>" > contacto.html', 'git add contacto.html', 'git commit -m "Añade página de contacto"', 'echo "<p>Bienvenida</p>" >> index.html', 'git commit -am "Añade texto de bienvenida"'],
    },
    quiz: [
      {
        q: '¿Qué NO forma parte de un commit?',
        options: ['El mensaje', 'El commit padre', 'Los archivos que no estaban preparados'],
        answer: 2,
        explain: 'El commit solo incluye la instantánea del staging.',
      },
      {
        q: 'git commit -am "..." con un archivo nuevo sin seguimiento…',
        options: ['lo incluye', 'no lo incluye: -a solo prepara archivos que ya tienen seguimiento', 'da error'],
        answer: 1,
        explain: 'Los archivos nuevos siempre necesitan un git add explícito la primera vez.',
      },
      {
        q: '¿Cuál es el mejor mensaje?',
        options: ['cambios', 'Corrige el enlace roto del menú', 'he tocado varias cosas del menú y algo más'],
        answer: 1,
        explain: 'Corto, en imperativo y explica qué hace el commit.',
      },
    ],
    trainer: {
      objectives: ['Crear commits con -m y -am.', 'Describir qué contiene un commit (hash, autor, fecha, mensaje, padre).'],
      mistakes: ['Escribir el mensaje sin comillas: git commit -m Mi mensaje.', 'Esperar que -am incluya archivos nuevos.'],
    },
  },
  {
    id: 'git-log',
    phase: 2,
    title: 'git log: explorar la historia',
    minutes: 6,
    goal: 'Consultar la historia de commits de varias formas.',
    world: { dir: P },
    setup: (w) =>
      run(
        w,
        'git init',
        'echo "# Recetario" > README.md',
        'git add . && git commit -m "Crea el recetario"',
        'git config user.name "Marta Ruiz"',
        'echo "Tortilla" > tortilla.md',
        'git add . && git commit -m "Añade receta de tortilla"',
        'echo "Gazpacho" > gazpacho.md',
        'git add . && git commit -m "Añade receta de gazpacho"',
        'git config --unset user.name',
        'echo "Con cebolla" >> tortilla.md',
        'git commit -am "Añade cebolla a la tortilla"',
        'echo "Índice de recetas" >> README.md',
        'git commit -am "Actualiza el índice"',
      ),
    theory: `
\`git log\` muestra la historia, del commit más reciente al más antiguo:

| Comando | Muestra |
|---|---|
| \`git log\` | todo: hash completo, autor, fecha y mensaje |
| \`git log --oneline\` | una línea por commit |
| \`git log -n 3\` | solo los 3 últimos |
| \`git log --oneline --graph --all\` | dibujo del grafo con todas las ramas |
| \`git log --author="Marta"\` | commits de una persona |
| \`git log -- tortilla.md\` | commits que tocaron un archivo |
| \`git show <hash>\` | un commit con sus cambios |

Puedes referirte a commits por su hash (basta con los 7 primeros caracteres) o de forma relativa: \`HEAD\` es el commit actual, \`HEAD~1\` el anterior, \`HEAD~2\` el de antes…

> 💡 **HEAD** es «dónde estás ahora». Normalmente apunta a una rama (main), que a su vez apunta al último commit.
`,
    steps: [
      { text: 'Mira la historia completa.', command: 'git log', check: (_w, c) => used(c, /^git\s+log$/) },
      { text: 'Ahora en formato compacto.', command: 'git log --oneline', check: (_w, c) => used(c, /^git\s+log\b.*--oneline/) },
      { text: 'Muestra el commit anterior al actual con sus cambios.', command: 'git show HEAD~1', check: (_w, c) => used(c, /^git\s+show\s+\S+/) },
    ],
    challenge: {
      prompt: 'Averigua con git log qué commits hizo **Marta Ruiz** y muestra solo los que tocaron **tortilla.md**. Usa las opciones --author y la ruta del archivo.',
      checks: [
        { label: 'Has filtrado por autora', test: (_w, c) => used(c, /^git\s+log\b.*--author[= ]/) },
        { label: 'Has filtrado por archivo', test: (_w, c) => used(c, /^git\s+log\b.*tortilla\.md/) },
      ],
      hints: ['git log --author="Marta"', 'git log -- tortilla.md (o git log --oneline tortilla.md)'],
      solution: ['git log --oneline --author="Marta"', 'git log --oneline -- tortilla.md'],
    },
    quiz: [
      {
        q: '¿Qué es HEAD~2?',
        options: ['El segundo commit de la historia', 'Dos commits antes del actual', 'La rama número 2'],
        answer: 1,
        explain: '~n retrocede n commits siguiendo el primer padre.',
      },
      {
        q: '¿Cuántos caracteres del hash suelen bastar para referirse a un commit?',
        options: ['Los 40', 'Los 7 primeros (o los que hagan falta para que no sea ambiguo)', 'Solo el primero'],
        answer: 1,
        explain: 'Git acepta prefijos únicos; 7 caracteres es lo habitual.',
      },
    ],
    trainer: {
      objectives: ['Usar git log con --oneline, -n, --author y rutas.', 'Referirse a commits con HEAD~n y hashes cortos.'],
      mistakes: ['Confundir HEAD~1 (anterior) con el primer commit.', 'No saber salir del paginador en la terminal real (tecla q).'],
      tips: 'En la terminal real, git log abre un paginador: se sale con q. Coméntalo, porque bloquea a mucha gente.',
    },
  },
  {
    id: 'git-diff',
    phase: 2,
    title: 'git diff: ver qué ha cambiado',
    minutes: 7,
    goal: 'Comparar el directorio de trabajo, el staging y los commits.',
    world: { dir: P },
    setup: (w) =>
      run(
        w,
        'git init',
        'echo -e "<h1>Mi tienda</h1>\\n<p>Precios bajos</p>\\n<a href=\\"contacto.html\\">Contacto</a>" > index.html',
        'echo -e "body { font-family: sans-serif; }\\nh1 { color: navy; }" > estilos.css',
        'git add . && git commit -m "Primera versión"',
        'echo -e "<h1>Mi tienda online</h1>\\n<p>Precios bajos</p>\\n<a href=\\"contacto.html\\">Contacto</a>\\n<p>Envío gratis</p>" > index.html',
        'echo -e "body { font-family: sans-serif; }\\nh1 { color: crimson; }" > estilos.css',
      ),
    theory: `
\`git diff\` enseña las diferencias línea a línea:

| Comando | Compara |
|---|---|
| \`git diff\` | directorio de trabajo ↔ staging (lo que **aún no** has preparado) |
| \`git diff --staged\` | staging ↔ último commit (lo que **entrará** en el commit) |
| \`git diff HEAD~1 HEAD\` | dos commits |
| \`git diff main otra-rama\` | dos ramas |

Cómo leerlo:
\`\`\`
@@ -1,3 +1,4 @@
-<h1>Mi tienda</h1>
+<h1>Mi tienda online</h1>
 <p>Precios bajos</p>
\`\`\`
- Las líneas con **-** (rojo) se han quitado; con **+** (verde) se han añadido. Un cambio en una línea es «quitar la vieja y añadir la nueva».
- \`@@ -1,3 +1,4 @@\` indica en qué líneas está el bloque.

> 💡 Costumbre sana: \`git diff --staged\` justo antes de cada commit, para ver exactamente qué vas a guardar.
`,
    steps: [
      { text: 'Mira los cambios que aún no has preparado.', command: 'git diff', check: (_w, c) => used(c, /^git\s+diff$/), done: 'Hay cambios en index.html y en estilos.css.' },
      { text: 'Prepara solo estilos.css.', command: 'git add estilos.css', check: (w) => staged(w, repo(w), 'estilos.css') },
      { text: 'Vuelve a ejecutar git diff: estilos.css ya no aparece, porque está preparado.', command: 'git diff', check: (_w, c) => c.commands.filter((x) => /^git\s+diff$/.test(x)).length >= 2 },
      { text: 'Mira lo que entrará en el próximo commit.', command: 'git diff --staged', check: (_w, c) => used(c, /^git\s+diff\s+(--staged|--cached)/) },
    ],
    challenge: {
      prompt: 'Guarda en un commit **solo** el cambio de index.html (estilos.css debe quedarse fuera del commit, aunque sea sin preparar), y después compara ese commit con el anterior usando git diff.',
      checks: [
        { label: 'El último commit cambia index.html', test: (w) => /online/.test(w.objects[repo(w)?.branches.main ?? '']?.tree['index.html'] ?? '') },
        { label: 'El último commit no incluye el cambio de estilos.css', test: (w) => /navy/.test(w.objects[repo(w)?.branches.main ?? '']?.tree['estilos.css'] ?? '') },
        { label: 'Has comparado dos commits con git diff', test: (_w, c) => used(c, /^git\s+diff\s+\S+(\s+|\.\.)\S+/) },
      ],
      hints: ['Si estilos.css está preparado, sácalo con git restore --staged estilos.css.', 'Compara con git diff HEAD~1 HEAD.'],
      solution: ['git restore --staged estilos.css', 'git add index.html', 'git commit -m "Actualiza el título y añade envío gratis"', 'git diff HEAD~1 HEAD'],
    },
    quiz: [
      {
        q: 'Has hecho git add de todo. ¿Qué muestra git diff (sin opciones)?',
        options: ['Todos los cambios', 'Nada: no hay diferencias entre el trabajo y el staging', 'Un error'],
        answer: 1,
        explain: 'git diff compara con el staging; si todo está preparado, no hay diferencias.',
      },
      {
        q: '¿Qué comando muestra lo que entrará en el próximo commit?',
        options: ['git diff', 'git diff --staged', 'git log'],
        answer: 1,
        explain: '--staged (o --cached) compara el staging con el último commit.',
      },
    ],
    trainer: {
      objectives: ['Distinguir git diff y git diff --staged.', 'Leer un diff unificado.'],
      mistakes: ['Pensar que git diff vacío significa que no hay cambios (pueden estar preparados).'],
    },
  },
  {
    id: 'gitignore',
    phase: 2,
    title: '.gitignore: archivos que Git debe ignorar',
    minutes: 8,
    goal: 'Evitar que entren en el repositorio dependencias, secretos y archivos generados.',
    world: { dir: P },
    setup: (w) =>
      run(
        w,
        'git init',
        'mkdir src',
        'echo "import x from \'y\'" > src/app.js',
        'mkdir node_modules',
        'echo "// 3000 archivos de dependencias" > node_modules/react.js',
        'echo "API_KEY=secreta" > .env',
        'echo "error en línea 3" > debug.log',
        'mkdir dist',
        'echo "código compilado" > dist/app.min.js',
      ),
    theory: `
Hay archivos que **nunca** deberían estar en un repositorio:

- **Dependencias** que se pueden descargar (\`node_modules/\`).
- **Secretos**: contraseñas y claves (\`.env\`).
- **Archivos generados**: compilaciones (\`dist/\`), registros (\`*.log\`), archivos del sistema (\`.DS_Store\`, \`Thumbs.db\`).

Se listan en un archivo llamado **.gitignore** en la raíz del repositorio, un patrón por línea:

\`\`\`
node_modules/
.env
*.log
dist/
!importante.log
\`\`\`

| Patrón | Ignora |
|---|---|
| \`*.log\` | cualquier archivo que acabe en .log |
| \`dist/\` | la carpeta dist y todo su contenido |
| \`/config.json\` | solo el config.json de la raíz |
| \`!importante.log\` | excepción: este sí se sigue |
| \`# texto\` | comentario |

> ⚠️ .gitignore solo afecta a archivos **sin seguimiento**. Si ya hiciste commit de un archivo, ignorarlo no lo saca del repositorio: hay que usar \`git rm --cached archivo\`.

El propio .gitignore **sí** se guarda en el repositorio, para que todo el equipo ignore lo mismo.
`,
    steps: [
      { text: 'Mira el estado: cuánto ruido.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) },
      { text: 'Ignora la carpeta de dependencias.', command: 'echo "node_modules/" > .gitignore', check: (w) => /node_modules/.test(file(w, repo(w), '.gitignore') ?? '') },
      {
        text: 'Añade el resto de reglas (fíjate en el >> para añadir líneas): `.env`, `*.log` y `dist/`.',
        command: 'echo ".env" >> .gitignore',
        check: (w) => {
          const s = status(w, repo(w));
          return !!s && ['.env', 'debug.log', 'dist/app.min.js'].every((f) => s.ignored.includes(f));
        },
        solve: ['echo ".env" >> .gitignore', 'echo "*.log" >> .gitignore', 'echo "dist/" >> .gitignore'],
        done: 'git status ya solo muestra .gitignore y src/.',
      },
      { text: 'Guarda .gitignore y el código en un commit.', command: 'git add . && git commit -m "Añade .gitignore y código fuente"', check: (w) => committed(w, repo(w), '.gitignore') && committed(w, repo(w), 'src/app.js') && !committed(w, repo(w), '.env') },
    ],
    challenge: {
      prompt: 'En este proyecto se generan muchos .log, pero **importante.log** debe guardarse. Configura .gitignore para ignorar todos los .log **menos** ese y haz commit de .gitignore e importante.log.',
      world: { dir: P },
      setup: (w) => run(w, 'git init', 'echo "a" > app.log', 'echo "b" > errores.log', 'echo "registro de auditoría" > importante.log', 'echo "x" > index.html', 'git add index.html', 'git commit -m "Primer commit"'),
      checks: [
        { label: 'app.log y errores.log están ignorados', test: (w) => ['app.log', 'errores.log'].every((f) => status(w, repo(w))?.ignored.includes(f)) },
        { label: 'importante.log está en el último commit', test: (w) => committed(w, repo(w), 'importante.log') },
        { label: '.gitignore está en el último commit', test: (w) => committed(w, repo(w), '.gitignore') },
      ],
      hints: ['La regla de excepción empieza por !', 'El orden importa: primero *.log y después !importante.log.'],
      solution: ['echo "*.log" > .gitignore', 'echo "!importante.log" >> .gitignore', 'git add .', 'git commit -m "Ignora los logs salvo el de auditoría"'],
    },
    quiz: [
      {
        q: 'Ya hiciste commit de .env y ahora lo añades a .gitignore. ¿Qué pasa?',
        options: ['Desaparece del repositorio', 'Sigue en el repositorio: hay que sacarlo con git rm --cached .env', 'Git lo borra de tu disco'],
        answer: 1,
        explain: '.gitignore solo afecta a archivos sin seguimiento.',
      },
      {
        q: '¿Debe guardarse el propio .gitignore en el repositorio?',
        options: ['Sí, así todo el equipo ignora lo mismo', 'No, es personal', 'Da igual'],
        answer: 0,
        explain: 'Se versiona como cualquier otro archivo del proyecto.',
      },
      {
        q: '¿Qué ignora el patrón «dist/»?',
        options: ['Un archivo llamado dist', 'La carpeta dist y todo lo que contiene', 'Todos los archivos que empiezan por dist'],
        answer: 1,
        explain: 'La barra final indica que es una carpeta.',
      },
    ],
    trainer: {
      objectives: ['Escribir reglas de .gitignore, incluidas excepciones.', 'Saber que .gitignore no afecta a archivos ya versionados.'],
      mistakes: ['Subir .env con claves reales: si pasa, hay que cambiar las claves, no basta con borrarlas.', 'Usar > en lugar de >> y sobrescribir el .gitignore.'],
      tips: 'gitignore.io y las plantillas de GitHub generan buenos .gitignore por lenguaje.',
    },
  },
];
