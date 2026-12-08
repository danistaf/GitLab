/** Mapa ruta → contenido. En los repos las rutas son relativas a la raíz. */
export type Files = Record<string, string>;

export interface Commit {
  id: string;
  parents: string[];
  message: string;
  author: string;
  email: string;
  time: number;
  tree: Files;
}

export type Head = { kind: 'branch'; name: string } | { kind: 'detached'; id: string };

export interface Tag {
  name: string;
  target: string;
  annotated: boolean;
  message?: string;
  tagger?: string;
}

export interface StashEntry {
  message: string;
  branch: string;
  base: string;
  index: Files;
  workdir: Files;
}

export interface ReflogEntry {
  id: string;
  message: string;
}

export type RebaseAction = 'pick' | 'reword' | 'squash' | 'fixup' | 'drop';

export interface RebaseStep {
  action: RebaseAction;
  id: string;
  message?: string;
}

export type Operation =
  | { kind: 'merge'; theirs: string; theirsName: string; message: string; conflicts: string[] }
  | {
      kind: 'rebase';
      ontoName: string;
      branch: string | null;
      origHead: string;
      todo: RebaseStep[];
      current: RebaseStep;
      conflicts: string[];
    }
  | { kind: 'cherry-pick'; commit: string; conflicts: string[] }
  | { kind: 'revert'; commit: string; conflicts: string[] };

export interface Remote {
  name: string;
  url: string;
}

export interface Repo {
  root: string;
  index: Files;
  branches: Record<string, string>;
  /** Si HEAD apunta a una rama sin commits, la rama aún no existe en `branches`. */
  head: Head;
  tags: Record<string, Tag>;
  config: Record<string, string>;
  reflog: ReflogEntry[];
  stash: StashEntry[];
  remotes: Record<string, Remote>;
  /** 'origin/main' → id */
  remoteBranches: Record<string, string>;
  /** rama local → 'origin/main' */
  upstream: Record<string, string>;
  op: Operation | null;
  prevBranch: string | null;
  origHead: string | null;
}

/* ---------------- GitHub simulado ---------------- */

export interface GhComment {
  author: string;
  body: string;
  time: number;
}

export type ReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';

export interface GhReview {
  author: string;
  state: ReviewState;
  body: string;
  time: number;
}

export interface PullRequest {
  number: number;
  title: string;
  body: string;
  author: string;
  base: string;
  /** rama en el repo de origen */
  head: string;
  /** 'owner/name' del repo que contiene la rama head */
  headRepo: string;
  state: 'open' | 'closed' | 'merged';
  reviews: GhReview[];
  comments: GhComment[];
  mergeCommit?: string;
  time: number;
  reviewers: string[];
}

export interface Issue {
  number: number;
  title: string;
  body: string;
  author: string;
  state: 'open' | 'closed';
  labels: string[];
  comments: GhComment[];
  closedBy?: string;
  time: number;
}

export interface WorkflowStepRun {
  name: string;
  run?: string;
  uses?: string;
  status: 'success' | 'failure' | 'skipped';
  log: string[];
}

export interface WorkflowRun {
  id: number;
  workflow: string;
  file: string;
  event: string;
  branch: string;
  commit: string;
  status: 'success' | 'failure';
  jobs: { name: string; status: 'success' | 'failure'; steps: WorkflowStepRun[] }[];
  time: number;
}

export interface GhRepo {
  owner: string;
  name: string;
  description: string;
  isPrivate: boolean;
  defaultBranch: string;
  branches: Record<string, string>;
  tags: Record<string, string>;
  forkOf?: string;
  pulls: PullRequest[];
  issues: Issue[];
  counter: number;
  pages: { branch: string; folder: '/' | '/docs'; source: 'branch' | 'actions'; deployed?: string } | null;
  runs: WorkflowRun[];
  stars: number;
  collaborators: string[];
}

export interface GitHub {
  user: string;
  repos: Record<string, GhRepo>;
}

/* ---------------- Mundo ---------------- */

export interface World {
  home: string;
  cwd: string;
  /** rutas absolutas → contenido */
  files: Files;
  /** directorios creados explícitamente (pueden estar vacíos) */
  dirs: string[];
  repos: Record<string, Repo>;
  objects: Record<string, Commit>;
  globalConfig: Record<string, string>;
  clock: number;
  seq: number;
  github: GitHub;
  installed: boolean;
}

export type LineKind = 'cmd' | 'out' | 'err' | 'hint' | 'ok' | 'info' | 'add' | 'del' | 'meta';

export interface Line {
  text: string;
  kind: LineKind;
}

export type Effect =
  | { type: 'clear' }
  | { type: 'edit'; path: string }
  | { type: 'rebase-todo'; base: string; steps: RebaseStep[] };

export interface ExecResult {
  world: World;
  lines: Line[];
  effects: Effect[];
  ok: boolean;
}
