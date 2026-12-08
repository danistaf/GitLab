export interface CheatItem {
  cmd: string;
  desc: string;
  lesson?: string;
  danger?: boolean;
}

export interface CheatSection {
  id: string;
  title: string;
  icon: string;
  items: CheatItem[];
}

export const CHEATSHEET: CheatSection[] = [
  {
    id: 'configurar',
    title: 'Configurar',
    icon: '⚙️',
    items: [
      { cmd: 'git config --global user.name "Tu Nombre"', desc: 'Tu nombre para los commits', lesson: 'configurar-git' },
      { cmd: 'git config --global user.email "tu@correo.com"', desc: 'Tu correo para los commits', lesson: 'configurar-git' },
      { cmd: 'git config --global init.defaultBranch main', desc: 'Que los repositorios nuevos empiecen en main', lesson: 'configurar-git' },
      { cmd: 'git config --list', desc: 'Ver toda la configuración' },
    ],
  },
  {
    id: 'empezar',
    title: 'Crear y guardar',
    icon: '📦',
    items: [
      { cmd: 'git init', desc: 'Convertir la carpeta actual en un repositorio', lesson: 'git-init' },
      { cmd: 'git status', desc: 'Qué ha cambiado y qué está preparado', lesson: 'git-status' },
      { cmd: 'git add archivo', desc: 'Preparar un archivo para el próximo commit', lesson: 'git-add' },
      { cmd: 'git add .', desc: 'Preparar todos los cambios de la carpeta', lesson: 'git-add' },
      { cmd: 'git commit -m "Mensaje"', desc: 'Guardar lo preparado en un commit', lesson: 'git-commit' },
      { cmd: 'git commit -am "Mensaje"', desc: 'Preparar archivos con seguimiento y hacer commit a la vez' },
      { cmd: 'git rm archivo / git mv a b', desc: 'Borrar o renombrar archivos con seguimiento' },
    ],
  },
  {
    id: 'mirar',
    title: 'Mirar la historia',
    icon: '🔍',
    items: [
      { cmd: 'git log --oneline', desc: 'Historial compacto', lesson: 'git-log' },
      { cmd: 'git log --oneline --graph --all', desc: 'Historial con todas las ramas dibujadas', lesson: 'git-log' },
      { cmd: 'git diff', desc: 'Cambios sin preparar', lesson: 'git-diff' },
      { cmd: 'git diff --staged', desc: 'Cambios preparados', lesson: 'git-diff' },
      { cmd: 'git show HEAD', desc: 'Detalle del último commit' },
    ],
  },
  {
    id: 'deshacer',
    title: 'Deshacer',
    icon: '↩️',
    items: [
      { cmd: 'git restore archivo', desc: 'Descartar cambios sin preparar', lesson: 'git-restore', danger: true },
      { cmd: 'git restore --staged archivo', desc: 'Sacar del staging sin perder el cambio', lesson: 'git-restore' },
      { cmd: 'git commit --amend', desc: 'Corregir el último commit (si no está subido)', lesson: 'commit-amend' },
      { cmd: 'git reset --soft HEAD~1', desc: 'Deshacer el último commit conservando los cambios preparados', lesson: 'git-reset' },
      { cmd: 'git reset --hard HEAD~1', desc: 'Deshacer el último commit y sus cambios', lesson: 'git-reset', danger: true },
      { cmd: 'git revert HEAD', desc: 'Crear un commit que deshace otro (seguro con historia compartida)', lesson: 'git-revert' },
    ],
  },
  {
    id: 'ramas',
    title: 'Ramas',
    icon: '🌿',
    items: [
      { cmd: 'git branch', desc: 'Listar ramas', lesson: 'que-es-una-rama' },
      { cmd: 'git switch -c rama', desc: 'Crear una rama y cambiarte a ella', lesson: 'branch-switch' },
      { cmd: 'git switch rama', desc: 'Cambiar de rama', lesson: 'branch-switch' },
      { cmd: 'git merge rama', desc: 'Fusionar rama en la rama actual', lesson: 'merge-ff' },
      { cmd: 'git merge --abort', desc: 'Cancelar un merge con conflictos', lesson: 'conflictos' },
      { cmd: 'git branch -m viejo nuevo', desc: 'Renombrar una rama', lesson: 'borrar-renombrar-ramas' },
      { cmd: 'git branch -d rama', desc: 'Borrar una rama fusionada', lesson: 'borrar-renombrar-ramas' },
      { cmd: 'git branch -D rama', desc: 'Borrar una rama aunque no esté fusionada', lesson: 'borrar-renombrar-ramas', danger: true },
    ],
  },
  {
    id: 'avanzado',
    title: 'Herramientas avanzadas',
    icon: '🧰',
    items: [
      { cmd: 'git rebase main', desc: 'Reaplicar tus commits encima de main', lesson: 'rebase' },
      { cmd: 'git rebase --continue / --abort', desc: 'Seguir o cancelar un rebase con conflictos', lesson: 'merge-o-rebase' },
      { cmd: 'git rebase -i HEAD~3', desc: 'Reordenar, unir o editar los últimos commits', lesson: 'rebase-interactivo' },
      { cmd: 'git cherry-pick <hash>', desc: 'Copiar un commit concreto a la rama actual', lesson: 'cherry-pick' },
      { cmd: 'git stash / git stash pop', desc: 'Guardar cambios a medias y recuperarlos', lesson: 'stash' },
      { cmd: 'git tag -a v1.0.0 -m "Mensaje"', desc: 'Marcar una versión', lesson: 'tags' },
    ],
  },
  {
    id: 'remotos',
    title: 'GitHub y remotos',
    icon: '☁️',
    items: [
      { cmd: 'git remote add origin <url>', desc: 'Conectar con un repositorio remoto', lesson: 'crear-repo-github' },
      { cmd: 'git remote -v', desc: 'Ver los remotos configurados', lesson: 'crear-repo-github' },
      { cmd: 'git push -u origin main', desc: 'Subir una rama por primera vez y enlazarla', lesson: 'git-push' },
      { cmd: 'git push', desc: 'Subir commits', lesson: 'git-push' },
      { cmd: 'git clone <url>', desc: 'Descargar un repositorio con toda su historia', lesson: 'git-clone' },
      { cmd: 'git fetch', desc: 'Descargar novedades sin tocar tu rama', lesson: 'fetch-pull' },
      { cmd: 'git pull', desc: 'Descargar y fusionar', lesson: 'fetch-pull' },
      { cmd: 'git pull --rebase', desc: 'Descargar y poner tus commits encima', lesson: 'fetch-pull' },
      { cmd: 'git push --force-with-lease', desc: 'Sobrescribir el remoto con cuidado (solo en tus ramas)', lesson: 'push-rechazado', danger: true },
    ],
  },
  {
    id: 'colaborar',
    title: 'Colaborar',
    icon: '🤝',
    items: [
      { cmd: 'git remote add upstream <url>', desc: 'Enlazar tu fork con el proyecto original', lesson: 'forks' },
      { cmd: 'git fetch upstream && git merge upstream/main', desc: 'Sincronizar tu fork', lesson: 'sincronizar-fork' },
      { cmd: 'Closes #12', desc: 'En un PR o commit: cierra la issue 12 al fusionar', lesson: 'issues' },
    ],
  },
  {
    id: 'rescate',
    title: 'Rescate',
    icon: '🛟',
    items: [
      { cmd: 'git reflog', desc: 'Todos los sitios por los que ha pasado HEAD', lesson: 'reflog' },
      { cmd: 'git reset --hard HEAD@{1}', desc: 'Volver a la posición anterior del reflog', lesson: 'reflog', danger: true },
      { cmd: 'git branch rama <hash>', desc: 'Recuperar una rama borrada', lesson: 'rama-borrada' },
      { cmd: 'git switch -c rama', desc: 'Salvar commits hechos en detached HEAD', lesson: 'detached-head' },
      { cmd: 'git revert -m 1 <merge>', desc: 'Deshacer un merge ya publicado', lesson: 'deshacer-merge-push' },
    ],
  },
];
