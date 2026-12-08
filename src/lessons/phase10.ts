import { ghCommitFiles, run, type World } from '../engine';
import { branchExists, committed, contains, file, headMsg, isClean, messages, onBranch, remoteBranch, repoOf, used } from './checks';
import type { Lesson } from './types';
import { withGitHub, withHistory } from './scenarios';

const P = 'proyecto';
const FULL = 'alumno/proyecto';
const repo = (w: World) => repoOf(w, P);
const detached = (w: World) => repo(w)?.head.kind === 'detached';
const tipOf = (w: World, branch: string) => {
  const id = repo(w)?.branches[branch];
  return id ? w.objects[id] : undefined;
};

export const PHASE10: Lesson[] = [
  {
    id: 'reflog',
    phase: 10,
    title: 'git reflog: la caja negra de Git',
    minutes: 9,
    goal: 'Recuperar commits «perdidos» tras un reset --hard.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<p>Contacto</p>" > contacto.html', 'git add . && git commit -m "Añade contacto"', 'echo "<p>Blog</p>" > blog.html', 'git add . && git commit -m "Añade blog"', 'git reset --hard HEAD~2');
    },
    theory: `
Alguien ha hecho \`git reset --hard HEAD~2\` y han desaparecido dos commits. **No cunda el pánico**: casi nada se pierde de verdad en Git.

El **reflog** es un diario de **todos los sitios por los que ha pasado HEAD**: commits, cambios de rama, resets, rebases… Aunque un commit ya no esté en ninguna rama, el reflog lo recuerda (normalmente durante 90 días).

\`\`\`
git reflog
a1b2c3d HEAD@{0}: reset: moving to HEAD~2
e4f5a6b HEAD@{1}: commit: Añade blog
…
\`\`\`

Para volver a un punto anterior, usa su hash o su posición:

\`\`\`
git reset --hard HEAD@{1}
\`\`\`

> 💡 Los commits «perdidos» aparecen en gris en el grafo: siguen existiendo.

> ⚠️ Lo que **nunca** estuvo en un commit (cambios sin guardar descartados con restore o reset --hard) no está en el reflog.
`,
    steps: [
      { text: 'Mira el historial: faltan los commits de contacto y blog.', command: 'git log --oneline', check: (_w, c) => used(c, /^git\s+log/) },
      { text: 'Consulta el reflog.', command: 'git reflog', check: (_w, c) => used(c, /^git\s+reflog/), done: 'HEAD@{1} es el commit «Añade blog», justo antes del reset.' },
      {
        text: 'Vuelve a ese punto.',
        command: 'git reset --hard HEAD@{1}',
        check: (w) => headMsg(w, repo(w)) === 'Añade blog' && file(w, repo(w), 'contacto.html') !== undefined,
        done: '¡Recuperados! Los dos commits vuelven a estar en main.',
      },
    ],
    challenge: {
      prompt: 'Al reorganizar tus commits has borrado el commit «Añade tienda» por error. Recupera main tal y como estaba **antes** del rebase.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "<p>Tienda</p>" > tienda.html', 'git add . && git commit -m "Añade tienda"', 'echo "<p>FAQ</p>" > faq.html', 'git add . && git commit -m "Añade FAQ"');
        // simula un rebase que se «comió» el commit de la tienda
        run(w, 'git reset --hard HEAD~2', 'git cherry-pick ORIG_HEAD');
      },
      checks: [
        { label: 'main vuelve a tener «Añade tienda»', test: (w) => messages(w, repo(w)).includes('Añade tienda') && committed(w, repo(w), 'tienda.html') },
        { label: 'Y también «Añade FAQ»', test: (w) => committed(w, repo(w), 'faq.html') && onBranch(repo(w), 'main') },
      ],
      hints: ['git reflog y busca la última entrada «commit: Añade FAQ» anterior al reset.', 'Fíjate en que hay dos commits «Añade FAQ»: el bueno es el más antiguo.'],
      solution: ['git reset --hard HEAD@{2}'],
    },
    quiz: [
      {
        q: '¿Qué registra git reflog?',
        options: ['Los commits de GitHub', 'Todos los movimientos de HEAD en tu repositorio local', 'Los archivos borrados'],
        answer: 1,
        explain: 'Es local: no se sube a GitHub.',
      },
      {
        q: '¿Puede reflog recuperar cambios que nunca estuvieron en un commit?',
        options: ['Sí', 'No'],
        answer: 1,
        explain: 'Solo recuerda commits. Por eso conviene hacer commits a menudo.',
      },
    ],
    trainer: {
      objectives: ['Usar el reflog como red de seguridad.'],
      mistakes: ['Confundir HEAD~1 (padre) con HEAD@{1} (posición anterior en el reflog).'],
      tips: 'Haced el ejercicio de «romperlo todo a propósito» y recuperarlo: quita mucho miedo.',
    },
  },
  {
    id: 'rama-borrada',
    phase: 10,
    title: 'Recuperar una rama borrada',
    minutes: 7,
    goal: 'Recuperar una rama borrada con -D usando el reflog.',
    setup: (w) => {
      withHistory(w);
      run(w, 'git switch -c blog', 'echo "<h2>Blog</h2>" > blog.html', 'git add . && git commit -m "Añade blog"', 'echo "<p>Primera entrada</p>" >> blog.html', 'git commit -am "Primera entrada del blog"', 'git switch main', 'git branch -D blog');
    },
    theory: `
Borraste una rama con \`git branch -D\` y resulta que la necesitabas. Borrar una rama solo borra **la etiqueta**: los commits siguen ahí, y el reflog sabe dónde estaba.

1. \`git reflog\` y busca el último commit de esa rama (o el momento en que saliste de ella: «checkout: moving from blog to main»).
2. Vuelve a crear la rama en ese commit:

\`\`\`
git branch blog <hash>        # o git branch blog HEAD@{1}
\`\`\`

Git, cuando borras una rama, también te dice su hash: \`Deleted branch blog (was e4f5a6b).\` ¡Apúntalo!
`,
    steps: [
      { text: 'Busca en el reflog el último commit de la rama blog.', command: 'git reflog', check: (_w, c) => used(c, /^git\s+reflog/) },
      {
        text: 'HEAD@{1} es «Primera entrada del blog». Vuelve a crear la rama ahí.',
        command: 'git branch blog HEAD@{1}',
        check: (w) => tipOf(w, 'blog')?.message === 'Primera entrada del blog',
        done: 'La rama ha vuelto con sus dos commits.',
      },
      { text: 'Compruébalo.', command: 'git log --oneline blog', check: (_w, c) => used(c, /^git\s+log.*blog/) },
    ],
    challenge: {
      prompt: 'Has borrado la rama **tienda** (tenía 2 commits) y después has hecho un commit en main. Recupera la rama **tienda** con sus dos commits.',
      setup: (w) => {
        withHistory(w);
        run(
          w,
          'git switch -c tienda',
          'echo "<p>Tienda</p>" > tienda.html',
          'git add . && git commit -m "Añade tienda"',
          'echo "<p>Carrito</p>" > carrito.html',
          'git add . && git commit -m "Añade carrito"',
          'git switch main',
          'git branch -D tienda',
          'echo "Notas" >> README.md',
          'git commit -am "Notas en el README"',
        );
      },
      checks: [
        { label: 'Existe la rama tienda', test: (w) => branchExists(repo(w), 'tienda') },
        { label: 'Su último commit es «Añade carrito»', test: (w) => tipOf(w, 'tienda')?.message === 'Añade carrito' },
      ],
      hints: ['git reflog: el commit «Añade carrito» está unas posiciones atrás.', 'Ahora es HEAD@{2}.'],
      solution: ['git branch tienda HEAD@{2}'],
    },
    quiz: [
      {
        q: 'Al borrar una rama con -D, ¿se borran sus commits?',
        options: ['Sí, al momento', 'No: solo se borra la etiqueta; los commits siguen accesibles desde el reflog'],
        answer: 1,
        explain: 'Con el tiempo, Git limpia los commits que nadie referencia.',
      },
      {
        q: '¿Qué comando recrea la rama en un commit concreto?',
        options: ['git branch nombre <hash>', 'git restore nombre', 'git revert nombre'],
        answer: 0,
        explain: 'git branch acepta el commit donde crear la rama.',
      },
    ],
    trainer: {
      objectives: ['Recuperar ramas borradas.'],
      mistakes: ['Usar el hash equivocado del reflog: comprobad con git log antes.'],
    },
  },
  {
    id: 'detached-head',
    phase: 10,
    title: 'HEAD separado (detached HEAD)',
    minutes: 7,
    goal: 'Entender el estado «detached HEAD» y salvar el trabajo hecho en él.',
    setup: (w) => {
      withHistory(w);
      run(w, 'git checkout HEAD~1', 'echo "experimento" > prueba.txt', 'git add . && git commit -m "Experimento"');
    },
    theory: `
Si haces \`git checkout <hash>\` (o \`git switch --detach\`), HEAD apunta **directamente a un commit**, no a una rama. Es el estado **detached HEAD**. Sirve para mirar versiones antiguas.

El peligro: si haces commits ahí, **no pertenecen a ninguna rama**. Al cambiar de rama, se quedan huérfanos (aunque el reflog los recuerde).

La solución es fácil: **crea una rama** donde estás.

\`\`\`
git switch -c experimento
\`\`\`

Si solo estabas mirando, vuelve con \`git switch main\` (o \`git switch -\`).
`,
    steps: [
      { text: 'Mira el estado: Git avisa de que HEAD está separado.', command: 'git status', check: (w, c) => detached(w) && used(c, /^git\s+status/) },
      {
        text: 'Salva el commit «Experimento» creando una rama aquí.',
        command: 'git switch -c experimento',
        check: (w) => onBranch(repo(w), 'experimento') && tipOf(w, 'experimento')?.message === 'Experimento',
        done: 'HEAD ya apunta a una rama. El experimento está a salvo.',
      },
      { text: 'Vuelve a main.', command: 'git switch main', check: (w) => onBranch(repo(w), 'main') && branchExists(repo(w), 'experimento') },
    ],
    challenge: {
      prompt: 'Estabas en detached HEAD, hiciste un commit «Prueba de colores» y luego volviste a main **sin crear rama**. Recupéralo en una rama llamada **colores**.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git checkout HEAD~1', 'echo "body { background: pink; }" > estilos.css', 'git add . && git commit -m "Prueba de colores"', 'git switch main');
      },
      checks: [
        { label: 'Existe la rama colores con «Prueba de colores»', test: (w) => tipOf(w, 'colores')?.message === 'Prueba de colores' },
        { label: 'Estás en una rama (no en detached HEAD)', test: (w) => !detached(w) },
      ],
      hints: ['El reflog recuerda el commit.', 'git branch colores HEAD@{1}'],
      solution: ['git branch colores HEAD@{1}'],
    },
    quiz: [
      {
        q: '¿Qué significa «detached HEAD»?',
        options: ['Que el repositorio está roto', 'Que HEAD apunta a un commit, no a una rama', 'Que has perdido la conexión con GitHub'],
        answer: 1,
        explain: 'Es un estado normal para explorar versiones antiguas.',
      },
      {
        q: 'Has hecho commits en detached HEAD y quieres conservarlos. ¿Qué haces?',
        options: ['git switch -c nueva-rama', 'git reset --hard', 'Nada, ya están guardados en main'],
        answer: 0,
        explain: 'Una rama les da un nombre y los protege.',
      },
    ],
    trainer: {
      objectives: ['Reconocer y salir del estado detached HEAD.'],
      mistakes: ['Asustarse por el mensaje largo de Git: leedlo juntos en voz alta.'],
    },
  },
  {
    id: 'commit-rama-equivocada',
    phase: 10,
    title: 'Hice commit en la rama equivocada',
    minutes: 7,
    goal: 'Mover commits hechos en main a una rama nueva.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<p>Tienda</p>" > tienda.html', 'git add . && git commit -m "Empieza la tienda"', 'echo "<p>Carrito</p>" >> tienda.html', 'git commit -am "Añade carrito"');
    },
    theory: `
Clásico: has hecho dos commits **en main** cuando querías hacerlos en una rama. Si **todavía no has hecho push**, se arregla en tres comandos:

\`\`\`
git branch tienda          # 1. una rama que apunte a tus commits
git reset --hard HEAD~2    # 2. main retrocede 2 commits
git switch tienda          # 3. sigue trabajando en la rama
\`\`\`

La rama nueva conserva los commits; main vuelve a donde estaba.

¿Y si los commits debían ir a una rama **que ya existe**? Entonces: \`git switch esa-rama\`, \`git cherry-pick\` de los commits, y vuelve a main para hacer el reset.

> ⚠️ Si ya habías hecho push de main, no uses reset: mejor \`git revert\`.
`,
    steps: [
      { text: 'Crea una rama que guarde tus commits.', command: 'git branch tienda', check: (w) => tipOf(w, 'tienda')?.message === 'Añade carrito' },
      { text: 'Devuelve main a donde estaba antes de tus dos commits.', command: 'git reset --hard HEAD~2', check: (w) => tipOf(w, 'main')?.message === 'Añade estilos' && tipOf(w, 'tienda')?.message === 'Añade carrito' },
      { text: 'Cámbiate a la rama.', command: 'git switch tienda', check: (w) => onBranch(repo(w), 'tienda'), done: 'Todo en su sitio: main limpia y tus commits en tienda.' },
    ],
    challenge: {
      prompt: 'Has hecho un commit «Arregla menú móvil» en **main**, pero debía ir a la rama **movil**, que ya existe. Llévalo a movil y deja main como estaba.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git branch movil', 'echo "@media (max-width: 600px) { nav { display: none; } }" >> estilos.css', 'git commit -am "Arregla menú móvil"');
      },
      checks: [
        { label: 'movil tiene el commit «Arregla menú móvil»', test: (w) => tipOf(w, 'movil')?.message === 'Arregla menú móvil' },
        { label: 'main ya no lo tiene', test: (w) => tipOf(w, 'main')?.message === 'Añade estilos' },
        { label: 'No queda nada pendiente', test: (w) => isClean(w, repo(w)) && !repo(w)?.op },
      ],
      hints: ['git switch movil y git cherry-pick main.', 'Vuelve a main y git reset --hard HEAD~1.'],
      solution: ['git switch movil', 'git cherry-pick main', 'git switch main', 'git reset --hard HEAD~1'],
    },
    quiz: [
      {
        q: 'Hiciste 2 commits en main sin push y querías una rama nueva. ¿Qué haces primero?',
        options: ['git reset --hard HEAD~2', 'git branch nueva', 'git push'],
        answer: 1,
        explain: 'Primero creas la rama para no perder los commits; luego mueves main.',
      },
      {
        q: 'Y si ya habías hecho push de main…',
        options: ['Uso reset igualmente', 'Mejor git revert, para no reescribir historia compartida'],
        answer: 1,
        explain: 'reset + push --force rompería el trabajo del resto.',
      },
    ],
    trainer: {
      objectives: ['Mover commits a otra rama.'],
      mistakes: ['Hacer el reset antes de crear la rama.'],
    },
  },
  {
    id: 'deshacer-merge-push',
    phase: 10,
    title: 'Deshacer algo que ya está en GitHub',
    minutes: 8,
    goal: 'Revertir un merge ya publicado sin reescribir la historia.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
      run(w, 'git switch -c rediseno', 'echo "body { background: black; color: black; }" > estilos.css', 'git commit -am "Rediseño oscuro"', 'git switch main', 'git merge --no-ff rediseno -m "Fusiona el rediseño"', 'git push');
    },
    panels: ['graph', 'areas', 'github'],
    theory: `
Has fusionado y subido un rediseño… y la web es ilegible (¡letra negra sobre fondo negro!). Como ya está en GitHub, **no reescribas la historia**: crea un commit que deshaga el cambio con \`git revert\`.

Para revertir un **commit de merge**, Git necesita saber qué padre era la línea principal. Casi siempre es el primero (main):

\`\`\`
git revert -m 1 HEAD
git push
\`\`\`

**Resumen de herramientas para deshacer:**

| Situación | Herramienta |
|---|---|
| Cambios sin commit | \`git restore\` |
| Último commit, sin push | \`git commit --amend\` o \`git reset\` |
| Commits sin push | \`git reset\` / \`git rebase -i\` |
| Commits ya publicados | \`git revert\` |
| «Lo he perdido» | \`git reflog\` |
`,
    steps: [
      { text: 'Mira la historia: el último commit es un merge.', command: 'git log --oneline --graph', check: (_w, c) => used(c, /^git\s+log/) },
      {
        text: 'Revierte el merge tomando main (padre 1) como línea principal.',
        command: 'git revert -m 1 HEAD',
        check: (w) => file(w, repo(w), 'estilos.css') === 'body { margin: 0; }\n' && /^Revert/.test(headMsg(w, repo(w))),
        done: 'Un commit nuevo deshace el rediseño. La historia no se ha reescrito.',
      },
      { text: 'Súbelo.', command: 'git push', check: (w) => remoteBranch(w, FULL, 'main') === repo(w)?.branches.main },
    ],
    challenge: {
      prompt: 'Leo subió a main un commit «Borra el aviso legal» que no debía. **Tú** tienes que deshacerlo **sin reescribir la historia** y dejarlo subido a GitHub.',
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        run(w, 'echo "<p>Aviso legal</p>" > aviso.html', 'git add . && git commit -m "Añade aviso legal"', 'git push');
        ghCommitFiles(w, FULL, 'main', { 'aviso.html': null }, 'Borra el aviso legal', 'leo');
      },
      checks: [
        { label: 'GitHub vuelve a tener aviso.html', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && 'aviso.html' in w.objects[id].tree; } },
        { label: 'El commit de Leo sigue en la historia (no se ha reescrito)', test: (w) => { const id = remoteBranch(w, FULL, 'main'); return !!id && messages(w, { ...repo(w)!, head: { kind: 'detached', id } }).includes('Borra el aviso legal'); } },
        { label: 'Tu main coincide con GitHub', test: (w) => remoteBranch(w, FULL, 'main') === repo(w)?.branches.main },
      ],
      hints: ['Primero git pull para tener el commit de Leo.', 'git revert HEAD y git push.'],
      solution: ['git pull', 'git revert HEAD', 'git push'],
    },
    quiz: [
      {
        q: '¿Qué herramienta usas para deshacer un commit que ya está en GitHub?',
        options: ['git reset --hard y push --force', 'git revert', 'git restore'],
        answer: 1,
        explain: 'revert añade un commit nuevo; no reescribe nada.',
      },
      {
        q: '¿Qué significa -m 1 al revertir un merge?',
        options: ['Revertir solo 1 archivo', 'Tomar el primer padre (la rama principal) como referencia', 'Escribir un mensaje'],
        answer: 1,
        explain: 'Se deshacen los cambios que trajo la otra rama.',
      },
    ],
    trainer: {
      objectives: ['Revertir cambios publicados, incluidos merges.', 'Elegir la herramienta de deshacer adecuada.'],
      mistakes: ['Usar push --force en main compartida.'],
    },
  },
  {
    id: 'reto-final',
    phase: 10,
    title: 'Reto final',
    minutes: 15,
    goal: 'Demostrar todo lo aprendido en un único escenario.',
    setup: (w) => {
      Object.assign(w, withGitHub(true));
    },
    panels: ['graph', 'areas', 'github'],
    theory: `
Es la hora de la verdad. En este reto vas a combinar ramas, conflictos, GitHub y rescate.

No hay pasos guiados: lee el enunciado, planifica y usa la terminal y la pestaña GitHub. Tienes pistas si te atascas.

> 💡 Recuerda tus mejores amigos: \`git status\`, \`git log --oneline --graph --all\` y \`git reflog\`.

¡Mucha suerte! 🍀
`,
    steps: [{ text: 'Empieza por mirar el estado del repositorio.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) }],
    challenge: {
      prompt: `Situación: tu compañera Sofía ha subido a GitHub un cambio en **index.html**. Tú, sin hacer pull, creaste la rama **portada**, cambiaste la misma línea y además, por error, borraste la rama **ideas** (con un commit «Lluvia de ideas»).

Objetivos:
1. Recupera la rama **ideas**.
2. Lleva **portada** a **main** resolviendo el conflicto con el título \`<h1>Bienvenidos a nuestra web</h1>\`.
3. Deja **main** subida a GitHub y sin nada pendiente.`,
      setup: (w) => {
        Object.assign(w, withGitHub(true));
        ghCommitFiles(w, FULL, 'main', { 'index.html': '<h1>Hola a todos</h1>\n' }, 'Saludo general', 'sofia');
        run(
          w,
          'git switch -c ideas',
          'echo "- Blog\n- Tienda" > ideas.md',
          'git add . && git commit -m "Lluvia de ideas"',
          'git switch main',
          'git branch -D ideas',
          'git switch -c portada',
          'echo "<h1>Bienvenidos</h1>" > index.html',
          'git commit -am "Nuevo título de portada"',
        );
      },
      checks: [
        { label: 'La rama ideas existe con «Lluvia de ideas»', test: (w) => tipOf(w, 'ideas')?.message === 'Lluvia de ideas' },
        { label: 'main contiene la rama portada y el cambio de Sofía', test: (w) => contains(w, repo(w), 'main', repo(w)?.branches.portada) && messages(w, { ...repo(w)!, head: { kind: 'branch', name: 'main' } }).includes('Saludo general') },
        { label: 'El título de main es el pedido', test: (w) => tipOf(w, 'main')?.tree['index.html'] === '<h1>Bienvenidos a nuestra web</h1>\n' },
        { label: 'main está subida a GitHub y no queda nada pendiente', test: (w) => remoteBranch(w, FULL, 'main') === repo(w)?.branches.main && isClean(w, repo(w)) && !repo(w)?.op },
      ],
      hints: [
        'La rama ideas: git reflog, y busca «commit: Lluvia de ideas».',
        'Antes de fusionar, actualiza main con git pull.',
        'git switch main, git pull, git merge portada, resuelve, git add, git commit, git push.',
      ],
      solution: [
        'git branch ideas HEAD@{3}',
        'git switch main',
        'git pull',
        'git merge portada',
        'echo "<h1>Bienvenidos a nuestra web</h1>" > index.html',
        'git add index.html',
        'git commit -m "Fusiona la nueva portada"',
        'git push',
      ],
    },
    quiz: [
      {
        q: '¿Qué comando te salva casi siempre que «pierdes» algo en Git?',
        options: ['git reflog', 'git init', 'git clone'],
        answer: 0,
        explain: 'Recuerda todos los movimientos de HEAD.',
      },
      {
        q: '¿Qué haces antes de fusionar tu rama en main?',
        options: ['Actualizar main con git pull', 'Borrar la rama', 'git push --force'],
        answer: 0,
        explain: 'Así trabajas sobre la última versión y evitas rechazos al subir.',
      },
    ],
    trainer: {
      objectives: ['Integrar ramas, conflictos, remotos y rescate.'],
      mistakes: ['No leer el enunciado completo antes de empezar.'],
      tips: 'Buen ejercicio de evaluación: pedid que expliquen en voz alta cada comando antes de ejecutarlo.',
    },
  },
];

