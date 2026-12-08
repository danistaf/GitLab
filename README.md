# GitLab · Aprende Git y GitHub practicando

Plataforma educativa e interactiva, en español, para aprender **Git y GitHub desde cero hasta un nivel avanzado**. Todo ocurre en el navegador: una terminal simulada interpreta los comandos de Git y un grafo animado muestra en directo qué pasa con los commits, las ramas, HEAD, el staging y el repositorio remoto. No hace falta instalar nada ni tener cuenta.

Creado por **Daniel Roselló**.

## Qué incluye

- **Terminal simulada** con 27 comandos de Git (init, add, commit, log, diff, restore, reset, revert, branch, switch, merge, rebase, rebase interactivo, cherry-pick, stash, tag, reflog, remote, fetch, pull, push, clone…), autocompletado con Tab, historial y mensajes de error con pistas en español.
- **Grafo de commits animado**, con el repositorio local y el remoto lado a lado, y una vista en texto accesible.
- **Panel de áreas**: directorio de trabajo, staging, repositorio y stash.
- **GitHub simulado**: repositorios, forks, pull requests con diff, revisiones de compañeros simulados, issues que se cierran con `Closes #n`, GitHub Actions con registros y GitHub Pages con vista previa.
- **53 lecciones en 10 fases**, cada una con teoría breve, práctica guiada, un reto y preguntas de comprobación.
- **Laboratorio libre** con escenarios preparados (conflictos, remoto adelantado, rescate…).
- **Chuleta de comandos** buscable e imprimible.
- **Modo formador**: soluciones y notas didácticas, modo presentación, escenarios para clase, exportar e importar el progreso.
- Tema claro y oscuro, diseño adaptado a móvil y comprobaciones de accesibilidad (WCAG 2 AA).

## Ruta de aprendizaje

1. Primeros pasos
2. Tu primer repositorio
3. Deshacer cambios
4. Ramas
5. Herramientas avanzadas
6. GitHub y remotos
7. Colaboración
8. Flujos y buenas prácticas
9. Publicar y automatizar
10. Rescate

## Desarrollo

Necesitas Node.js 22 o superior.

```bash
npm install
npm run dev        # http://localhost:5180
npm test           # tests del motor de Git y validación de todas las lecciones
npm run lint
npm run build      # genera dist/
npm run preview    # sirve dist/ en http://localhost:4180
```

### Estructura

```
src/
  engine/       Motor de Git y GitHub simulados (TypeScript puro, sin React)
  lessons/      Lecciones por fases, escenarios y comprobaciones
  components/   Terminal, grafo, panel de áreas, panel de GitHub…
  pages/        Portada, ruta, lección, laboratorio, chuleta y formador
  state/        Progreso y ajustes (guardados en localStorage)
```

Cada lección es un objeto de datos con sus pasos, comprobaciones y solución. El test `src/lessons/__tests__/lessons.test.ts` resuelve automáticamente **todas** las lecciones con su solución para garantizar que siempre se pueden completar.

El nombre de la plataforma está en `src/config.ts`.

## Publicación

El workflow `.github/workflows/deploy.yml` pasa el lint, los tests y la compilación en cada push y pull request, y publica en **GitHub Pages** en cada push a `main`. Para activarlo, en el repositorio de GitHub ve a **Settings → Pages → Source** y elige **GitHub Actions**.

`vite.config.ts` usa `base: '/GitLab/'` al compilar, que coincide con la dirección de Pages (https://danistaf.github.io/GitLab/). Si cambias el nombre del repositorio, cámbialo también ahí. La navegación usa rutas con `#`, compatibles con Pages.
