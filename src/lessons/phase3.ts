import { run } from '../engine';
import { commits, committed, file, headMsg, headTreeOf, isClean, messages, repoOf, staged, status, tracked, used } from './checks';
import type { Lesson } from './types';
import { withHistory } from './scenarios';

const P = 'proyecto';
const repo = (w: Parameters<typeof repoOf>[0]) => repoOf(w, P);

export const PHASE3: Lesson[] = [
  {
    id: 'git-restore',
    phase: 3,
    title: 'git restore: descartar cambios',
    minutes: 7,
    goal: 'Deshacer cambios que aún no están en un commit.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<h1>ROTO</h1>" > index.html', 'echo "body { margin: 99px; }" > estilos.css', 'git add estilos.css');
    },
    theory: `
¿Has estropeado un archivo y quieres volver a como estaba? \`git restore\` es tu amigo (existe desde Git 2.23):

| Situación | Comando |
|---|---|
| Descartar cambios **sin preparar** de un archivo | \`git restore archivo\` |
| Sacar un archivo del **staging** (sin perder el cambio) | \`git restore --staged archivo\` |
| Las dos cosas a la vez | \`git restore --staged --worktree archivo\` |
| Recuperar la versión de otro commit | \`git restore --source=HEAD~2 archivo\` |

> ⚠️ \`git restore archivo\` **borra tus cambios sin preguntar** y no se pueden recuperar (nunca estuvieron en un commit). Míralo antes con \`git diff\`.

Verás que en tutoriales antiguos se usa \`git checkout -- archivo\` y \`git reset HEAD archivo\`: hacen lo mismo, pero restore es más claro. El propio \`git status\` te sugiere el comando correcto.
`,
    steps: [
      { text: 'Mira el estado: hay un cambio preparado y otro sin preparar.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) },
      { text: 'Descarta el destrozo de index.html.', command: 'git restore index.html', check: (w) => file(w, repo(w), 'index.html') === '<h1>Hola</h1>\n', done: 'index.html vuelve a ser como en el último commit.' },
      { text: 'Saca estilos.css del staging (el cambio se queda en tu directorio de trabajo).', command: 'git restore --staged estilos.css', check: (w) => !staged(w, repo(w), 'estilos.css') && !!status(w, repo(w))?.unstaged.some((c) => c.path === 'estilos.css') },
      { text: 'Ahora descarta también ese cambio.', command: 'git restore estilos.css', check: (w) => isClean(w, repo(w)) },
    ],
    challenge: {
      prompt: 'Desastre: has **borrado** README.md sin querer, has estropeado **index.html** y has preparado **basura.txt**. Recupera README.md e index.html y saca basura.txt del staging **sin borrarla** de tu carpeta.',
      setup: (w) => {
        withHistory(w);
        run(w, 'rm README.md', 'echo "lorem ipsum" > index.html', 'echo "basura" > basura.txt', 'git add basura.txt');
      },
      checks: [
        { label: 'README.md ha vuelto', test: (w) => file(w, repo(w), 'README.md') === '# Mi proyecto\n' },
        { label: 'index.html está como en el último commit', test: (w) => file(w, repo(w), 'index.html') === '<h1>Hola</h1>\n' },
        { label: 'basura.txt ya no está preparado', test: (w) => !tracked(w, repo(w), 'basura.txt') },
        { label: 'basura.txt sigue en la carpeta', test: (w) => file(w, repo(w), 'basura.txt') !== undefined },
      ],
      hints: ['git restore también recupera archivos borrados.', 'Puedes pasar varios archivos a la vez: git restore README.md index.html'],
      solution: ['git restore README.md index.html', 'git restore --staged basura.txt'],
    },
    quiz: [
      {
        q: '¿Qué hace git restore --staged archivo?',
        options: ['Borra el archivo', 'Lo saca del staging, pero conserva los cambios en el directorio de trabajo', 'Descarta los cambios del archivo'],
        answer: 1,
        explain: 'Solo deshace el git add.',
      },
      {
        q: 'Descartas cambios con git restore archivo. ¿Se pueden recuperar?',
        options: ['Sí, con git reflog', 'No: nunca estuvieron en un commit', 'Sí, en la papelera'],
        answer: 1,
        explain: 'Git solo puede recuperar lo que alguna vez guardó en un commit (o en el stash).',
      },
    ],
    trainer: {
      objectives: ['Descartar cambios del directorio de trabajo.', 'Sacar archivos del staging.'],
      mistakes: ['Usar git restore cuando se quería git restore --staged y perder el trabajo.', 'Confundir restore con revert.'],
    },
  },
  {
    id: 'commit-amend',
    phase: 3,
    title: 'git commit --amend: corregir el último commit',
    minutes: 6,
    goal: 'Arreglar el mensaje o el contenido del último commit.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<form></form>" > formulario.html', 'git add formulario.html', 'git commit -m "Añade fromulario"', 'echo "form { padding: 1rem; }" > formulario.css');
    },
    theory: `
Acabas de hacer un commit y… te has dejado un archivo, o el mensaje tiene una errata. No hace falta otro commit de «arreglo»:

\`\`\`
git commit --amend -m "Mensaje corregido"
\`\`\`

Si además preparas archivos antes, entran en el commit corregido. Para conservar el mensaje: \`git commit --amend --no-edit\`.

> 🧠 En realidad \`--amend\` **no modifica** el commit: crea uno **nuevo** (con otro hash) que sustituye al anterior. Mira el grafo: el viejo queda gris, solo accesible desde el reflog.

> ⚠️ Regla de oro: **no hagas amend de commits que ya has subido** (push) a un repositorio compartido. Reescribirías una historia que otras personas ya tienen.
`,
    steps: [
      { text: 'Mira el último commit: tiene una errata y le falta formulario.css.', command: 'git log --oneline -n 2', check: (_w, c) => used(c, /^git\s+log/) },
      { text: 'Prepara el archivo olvidado.', command: 'git add formulario.css', check: (w) => staged(w, repo(w), 'formulario.css') },
      {
        text: 'Corrige el commit con el archivo y el mensaje bien escrito.',
        command: 'git commit --amend -m "Añade formulario"',
        check: (w) => headMsg(w, repo(w)) === 'Añade formulario' && committed(w, repo(w), 'formulario.css') && commits(w, repo(w)) === 4,
        done: 'Sigue habiendo 4 commits: el último se ha sustituido por uno nuevo con otro hash.',
      },
    ],
    challenge: {
      prompt: 'Te has dejado **politica.html** fuera del último commit. Añádelo al commit **sin cambiar el mensaje** y sin crear commits nuevos.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "<p>Aviso legal</p>" > aviso.html', 'git add aviso.html', 'git commit -m "Añade páginas legales"', 'echo "<p>Privacidad</p>" > politica.html');
      },
      checks: [
        { label: 'politica.html está en el último commit', test: (w) => committed(w, repo(w), 'politica.html') },
        { label: 'El mensaje sigue siendo «Añade páginas legales»', test: (w) => headMsg(w, repo(w)) === 'Añade páginas legales' },
        { label: 'Sigue habiendo 4 commits', test: (w) => commits(w, repo(w)) === 4 },
      ],
      hints: ['Primero git add politica.html.', 'La opción para no cambiar el mensaje es --no-edit.'],
      solution: ['git add politica.html', 'git commit --amend --no-edit'],
    },
    quiz: [
      {
        q: '¿Qué hace realmente git commit --amend?',
        options: ['Modifica el commit existente', 'Crea un commit nuevo que sustituye al último', 'Añade un commit más'],
        answer: 1,
        explain: 'Por eso cambia el hash.',
      },
      {
        q: '¿Cuándo NO deberías usar --amend?',
        options: ['Cuando el commit ya está subido a un repositorio compartido', 'Cuando el mensaje tiene una errata', 'Cuando olvidaste un archivo'],
        answer: 0,
        explain: 'Reescribir historia compartida causa problemas al resto del equipo.',
      },
    ],
    trainer: {
      objectives: ['Corregir mensaje y contenido del último commit.', 'Entender que amend reescribe la historia.'],
      mistakes: ['Hacer amend de un commit ya publicado y después necesitar push --force.'],
    },
  },
  {
    id: 'git-reset',
    phase: 3,
    title: 'git reset: mover la rama hacia atrás',
    minutes: 9,
    goal: 'Deshacer commits con reset --soft, --mixed y --hard sabiendo qué conserva cada uno.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "<p>Blog</p>" > blog.html', 'git add . && git commit -m "Añade blog"');
    },
    theory: `
\`git reset <commit>\` mueve la rama actual (y HEAD) a otro commit. Lo que pasa con los cambios de los commits «deshechos» depende del modo:

| Modo | Rama | Staging | Directorio de trabajo |
|---|---|---|---|
| \`--soft\` | se mueve | conserva los cambios (preparados) | intacto |
| \`--mixed\` (por defecto) | se mueve | se vacía | conserva los cambios (sin preparar) |
| \`--hard\` | se mueve | se vacía | **se descartan los cambios** |

Usos típicos:
- \`git reset --soft HEAD~1\`: «deshaz el último commit, que quiero rehacerlo».
- \`git reset HEAD~1\`: «deshaz el commit y el git add».
- \`git reset --hard HEAD\`: «tira todo lo que no está en un commit».

> ⚠️ \`--hard\` es peligroso: lo que no estaba en un commit se pierde para siempre. Los commits deshechos sí se pueden recuperar durante un tiempo con \`git reflog\` (lo verás en la fase 10).

> ⚠️ Como amend, reset **reescribe la historia**: no lo uses sobre commits ya compartidos. Para eso está \`git revert\`.
`,
    steps: [
      {
        text: 'Deshaz el último commit conservando los cambios preparados.',
        command: 'git reset --soft HEAD~1',
        check: (w) => commits(w, repo(w)) === 3 && staged(w, repo(w), 'blog.html'),
        done: 'La rama ha retrocedido, pero blog.html sigue preparado. El commit deshecho se ve en gris.',
      },
      { text: 'Vuelve a hacer el commit con un mensaje mejor.', command: 'git commit -m "Añade la sección de blog"', check: (w) => commits(w, repo(w)) === 4 && headMsg(w, repo(w)) === 'Añade la sección de blog' },
      {
        text: 'Ahora deshazlo con el modo por defecto (mixed).',
        command: 'git reset HEAD~1',
        check: (w) => commits(w, repo(w)) === 3 && !tracked(w, repo(w), 'blog.html') && file(w, repo(w), 'blog.html') !== undefined,
        done: 'blog.html sigue en tu carpeta, pero sin preparar (y sin seguimiento, porque es nuevo).',
      },
      { text: 'Modifica index.html y después tira todos los cambios con --hard (blog.html se queda, porque Git no lo sigue).', command: 'git reset --hard HEAD', check: (w, c) => used(c, /^git\s+reset\s+--hard/) && file(w, repo(w), 'index.html') === '<h1>Hola</h1>\n', solve: ['echo "cambio" >> index.html', 'git reset --hard HEAD'] },
    ],
    challenge: {
      prompt: 'Los **dos últimos commits** de main son una chapuza («Prueba rara» y «Más pruebas»). Elimínalos de la rama y deja el directorio de trabajo limpio, como en el commit «Añade estilos».',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "???" > prueba.txt', 'git add . && git commit -m "Prueba rara"', 'echo "!!!" >> prueba.txt', 'echo "x" > otra.txt', 'git add . && git commit -m "Más pruebas"');
      },
      checks: [
        { label: 'El último commit es «Añade estilos»', test: (w) => headMsg(w, repo(w)) === 'Añade estilos' },
        { label: 'prueba.txt y otra.txt ya no existen', test: (w) => file(w, repo(w), 'prueba.txt') === undefined && file(w, repo(w), 'otra.txt') === undefined },
        { label: 'No hay cambios pendientes', test: (w) => isClean(w, repo(w)) },
      ],
      hints: ['HEAD~2 es el commit de dos pasos atrás.', 'Necesitas el modo que también limpia el directorio de trabajo.'],
      solution: ['git reset --hard HEAD~2'],
    },
    quiz: [
      {
        q: 'Tras git reset --soft HEAD~1, ¿dónde están los cambios del commit deshecho?',
        options: ['Perdidos', 'En el staging, listos para otro commit', 'En otra rama'],
        answer: 1,
        explain: '--soft solo mueve la rama; el staging y el directorio quedan igual.',
      },
      {
        q: '¿Qué modo de reset puede hacerte perder trabajo no guardado?',
        options: ['--soft', '--mixed', '--hard'],
        answer: 2,
        explain: '--hard sobrescribe el directorio de trabajo.',
      },
      {
        q: '¿Qué modo usa git reset si no indicas ninguno?',
        options: ['--soft', '--mixed', '--hard'],
        answer: 1,
        explain: 'El modo por defecto es --mixed.',
      },
    ],
    trainer: {
      objectives: ['Diferenciar soft, mixed y hard.', 'Saber que reset reescribe la historia.'],
      mistakes: ['Usar reset --hard «para limpiar» y perder trabajo sin commit.', 'Hacer reset de commits ya publicados.'],
      tips: 'Dibuja tres cajas (rama, staging, trabajo) y pregunta cuáles toca cada modo: fija muy bien la idea.',
    },
  },
  {
    id: 'git-revert',
    phase: 3,
    title: 'git revert: deshacer sin reescribir la historia',
    minutes: 7,
    goal: 'Anular un commit creando otro que hace lo contrario.',
    setup: (w) => {
      withHistory(w);
      run(
        w,
        'echo "body { background: hotpink; }" > estilos.css',
        'git commit -am "Cambia el fondo a rosa chillón"',
        'echo "<p>Contacto</p>" > contacto.html',
        'git add . && git commit -m "Añade contacto"',
      );
    },
    theory: `
\`git revert <commit>\` crea un **commit nuevo** que deshace los cambios de otro. La historia no se toca: solo se añade.

\`\`\`
A ── B ── C (malo) ── D
                         ╲
                          E = «Revert C»
\`\`\`

¿Cuándo usar cada uno?

| | \`git reset\` | \`git revert\` |
|---|---|---|
| ¿Qué hace? | mueve la rama hacia atrás | añade un commit que deshace otro |
| ¿Reescribe la historia? | sí | no |
| ¿Seguro en ramas compartidas? | **no** | **sí** |
| ¿Puede deshacer un commit del medio? | no (se lleva los posteriores) | sí |

> 💡 Si ya hiciste push, usa **revert**. Si el commit solo existe en tu ordenador, puedes elegir.

Si el commit que quieres revertir choca con cambios posteriores, habrá un **conflicto**: lo resuelves, haces \`git add\` y \`git revert --continue\`.
`,
    steps: [
      { text: 'Localiza el commit del fondo rosa.', command: 'git log --oneline', check: (_w, c) => used(c, /^git\s+log/) },
      {
        text: 'Revierte ese commit (es HEAD~1). Fíjate en que «Añade contacto» se conserva.',
        command: 'git revert HEAD~1',
        check: (w) => /^Revert "Cambia el fondo/.test(headMsg(w, repo(w))) && !/hotpink/.test(file(w, repo(w), 'estilos.css') ?? '') && committed(w, repo(w), 'contacto.html'),
        done: 'Un commit nuevo deshace el rosa. contacto.html sigue ahí y la historia está intacta.',
      },
    ],
    challenge: {
      prompt: 'Alguien añadió un **banner de publicidad** hace tres commits («Añade banner de publicidad»). Quítalo con un revert, **sin perder** los commits posteriores.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "<div>¡COMPRA YA!</div>" > banner.html', 'git add . && git commit -m "Añade banner de publicidad"', 'echo "<p>FAQ</p>" > faq.html', 'git add . && git commit -m "Añade preguntas frecuentes"', 'echo "<p>Equipo</p>" > equipo.html', 'git add . && git commit -m "Añade página del equipo"');
      },
      checks: [
        { label: 'banner.html ya no está en el último commit', test: (w) => !('banner.html' in headTreeOf(w, repo(w))) },
        { label: 'faq.html y equipo.html se conservan', test: (w) => committed(w, repo(w), 'faq.html') && committed(w, repo(w), 'equipo.html') },
        { label: 'La historia no se ha reescrito (hay un commit Revert)', test: (w) => commits(w, repo(w)) === 7 && messages(w, repo(w)).some((m) => m.startsWith('Revert')) },
      ],
      hints: ['Busca el hash con git log --oneline.', 'git revert <hash> (o HEAD~2).'],
      solution: ['git revert HEAD~2'],
    },
    quiz: [
      {
        q: 'Ya has subido a GitHub un commit con un error. ¿Qué es lo más seguro?',
        options: ['git reset --hard HEAD~1 y push', 'git revert <commit> y push', 'Borrar el repositorio'],
        answer: 1,
        explain: 'revert no reescribe la historia compartida.',
      },
      {
        q: '¿Cuántos commits añade git revert de un commit?',
        options: ['Ninguno', 'Uno', 'Dos'],
        answer: 1,
        explain: 'Un commit nuevo con los cambios inversos.',
      },
    ],
    trainer: {
      objectives: ['Usar git revert para deshacer commits publicados.', 'Comparar reset y revert.'],
      mistakes: ['Pensar que revert «vuelve atrás en el tiempo» como reset.'],
    },
  },
  {
    id: 'cual-uso',
    phase: 3,
    title: '¿Cuál uso? Restore, amend, reset o revert',
    minutes: 8,
    goal: 'Elegir la herramienta adecuada para cada tipo de error.',
    setup: (w) => {
      withHistory(w);
      run(w, 'echo "fallo" >> index.html', 'echo "temporal" > temp.txt', 'git add temp.txt');
    },
    theory: `
Resumen para no dudar:

| Quiero deshacer… | Comando |
|---|---|
| cambios **sin preparar** de un archivo | \`git restore archivo\` |
| un **git add** | \`git restore --staged archivo\` |
| el **mensaje o contenido del último commit** (no publicado) | \`git commit --amend\` |
| los **últimos commits** (no publicados) | \`git reset\` (\`--soft\`, \`--mixed\` o \`--hard\`) |
| un **commit ya publicado** o uno del medio | \`git revert <commit>\` |

> 🧠 Pregunta clave: **¿lo ha visto alguien más?** Si ya está en un repositorio compartido, no reescribas: revert.
`,
    steps: [
      { text: 'Saca temp.txt del staging.', command: 'git restore --staged temp.txt', check: (w) => !tracked(w, repo(w), 'temp.txt') },
      { text: 'Descarta el «fallo» de index.html.', command: 'git restore index.html', check: (w) => file(w, repo(w), 'index.html') === '<h1>Hola</h1>\n' },
    ],
    challenge: {
      prompt: `Situación real, todo en tu ordenador (nada publicado):
1. El último commit se llama «Añade estilso» (errata). Corrígelo a **«Añade estilos del pie»**.
2. Además, en el directorio hay un cambio en README.md que **no** quieres.
3. Y preparaste por error **secreto.txt**: debe quedar sin seguimiento.`,
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "footer { color: gray; }" > pie.css', 'git add . && git commit -m "Añade estilso"', 'echo "borrador" >> README.md', 'echo "clave" > secreto.txt', 'git add secreto.txt');
      },
      checks: [
        { label: 'El último commit se llama «Añade estilos del pie»', test: (w) => headMsg(w, repo(w)) === 'Añade estilos del pie' },
        { label: 'El commit corregido sigue incluyendo pie.css y no secreto.txt', test: (w) => committed(w, repo(w), 'pie.css') && !committed(w, repo(w), 'secreto.txt') },
        { label: 'README.md sin cambios', test: (w) => file(w, repo(w), 'README.md') === '# Mi proyecto\n' },
        { label: 'secreto.txt sin seguimiento', test: (w) => !tracked(w, repo(w), 'secreto.txt') },
      ],
      hints: ['¡Ojo con el orden! Si haces amend con secreto.txt preparado, entrará en el commit.', 'Primero git restore --staged secreto.txt, después git commit --amend -m "…".'],
      solution: ['git restore --staged secreto.txt', 'git restore README.md', 'git commit --amend -m "Añade estilos del pie"'],
    },
    quiz: [
      {
        q: 'Has hecho git add de un archivo por error. ¿Qué usas?',
        options: ['git revert', 'git restore --staged archivo', 'git reset --hard'],
        answer: 1,
        explain: 'Solo quieres deshacer el add, sin tocar el contenido.',
      },
      {
        q: 'Un commit de hace una semana, ya publicado, introdujo un error. ¿Qué usas?',
        options: ['git revert', 'git commit --amend', 'git reset --soft'],
        answer: 0,
        explain: 'Es publicado y no es el último: revert.',
      },
      {
        q: 'Acabas de hacer commit (sin push) y la descripción tiene una errata.',
        options: ['git commit --amend -m "…"', 'git revert HEAD', 'git restore'],
        answer: 0,
        explain: 'Amend sustituye el último commit.',
      },
    ],
    trainer: {
      objectives: ['Elegir la herramienta de deshacer según el caso.'],
      mistakes: ['Hacer amend con archivos preparados por error.', 'Usar reset --hard para todo.'],
      tips: 'Plantea casos reales en voz alta y que el grupo vote el comando antes de probarlo.',
    },
  },
];
