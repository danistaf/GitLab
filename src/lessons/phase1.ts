import { run } from '../engine';
import { used } from './checks';
import type { Lesson } from './types';

export const PHASE1: Lesson[] = [
  {
    id: 'control-de-versiones',
    phase: 1,
    title: '¿Qué es el control de versiones?',
    minutes: 6,
    goal: 'Entender qué problema resuelve Git y por qué casi todo el software se hace con él.',
    world: { dir: 'trabajo' },
    setup: (w) => {
      run(
        w,
        'echo "Introducción..." > trabajo_final.docx',
        'echo "Introducción mejorada..." > trabajo_final_v2.docx',
        'echo "Introducción corregida por Marta..." > trabajo_final_v2_marta.docx',
        'echo "¿Cuál era la buena?" > trabajo_final_DEFINITIVO.docx',
        'echo "Ahora sí" > trabajo_final_DEFINITIVO_ahora_si.docx',
        'echo -e "Pendiente:\\n- ¿Qué cambió entre la v2 y la definitiva?\\n- ¿Quién borró el párrafo de conclusiones?\\n- ¿Cómo juntamos lo de Marta con lo mío?" > notas.txt',
      );
    },
    theory: `
¿Te suena esta carpeta? Copias y copias del mismo archivo con nombres cada vez más desesperados. Funciona… hasta que necesitas saber **qué cambió**, **quién** lo cambió, **cuándo** y **por qué**, o hasta que dos personas tocan el mismo archivo a la vez.

Un **sistema de control de versiones** guarda la historia de un proyecto como una serie de **instantáneas** (fotos del proyecto completo en un momento dado). Con él puedes:

- Volver a cualquier versión anterior sin miedo a perder nada.
- Ver exactamente qué líneas cambiaron entre dos versiones.
- Trabajar en varias ideas a la vez (ramas) y juntarlas después.
- Colaborar con otras personas sin pisaros el trabajo.

### Tres generaciones
- **Local**: copias en tu propio disco (lo de la carpeta de arriba).
- **Centralizado** (SVN, CVS): un servidor guarda la historia y todos dependen de él.
- **Distribuido** (Git, Mercurial): **cada persona tiene la historia completa**. Puedes trabajar sin conexión y nada depende de un único servidor.

> 🧠 **Git** es un sistema distribuido creado en 2005 por Linus Torvalds para desarrollar Linux. Hoy lo usa la inmensa mayoría de proyectos de software… y cada vez más gente que escribe documentación, tesis o webs.

En esta app aprenderás practicando en una **terminal simulada**: nada de lo que hagas sale de tu navegador, así que puedes equivocarte todo lo que quieras.
`,
    steps: [
      {
        text: 'Mira qué hay en esta carpeta con el comando `ls` (lista los archivos).',
        command: 'ls',
        check: (_w, c) => used(c, /^ls\b/),
        done: '¡Cinco versiones del mismo trabajo! Y ninguna dice qué cambió.',
      },
      {
        text: 'Lee las notas pendientes con `cat notas.txt` (muestra el contenido de un archivo).',
        command: 'cat notas.txt',
        check: (_w, c) => used(c, /^cat\s+notas\.txt/),
        done: 'Exacto: estas tres preguntas son justo las que Git responde en segundos.',
      },
    ],
    quiz: [
      {
        q: '¿Qué guarda un sistema de control de versiones?',
        options: ['Solo la última versión de cada archivo', 'Una serie de instantáneas del proyecto a lo largo del tiempo', 'Una copia de seguridad en la nube cada noche'],
        answer: 1,
        explain: 'Cada commit es una instantánea completa del proyecto; juntas forman la historia.',
      },
      {
        q: '¿Qué significa que Git sea «distribuido»?',
        options: ['Que necesita Internet para funcionar', 'Que cada copia del repositorio tiene la historia completa', 'Que solo funciona en servidores'],
        answer: 1,
        explain: 'Cada persona tiene la historia entera en su ordenador; por eso puedes hacer commits sin conexión.',
      },
      {
        q: '¿Cuál de estas preguntas NO puede responder Git?',
        options: ['¿Qué líneas cambiaron ayer?', '¿Quién escribió este párrafo?', '¿Es correcto este código?'],
        answer: 2,
        explain: 'Git registra cambios, autoría y fechas, pero no sabe si tu código es correcto: para eso están las pruebas.',
      },
    ],
    trainer: {
      objectives: ['Identificar los problemas de versionar «a mano».', 'Distinguir control de versiones local, centralizado y distribuido.'],
      mistakes: ['Pensar que Git es solo para programadores.', 'Confundir copia de seguridad con control de versiones: una copia no explica qué cambió ni por qué.'],
      tips: 'Pregunta al grupo cuántas veces han tenido un «final_definitivo_v3». Sirve para enganchar la motivación.',
    },
  },
  {
    id: 'git-y-github',
    phase: 1,
    title: 'Git y GitHub no son lo mismo',
    minutes: 5,
    goal: 'Diferenciar la herramienta (Git) del servicio en la nube (GitHub).',
    theory: `
Es la confusión más habitual del principio:

| | **Git** | **GitHub** |
|---|---|---|
| ¿Qué es? | Un programa que instalas en tu ordenador | Una web que aloja repositorios de Git |
| ¿Dónde funciona? | En tu terminal, sin Internet | En la nube |
| ¿Para qué? | Guardar versiones, crear ramas, fusionar… | Compartir, colaborar, revisar código, publicar webs |
| ¿Quién lo hace? | Proyecto libre (Linus Torvalds, 2005) | Empresa (Microsoft desde 2018) |

Puedes usar Git toda la vida sin GitHub. Pero GitHub (y alternativas como **GitLab** o **Bitbucket**) añaden lo que Git no tiene: una copia en la nube, **pull requests** para revisar cambios, **issues** para organizar tareas, **GitHub Pages** para publicar webs y **GitHub Actions** para automatizar.

> 💡 Piensa en Git como el motor de fotos de tu proyecto y en GitHub como el álbum compartido donde todo el equipo ve, comenta y combina esas fotos.

En esta app tienes las dos cosas: la **terminal** (Git) y una pestaña **GitHub** simulada. A partir de la fase 6 las usarás juntas.
`,
    steps: [
      {
        text: 'Comprueba qué versión de Git tienes instalada.',
        command: 'git --version',
        check: (_w, c) => used(c, /^git\s+(--version|version)/),
        done: 'Esa es la herramienta Git. Funciona en tu ordenador, sin cuenta y sin Internet.',
      },
      {
        text: 'Pide la lista de comandos de Git con `git help`. Échale un vistazo: los irás aprendiendo todos.',
        command: 'git help',
        check: (_w, c) => used(c, /^git\s+(help|--help|-h)$/),
      },
    ],
    panels: ['graph', 'github'],
    quiz: [
      {
        q: '¿Necesitas una cuenta de GitHub para usar Git?',
        options: ['Sí, siempre', 'No: Git funciona en tu ordenador sin ninguna cuenta', 'Solo para hacer commits'],
        answer: 1,
        explain: 'Git es independiente. GitHub solo hace falta para compartir el repositorio en la nube.',
      },
      {
        q: '¿Cuál de estas funciones es de GitHub y no de Git?',
        options: ['Crear ramas', 'Hacer commits', 'Abrir pull requests y issues'],
        answer: 2,
        explain: 'Ramas y commits son de Git. Pull requests e issues son servicios de la plataforma.',
      },
    ],
    trainer: {
      objectives: ['Explicar la diferencia entre Git y GitHub.', 'Conocer alternativas: GitLab, Bitbucket, Codeberg.'],
      mistakes: ['Decir «súbelo a Git» cuando se quiere decir «súbelo a GitHub».', 'Creer que sin Internet no se pueden hacer commits.'],
    },
  },
  {
    id: 'instalar-git',
    phase: 1,
    title: 'Instalar Git',
    minutes: 6,
    goal: 'Saber cómo instalar Git en Windows, macOS y Linux y comprobar que funciona.',
    world: { installed: false },
    theory: `
Antes de usar Git hay que instalarlo. Depende de tu sistema:

### Windows
Descarga **Git for Windows** desde git-scm.com o, desde la terminal (PowerShell):
\`\`\`
winget install --id Git.Git -e
\`\`\`
Incluye **Git Bash**, una terminal con los mismos comandos que verás aquí (\`ls\`, \`cat\`, \`touch\`…).

### macOS
Al escribir \`git\` por primera vez, macOS te ofrece instalar las herramientas de desarrollo. También puedes usar Homebrew:
\`\`\`
brew install git
\`\`\`

### Linux (Debian/Ubuntu)
\`\`\`
sudo apt install git
\`\`\`

> ⚠️ Esta terminal es un **simulador**: ahora mismo finge que Git no está instalado. Usa el comando de tu sistema y comprueba el resultado. En tu ordenador real, sigue las instrucciones de git-scm.com.
`,
    steps: [
      {
        text: 'Intenta averiguar la versión de Git. ¿Qué pasa si no está instalado?',
        command: 'git --version',
        check: (_w, c) => used(c, /^git\s+--version/),
        done: '«command not found»: la terminal no conoce el comando git.',
      },
      {
        text: 'Instala Git con el comando de tu sistema: `winget install Git.Git`, `brew install git` o `sudo apt install git`.',
        command: 'winget install Git.Git',
        check: (w) => w.installed,
      },
      {
        text: 'Vuelve a comprobar la versión. Ahora debería responder.',
        command: 'git --version',
        check: (w, c) => w.installed && c.commands.filter((x) => /^git\s+--version/.test(x)).length >= 2,
        done: '¡Git instalado! Ya puedes crear repositorios.',
      },
    ],
    quiz: [
      {
        q: '¿Qué te indica «git: command not found»?',
        options: ['Que el repositorio está vacío', 'Que Git no está instalado o la terminal no lo encuentra', 'Que has escrito mal el nombre del archivo'],
        answer: 1,
        explain: 'La terminal no encuentra el programa git: hay que instalarlo (o reiniciar la terminal tras instalarlo).',
      },
      {
        q: '¿Qué incluye Git for Windows que es muy útil para seguir este curso?',
        options: ['Git Bash, una terminal con comandos como ls o cat', 'Una cuenta de GitHub', 'Visual Studio'],
        answer: 0,
        explain: 'Git Bash ofrece en Windows la misma terminal tipo Unix que usamos aquí.',
      },
    ],
    trainer: {
      objectives: ['Instalar Git en el sistema de cada alumno.', 'Verificar la instalación con git --version.'],
      mistakes: ['En Windows, no reiniciar la terminal tras instalar y que siga sin encontrar git.', 'En macOS, cancelar el diálogo de herramientas de desarrollo.'],
      tips: 'Si el aula tiene equipos gestionados, comprobad la instalación antes de la sesión: es el típico bloqueo del primer día.',
    },
  },
  {
    id: 'configurar-git',
    phase: 1,
    title: 'Configurar tu identidad',
    minutes: 7,
    goal: 'Decirle a Git quién eres para que firme tus commits.',
    world: { configured: false },
    theory: `
Cada commit lleva **autor** y **correo**. Git los saca de su configuración, así que lo primero en un ordenador nuevo es decirle quién eres:

\`\`\`
git config --global user.name "Tu Nombre"
git config --global user.email "tu@correo.com"
\`\`\`

- \`--global\` guarda el valor para **todos** tus repositorios (en tu carpeta personal).
- Sin \`--global\`, el valor se guarda solo en el **repositorio actual** y tiene prioridad. Útil si usas un correo distinto para el trabajo.

Para consultar la configuración:
\`\`\`
git config --list
git config user.name
\`\`\`

> 💡 Usa el mismo correo que en tu cuenta de GitHub: así GitHub asociará tus commits a tu perfil.

Otra opción recomendada es que la rama inicial se llame **main** (el nombre que usa GitHub):
\`\`\`
git config --global init.defaultBranch main
\`\`\`
`,
    steps: [
      {
        text: 'Configura tu nombre (entre comillas si tiene espacios).',
        command: 'git config --global user.name "Tu Nombre"',
        check: (w) => !!w.globalConfig['user.name'],
      },
      {
        text: 'Configura tu correo.',
        command: 'git config --global user.email "tu@correo.com"',
        check: (w) => /@/.test(w.globalConfig['user.email'] ?? ''),
      },
      {
        text: 'Revisa toda la configuración.',
        command: 'git config --list',
        check: (_w, c) => used(c, /^git\s+config\s+(--global\s+)?(--list|-l)/),
        done: 'A partir de ahora, cada commit irá firmado con estos datos.',
      },
    ],
    challenge: {
      prompt: 'Un ordenador del aula está mal configurado: el nombre es «root» y no hay correo. Arréglalo: pon tu nombre y un correo válido, y configura main como rama inicial por defecto.',
      setup: (w) => {
        w.globalConfig['user.name'] = 'root';
        delete w.globalConfig['user.email'];
      },
      world: { configured: false },
      checks: [
        { label: 'El nombre ya no es «root»', test: (w) => !!w.globalConfig['user.name'] && w.globalConfig['user.name'] !== 'root' },
        { label: 'Hay un correo con @', test: (w) => /@/.test(w.globalConfig['user.email'] ?? '') },
        { label: 'init.defaultBranch vale main', test: (w) => w.globalConfig['init.defaultbranch'] === 'main' },
      ],
      hints: ['Usa git config --global para cada valor.', 'La clave de la rama inicial es init.defaultBranch.'],
      solution: ['git config --global user.name "Ada Lovelace"', 'git config --global user.email ada@ejemplo.com', 'git config --global init.defaultBranch main'],
    },
    quiz: [
      {
        q: '¿Qué hace la opción --global?',
        options: ['Sube la configuración a GitHub', 'Aplica la configuración a todos tus repositorios', 'Configura Git para todos los usuarios del ordenador'],
        answer: 1,
        explain: 'Se guarda en tu configuración de usuario y vale para todos tus repositorios.',
      },
      {
        q: 'Si un repositorio tiene user.email local y también hay uno global, ¿cuál se usa?',
        options: ['El global', 'El local del repositorio', 'Ninguno: da error'],
        answer: 1,
        explain: 'La configuración local tiene prioridad sobre la global.',
      },
    ],
    trainer: {
      objectives: ['Configurar user.name y user.email.', 'Entender la diferencia entre configuración global y local.'],
      mistakes: ['Olvidar las comillas en un nombre con espacios: git config --global user.name Ana López solo guarda «Ana».', 'Usar un correo distinto al de GitHub y no ver los commits en el perfil.'],
    },
  },
];
