import { headId, run, runInteractiveRebase, type RebaseAction, type World } from '../engine';
import { branchExists, commits, committed, contains, file, headMsg, isClean, mergeCommitOn, messages, onBranch, repoOf, staged, used } from './checks';
import type { Lesson, SolveAction } from './types';
import { withHistory } from './scenarios';

const P = 'proyecto';
const repo = (w: World) => repoOf(w, P);
const opKind = (w: World) => repo(w)?.op?.kind;

/** Historia lineal de main (de más antiguo a más reciente). */
function linear(w: World, branch = 'main'): string[] {
  const r = repo(w);
  const out: string[] = [];
  let id: string | undefined = r?.branches[branch];
  while (id) {
    out.unshift(id);
    id = w.objects[id].parents[0];
  }
  return out;
}

const isLinear = (w: World, branch = 'main') => linear(w, branch).every((id) => w.objects[id].parents.length <= 1);

/** Acción de solución que simula el editor del rebase interactivo. */
function interactive(n: number, plan: (msgs: string[]) => { action: RebaseAction; message?: string }[], label: string): SolveAction {
  return {
    label,
    apply: (w) => {
      const r = repo(w)!;
      const ids = linear(w, (r.head.kind === 'branch' && r.head.name) || 'main').slice(-n);
      const steps = plan(ids.map((id) => w.objects[id].message)).map((s, i) => ({ ...s, id: ids[i] }));
      const res = runInteractiveRebase(w, `HEAD~${n}`, steps);
      Object.assign(w, res.world);
    },
  };
}

function withFeature(w: World) {
  withHistory(w);
  run(
    w,
    'git switch -c galeria',
    'echo "<section>Fotos</section>" > galeria.html',
    'git add . && git commit -m "Añade galería"',
    'echo "img { width: 100%; }" > galeria.css',
    'git add . && git commit -m "Estilos de la galería"',
    'git switch main',
    'echo "Proyecto de clase de 1.º" >> README.md',
    'git commit -am "Amplía el README"',
    'git switch galeria',
  );
  return w;
}

export const PHASE5: Lesson[] = [
  {
    id: 'rebase',
    phase: 5,
    title: 'git rebase: reescribir la base',
    minutes: 10,
    goal: 'Poner tus commits encima de lo último de main para tener una historia lineal.',
    setup: withFeature,
    theory: `
Con \`merge\` la historia guarda las bifurcaciones. Con \`rebase\` puedes conseguir una historia **en línea recta**: Git coge tus commits y los **vuelve a aplicar** uno a uno encima de la otra rama, como si hubieras empezado a trabajar más tarde.

\`\`\`
git switch galeria
git rebase main
\`\`\`

Después, \`git switch main\` + \`git merge galeria\` será un fast-forward.

> 🧠 Los commits «movidos» son **commits nuevos** (con otro hash). Los antiguos quedan en gris en el grafo, solo accesibles desde el reflog.

> ⚠️ **Regla de oro**: no hagas rebase de commits que ya has compartido (push) con otras personas. Úsalo para ordenar tu trabajo local antes de compartirlo.
`,
    steps: [
      { text: 'Mira el grafo: galeria y main han divergido.', command: 'git log --oneline --graph --all', check: (_w, c) => used(c, /^git\s+log.*--all/) },
      {
        text: 'Estando en galeria, rebasa sobre main.',
        command: 'git rebase main',
        check: (w) => onBranch(repo(w), 'galeria') && contains(w, repo(w), 'galeria', repo(w)?.branches.main) && isLinear(w, 'galeria'),
        done: 'Tus dos commits ahora están encima del último commit de main. Fíjate en que tienen hashes nuevos.',
      },
      { text: 'Vuelve a main.', command: 'git switch main', check: (w) => onBranch(repo(w), 'main') },
      {
        text: 'Fusiona galeria: será un fast-forward.',
        command: 'git merge galeria',
        check: (w) => committed(w, repo(w), 'galeria.html') && isLinear(w),
        done: 'Historia limpia, sin commit de merge.',
      },
    ],
    challenge: {
      prompt: 'Estás en la rama **buscador**, y main ha avanzado. Rebasa buscador sobre main y llévala a main con un **fast-forward**. main debe quedar en línea recta (sin commits de merge).',
      setup: (w) => {
        withHistory(w);
        run(w, 'git switch -c buscador', 'echo "<input type=search>" > buscador.html', 'git add . && git commit -m "Añade buscador"', 'git switch main', 'echo "h1 { color: teal; }" >> estilos.css', 'git commit -am "Color del título"', 'git switch buscador');
      },
      checks: [
        { label: 'main tiene buscador.html', test: (w) => committed(w, repo(w), 'buscador.html') || (!!repo(w)?.branches.main && 'buscador.html' in w.objects[repo(w)!.branches.main].tree) },
        { label: 'main no tiene commits de merge', test: (w) => isLinear(w) && commits(w, repo(w)) >= 5 },
      ],
      hints: ['git rebase main desde buscador.', 'Después cambia a main y haz git merge buscador.'],
      solution: ['git rebase main', 'git switch main', 'git merge buscador'],
    },
    quiz: [
      {
        q: '¿Qué hace git rebase main estando en mi-rama?',
        options: ['Fusiona main en mi-rama con un commit de merge', 'Vuelve a aplicar los commits de mi-rama encima de main', 'Borra main'],
        answer: 1,
        explain: 'Por eso la historia queda lineal.',
      },
      {
        q: '¿Por qué no debes hacer rebase de commits ya compartidos?',
        options: ['Porque es lento', 'Porque crea commits nuevos y los demás tendrán la historia antigua', 'Porque GitHub lo prohíbe'],
        answer: 1,
        explain: 'Tus compañeros tendrían commits que «ya no existen» en tu historia.',
      },
    ],
    trainer: {
      objectives: ['Entender rebase como «reaplicar commits».', 'Saber cuándo es seguro usarlo.'],
      mistakes: ['Hacer rebase desde main en vez de desde la rama de trabajo.', 'Rebasar una rama ya subida y después tener que hacer push --force.'],
    },
  },
  {
    id: 'merge-o-rebase',
    phase: 5,
    title: 'Conflictos durante un rebase',
    minutes: 10,
    goal: 'Resolver conflictos en un rebase y decidir entre merge y rebase.',
    setup: (w) => {
      withHistory(w);
      run(w, 'git switch -c titulo', 'echo "<h1>Bienvenida</h1>" > index.html', 'git commit -am "Cambia el título"', 'git switch main', 'echo "<h1>Hola a todos</h1>" > index.html', 'git commit -am "Saluda a todos"', 'git switch titulo');
    },
    theory: `
En un rebase también puede haber conflictos. Como Git aplica tus commits **uno a uno**, puede pararse en cada uno. El proceso es parecido al del merge:

1. Edita los archivos en conflicto y quita las marcas.
2. \`git add archivo\`
3. \`git rebase --continue\` (no \`git commit\`).

Salidas: \`git rebase --skip\` se salta ese commit y \`git rebase --abort\` lo deja todo como antes.

**¿Merge o rebase?**

| | merge | rebase |
|---|---|---|
| Historia | Real, con bifurcaciones | Lineal y limpia |
| Reescribe commits | No | Sí |
| Seguro con ramas compartidas | Sí | No |
| Conflictos | Una vez | Puede que en cada commit |

Muchos equipos usan rebase para actualizar su rama local y merge (con pull request) para llevarla a main.
`,
    steps: [
      { text: 'Rebasa titulo sobre main. Habrá conflicto.', command: 'git rebase main', check: (w) => opKind(w) === 'rebase', done: 'El prompt indica REBASE: Git se ha parado en tu commit.' },
      { text: 'Resuelve el conflicto en index.html.', command: 'echo "<h1>Bienvenida a todos</h1>" > index.html', check: (w) => opKind(w) === 'rebase' && file(w, repo(w), 'index.html') === '<h1>Bienvenida a todos</h1>\n' },
      { text: 'Márcalo como resuelto.', command: 'git add index.html', check: (w) => opKind(w) === 'rebase' && staged(w, repo(w), 'index.html') },
      {
        text: 'Continúa el rebase.',
        command: 'git rebase --continue',
        check: (w) => !opKind(w) && onBranch(repo(w), 'titulo') && isLinear(w, 'titulo') && contains(w, repo(w), 'titulo', repo(w)?.branches.main),
        done: 'Rebase terminado: titulo está encima de main con tu resolución.',
      },
    ],
    challenge: {
      prompt: 'Rebasa **pie** sobre main. Habrá un conflicto en **pie.html**: deja el contenido `<footer>© 2026 Mi web</footer>` y termina el rebase.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "<footer>2025</footer>" > pie.html', 'git add . && git commit -m "Añade pie"', 'git switch -c pie', 'echo "<footer>© Mi web</footer>" > pie.html', 'git commit -am "Copyright en el pie"', 'git switch main', 'echo "<footer>2026</footer>" > pie.html', 'git commit -am "Actualiza el año"', 'git switch pie');
      },
      checks: [
        { label: 'No hay ningún rebase a medias', test: (w) => !opKind(w) },
        { label: 'pie contiene a main y es lineal', test: (w) => contains(w, repo(w), 'pie', repo(w)?.branches.main) && isLinear(w, 'pie') },
        { label: 'pie.html tiene el texto pedido', test: (w) => (w.objects[repo(w)?.branches.pie ?? '']?.tree['pie.html'] ?? '') === '<footer>© 2026 Mi web</footer>\n' },
      ],
      hints: ['git rebase main', 'Tras resolver: git add pie.html y git rebase --continue.'],
      solution: ['git rebase main', 'echo "<footer>© 2026 Mi web</footer>" > pie.html', 'git add pie.html', 'git rebase --continue'],
    },
    quiz: [
      {
        q: 'Has resuelto un conflicto durante un rebase y hecho git add. ¿Y ahora?',
        options: ['git commit', 'git rebase --continue', 'git merge --continue'],
        answer: 1,
        explain: 'Git hará el commit por ti y seguirá con el siguiente.',
      },
      {
        q: '¿Qué opción es más segura para una rama que comparten varias personas?',
        options: ['merge', 'rebase'],
        answer: 0,
        explain: 'merge no reescribe commits existentes.',
      },
    ],
    trainer: {
      objectives: ['Resolver conflictos de rebase.', 'Comparar merge y rebase con criterio.'],
      mistakes: ['Hacer git commit en medio de un rebase en vez de --continue.'],
      tips: 'Que cada grupo resuelva el mismo escenario con merge y con rebase, y comparen los grafos.',
    },
  },
  {
    id: 'cherry-pick',
    phase: 5,
    title: 'git cherry-pick: traer un commit concreto',
    minutes: 7,
    goal: 'Copiar un solo commit de otra rama.',
    setup: (w) => {
      withHistory(w);
      run(
        w,
        'git switch -c rediseno',
        'echo "body { font-family: sans-serif; }" > estilos.css',
        'git commit -am "Nueva tipografía (a medias)"',
        'echo "<h1>Hola</h1>\n<p>Arreglado el enlace roto</p>" > index.html',
        'git commit -am "Arregla enlace roto"',
        'echo "experimento" > nuevo.html',
        'git add . && git commit -m "Experimento de diseño"',
        'git switch main',
      );
    },
    theory: `
A veces solo quieres **un commit** de otra rama, no toda la rama. Por ejemplo, un arreglo urgente que alguien hizo en medio de un rediseño a medias.

\`\`\`
git cherry-pick <hash>
\`\`\`

Git **copia** ese commit (sus cambios y su mensaje) en tu rama actual como un commit nuevo. Para encontrar el hash: \`git log --oneline otra-rama\`.

> 💡 Puedes coger varios a la vez: \`git cherry-pick a1b2c3 d4e5f6\`. Si hay conflicto, se resuelve igual que siempre y se termina con \`git cherry-pick --continue\`.
`,
    steps: [
      { text: 'Busca el hash del commit «Arregla enlace roto».', command: 'git log --oneline rediseno', check: (_w, c) => used(c, /^git\s+log.*rediseno/) },
      {
        text: 'Copia ese commit a main. Puedes usar `rediseno~1`, que significa «el penúltimo commit de la rama».',
        command: 'git cherry-pick rediseno~1',
        check: (w) => headMsg(w, repo(w)) === 'Arregla enlace roto' && onBranch(repo(w), 'main'),
        done: 'main tiene el arreglo, pero no la tipografía a medias ni el experimento.',
      },
    ],
    challenge: {
      prompt: 'La rama **pruebas** tiene tres commits. Trae a main **solo** «Corrige errata del README» y «Añade favicon», sin «Prueba rara».',
      setup: (w) => {
        withHistory(w);
        run(
          w,
          'git switch -c pruebas',
          'echo "# Mi proyecto" > README.md && echo "Web de clase" >> README.md',
          'git commit -am "Corrige errata del README"',
          'echo "rarísimo" > raro.txt',
          'git add . && git commit -m "Prueba rara"',
          'echo "ico" > favicon.ico',
          'git add . && git commit -m "Añade favicon"',
          'git switch main',
        );
      },
      checks: [
        { label: 'main tiene la errata corregida', test: (w) => messages(w, repo(w)).includes('Corrige errata del README') && onBranch(repo(w), 'main') },
        { label: 'main tiene el favicon', test: (w) => committed(w, repo(w), 'favicon.ico') },
        { label: 'main no tiene raro.txt', test: (w) => !committed(w, repo(w), 'raro.txt') },
      ],
      hints: ['Usa git log --oneline pruebas para ver los hashes.', 'pruebas~2 es el primero de los tres y pruebas es el último.'],
      solution: ['git cherry-pick pruebas~2 pruebas'],
    },
    quiz: [
      {
        q: '¿Qué hace git cherry-pick?',
        options: ['Fusiona toda la rama', 'Copia uno o varios commits concretos a la rama actual', 'Mueve una rama'],
        answer: 1,
        explain: 'Crea commits nuevos con los mismos cambios.',
      },
      {
        q: 'El commit copiado, ¿tiene el mismo hash que el original?',
        options: ['Sí', 'No, es un commit nuevo'],
        answer: 1,
        explain: 'Tiene otro padre y otra fecha, así que el hash cambia.',
      },
    ],
    trainer: {
      objectives: ['Usar cherry-pick para traer arreglos concretos.'],
      mistakes: ['Usar cherry-pick de forma rutinaria en vez de merge (duplica commits).'],
    },
  },
  {
    id: 'stash',
    phase: 5,
    title: 'git stash: guardar cambios en un cajón',
    minutes: 7,
    goal: 'Apartar trabajo a medias para cambiar de tarea.',
    setup: (w) => {
      withHistory(w);
      run(w, 'git switch -c contacto', 'echo "<p>Contacto (a medias)</p>" > contacto.html', 'git add contacto.html', 'git commit -m "Empieza contacto"', 'echo "<form>…" >> contacto.html');
    },
    panels: ['graph', 'areas'],
    theory: `
Estás a mitad de algo y te piden un arreglo urgente en main. No quieres hacer un commit de algo a medias, pero tampoco perderlo. Para eso está el **stash**: un cajón donde guardar cambios temporalmente.

| Comando | Qué hace |
|---|---|
| \`git stash\` | Guarda tus cambios y deja la carpeta limpia |
| \`git stash -u\` | Igual, pero incluye archivos nuevos sin seguimiento |
| \`git stash list\` | Lista lo guardado |
| \`git stash pop\` | Recupera lo último guardado y lo quita del cajón |
| \`git stash apply\` | Lo recupera pero lo deja también en el cajón |
| \`git stash drop\` | Tira lo último guardado |

> 💡 Ponle nombre: \`git stash push -m "formulario a medias"\`.
`,
    steps: [
      { text: 'Tienes cambios sin guardar en contacto.html. Míralos.', command: 'git status', check: (_w, c) => used(c, /^git\s+status/) },
      { text: 'Guárdalos en el stash con un nombre.', command: 'git stash push -m "formulario a medias"', check: (w) => (repo(w)?.stash.length ?? 0) === 1 && isClean(w, repo(w)), done: 'Carpeta limpia. Mira la columna Stash en el panel de áreas.' },
      { text: 'Ve a main para el arreglo urgente.', command: 'git switch main', check: (w) => onBranch(repo(w), 'main') },
      { text: 'Haz el arreglo.', command: 'echo "<h1>Hola</h1><p>Abierto</p>" > index.html && git commit -am "Arreglo urgente"', check: (w) => headMsg(w, repo(w)) === 'Arreglo urgente' },
      { text: 'Vuelve a contacto.', command: 'git switch contacto', check: (w) => onBranch(repo(w), 'contacto') && (repo(w)?.stash.length ?? 0) === 1 },
      { text: 'Recupera tu trabajo.', command: 'git stash pop', check: (w) => (repo(w)?.stash.length ?? 1) === 0 && (file(w, repo(w), 'contacto.html') ?? '').includes('<form>') },
    ],
    challenge: {
      prompt: 'Tienes cambios en **estilos.css** y un archivo nuevo **borrador.md**. Guárdalos **los dos** en el stash, crea la rama **hotfix** desde main, haz en ella un commit que añada **robots.txt**, vuelve a main y recupera tus cambios.',
      setup: (w) => {
        withHistory(w);
        run(w, 'echo "h1 { color: red; }" >> estilos.css', 'echo "ideas" > borrador.md');
      },
      checks: [
        { label: 'hotfix tiene robots.txt', test: (w) => !!repo(w)?.branches.hotfix && 'robots.txt' in w.objects[repo(w)!.branches.hotfix].tree },
        { label: 'Estás en main con tus cambios recuperados', test: (w) => onBranch(repo(w), 'main') && (file(w, repo(w), 'estilos.css') ?? '').includes('red') && file(w, repo(w), 'borrador.md') === 'ideas\n' },
        { label: 'El stash está vacío', test: (w) => repo(w)?.stash.length === 0 },
      ],
      hints: ['borrador.md no tiene seguimiento: necesitas git stash -u.', 'git switch -c hotfix, commit, git switch main y git stash pop.'],
      solution: ['git stash -u', 'git switch -c hotfix', 'echo "User-agent: *" > robots.txt', 'git add robots.txt', 'git commit -m "Añade robots.txt"', 'git switch main', 'git stash pop'],
    },
    quiz: [
      {
        q: '¿Qué diferencia hay entre stash pop y stash apply?',
        options: ['Ninguna', 'pop lo quita del stash al recuperarlo; apply lo deja', 'apply borra los cambios'],
        answer: 1,
        explain: 'apply es útil si quieres aplicar lo mismo en varias ramas.',
      },
      {
        q: 'git stash, ¿guarda los archivos nuevos sin seguimiento?',
        options: ['Sí, siempre', 'No, salvo que uses -u'],
        answer: 1,
        explain: 'Por defecto solo guarda archivos con seguimiento.',
      },
    ],
    trainer: {
      objectives: ['Usar stash para cambiar de contexto.'],
      mistakes: ['Usar el stash como almacén permanente y olvidarse de lo guardado.', 'Olvidar -u con archivos nuevos.'],
    },
  },
  {
    id: 'tags',
    phase: 5,
    title: 'Etiquetas: marcar versiones',
    minutes: 6,
    goal: 'Marcar versiones importantes con git tag.',
    setup: (w) => {
      withHistory(w);
    },
    theory: `
Una **etiqueta** (*tag*) es un nombre fijo para un commit concreto, normalmente una versión publicada: \`v1.0.0\`. A diferencia de una rama, **no se mueve** al hacer commits.

| Comando | Qué hace |
|---|---|
| \`git tag v1.0\` | Etiqueta ligera en el commit actual |
| \`git tag -a v1.0 -m "Primera versión"\` | Etiqueta anotada (con autor, fecha y mensaje): la recomendada |
| \`git tag v0.1 HEAD~2\` | Etiqueta un commit anterior |
| \`git tag\` | Lista las etiquetas |
| \`git push origin v1.0\` / \`--tags\` | Las etiquetas no se suben solas |

**Versionado semántico** (\`MAYOR.MENOR.PARCHE\`): sube el PARCHE al arreglar errores, el MENOR al añadir funciones compatibles y el MAYOR cuando rompes algo.
`,
    steps: [
      { text: 'Etiqueta el commit actual como versión 1.0.0, con mensaje.', command: 'git tag -a v1.0.0 -m "Primera versión pública"', check: (w) => !!repo(w)?.tags['v1.0.0']?.annotated, done: 'Mira el grafo: aparece la etiqueta junto a main.' },
      { text: 'Etiqueta el primer commit como v0.1.0.', command: 'git tag v0.1.0 HEAD~2', check: (w) => { const r = repo(w); const t = r?.tags['v0.1.0']; return !!t && w.objects[t.target].parents.length === 0; } },
      {
        text: 'Haz un commit nuevo y comprueba que la etiqueta no se mueve.',
        command: 'echo "v2" >> README.md && git commit -am "Empieza la v2"',
        check: (w) => { const r = repo(w); return !!r && headMsg(w, r) === 'Empieza la v2' && r.tags['v1.0.0']?.target !== headId(r); },
      },
    ],
    challenge: {
      prompt: 'Acabas de arreglar un error tras publicar la v1.0.0. Crea la etiqueta anotada **v1.0.1** en el commit actual, con el mensaje que quieras.',
      setup: (w) => {
        withHistory(w);
        run(w, 'git tag -a v1.0.0 -m "Primera versión"', 'echo "<h1>Hola!</h1>" > index.html', 'git commit -am "Corrige el título"');
      },
      checks: [
        { label: 'Existe v1.0.1 anotada', test: (w) => !!repo(w)?.tags['v1.0.1']?.annotated },
        { label: 'Apunta al último commit', test: (w) => repo(w)?.tags['v1.0.1']?.target === headId(repo(w)!) },
      ],
      hints: ['Usa -a y -m.'],
      solution: ['git tag -a v1.0.1 -m "Corrige el título"'],
    },
    quiz: [
      {
        q: '¿Qué diferencia hay entre una rama y una etiqueta?',
        options: ['Ninguna', 'La rama avanza con los commits; la etiqueta se queda fija', 'La etiqueta solo existe en GitHub'],
        answer: 1,
        explain: 'Por eso las etiquetas sirven para marcar versiones.',
      },
      {
        q: 'Arreglas un error en la 2.3.1. ¿Qué versión toca?',
        options: ['3.0.0', '2.4.0', '2.3.2'],
        answer: 2,
        explain: 'Un arreglo compatible sube el número de parche.',
      },
    ],
    trainer: {
      objectives: ['Crear etiquetas ligeras y anotadas.', 'Entender el versionado semántico.'],
      mistakes: ['Pensar que git push sube las etiquetas automáticamente.'],
    },
  },
  {
    id: 'rebase-interactivo',
    phase: 5,
    title: 'Rebase interactivo: ordenar tus commits',
    minutes: 12,
    goal: 'Unir, renombrar y eliminar commits antes de compartirlos.',
    setup: (w) => {
      withHistory(w);
      run(
        w,
        'git switch -c contacto',
        'echo "<form></form>" > contacto.html',
        'git add . && git commit -m "Añade formulario"',
        'echo "<!-- typo -->" >> contacto.html',
        'git commit -am "arreglo"',
        'echo "<button>Enviar</button>" >> contacto.html',
        'git commit -am "boton"',
      );
    },
    theory: `
Antes de compartir una rama, puedes **pulir sus commits**: unir los «arreglillos», mejorar mensajes o borrar pruebas. Para eso está el rebase interactivo:

\`\`\`
git rebase -i HEAD~3
\`\`\`

Se abre un editor con los últimos 3 commits (el más antiguo arriba) y una acción para cada uno:

| Acción | Qué hace |
|---|---|
| **pick** | Dejar el commit tal cual |
| **reword** | Dejarlo, pero cambiar el mensaje |
| **squash** | Unirlo al anterior y combinar los mensajes |
| **fixup** | Unirlo al anterior y descartar su mensaje |
| **drop** | Eliminarlo |

Aquí tienes un editor visual: elige la acción en cada fila y pulsa «Empezar rebase».

> ⚠️ Igual que todo rebase, reescribe la historia: úsalo solo en commits que no hayas compartido.
`,
    steps: [
      { text: 'Mira los tres commits de la rama: dos tienen mensajes muy pobres.', command: 'git log --oneline -n 3', check: (_w, c) => used(c, /^git\s+log/) },
      {
        text: 'Abre el rebase interactivo de los últimos 3 commits. En el editor, deja **pick** en el primero, **fixup** en «arreglo» y **reword** en «boton» con el mensaje «Añade botón de enviar».',
        command: 'git rebase -i HEAD~3',
        solve: [
          'git rebase -i HEAD~3',
          interactive(3, () => [{ action: 'pick' }, { action: 'fixup' }, { action: 'reword', message: 'Añade botón de enviar' }], 'Editor: pick, fixup, reword'),
        ],
        check: (w) => {
          const m = messages(w, repo(w));
          return !opKind(w) && onBranch(repo(w), 'contacto') && commits(w, repo(w)) === 5 && m[0] === 'Añade botón de enviar' && !m.includes('arreglo');
        },
        done: 'Dos commits limpios en lugar de tres. Los antiguos quedan en gris en el grafo.',
      },
    ],
    challenge: {
      prompt: 'La rama **menu** tiene 4 commits: «Añade menú», «wip», «Prueba que no sirve» y «más menú». Déjala con **un solo commit** «Añade menú» que incluya todo menos la prueba (borra «Prueba que no sirve»).',
      setup: (w) => {
        withHistory(w);
        run(
          w,
          'git switch -c menu',
          'echo "<nav></nav>" > menu.html',
          'git add . && git commit -m "Añade menú"',
          'echo "<a href=/>Inicio</a>" >> menu.html',
          'git commit -am "wip"',
          'echo "basura" > prueba.txt',
          'git add . && git commit -m "Prueba que no sirve"',
          'echo "<a href=/blog>Blog</a>" >> menu.html',
          'git commit -am "más menú"',
        );
      },
      checks: [
        { label: 'No hay ningún rebase a medias', test: (w) => !opKind(w) },
        { label: 'menu tiene un solo commit sobre main', test: (w) => commits(w, repo(w)) === 4 && headMsg(w, repo(w)) === 'Añade menú' },
        { label: 'menu.html tiene los dos enlaces y no está prueba.txt', test: (w) => (file(w, repo(w), 'menu.html') ?? '').includes('Blog') && (file(w, repo(w), 'menu.html') ?? '').includes('Inicio') && !committed(w, repo(w), 'prueba.txt') },
        { label: 'Sigues en la rama menu', test: (w) => onBranch(repo(w), 'menu') && branchExists(repo(w), 'main') && !mergeCommitOn(w, repo(w), 'menu') },
      ],
      hints: ['git rebase -i HEAD~4', 'pick el primero, fixup «wip» y «más menú», drop la prueba.'],
      solution: ['git rebase -i HEAD~4', interactive(4, () => [{ action: 'pick' }, { action: 'fixup' }, { action: 'drop' }, { action: 'fixup' }], 'Editor: pick, fixup, drop, fixup')],
    },
    quiz: [
      {
        q: '¿Qué hace fixup en un rebase interactivo?',
        options: ['Elimina el commit', 'Lo une al anterior descartando su mensaje', 'Cambia su mensaje'],
        answer: 1,
        explain: 'squash hace lo mismo pero te deja combinar los mensajes.',
      },
      {
        q: 'En el editor del rebase interactivo, ¿en qué orden aparecen los commits?',
        options: ['Del más reciente al más antiguo', 'Del más antiguo al más reciente'],
        answer: 1,
        explain: 'Al revés que git log: es el orden en el que se volverán a aplicar.',
      },
    ],
    trainer: {
      objectives: ['Limpiar la historia local antes de compartirla.'],
      mistakes: ['Hacer squash del primer commit de la lista (no tiene anterior al que unirse).', 'Reescribir commits ya publicados.'],
    },
  },
];

