import type { Effect, Line, LineKind, World } from './types';
import { fail } from './util';

export interface Ctx {
  world: World;
  lines: Line[];
  effects: Effect[];
}

export function print(ctx: Ctx, text: string, kind: LineKind = 'out') {
  for (const t of text.split('\n')) ctx.lines.push({ text: t, kind });
}

export const hint = (ctx: Ctx, text: string) => print(ctx, '💡 ' + text, 'hint');

export interface ParsedArgs {
  flags: Set<string>;
  values: Record<string, string[]>;
  rest: string[];
  /** argumentos tras `--` */
  paths: string[] | null;
}

export interface ArgSpec {
  /** opciones sin valor; alias separados con | (p. ej. '-a|--all') */
  bool?: string[];
  /** opciones con valor */
  value?: string[];
}

/**
 * Analizador de argumentos al estilo git. Normaliza los alias al primer nombre
 * de cada grupo: con bool ['-a|--all'], tanto -a como --all quedan como '-a'.
 */
export function parseArgs(args: string[], spec: ArgSpec, command: string): ParsedArgs {
  const boolMap = new Map<string, string>();
  const valueMap = new Map<string, string>();
  for (const g of spec.bool ?? []) {
    const names = g.split('|');
    for (const n of names) boolMap.set(n, names[0]);
  }
  for (const g of spec.value ?? []) {
    const names = g.split('|');
    for (const n of names) valueMap.set(n, names[0]);
  }
  const res: ParsedArgs = { flags: new Set(), values: {}, rest: [], paths: null };
  const pushVal = (k: string, v: string) => (res.values[k] ??= []).push(v);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      res.paths = args.slice(i + 1);
      break;
    }
    if (a.startsWith('--') && a.includes('=')) {
      const [k, ...v] = a.split('=');
      if (valueMap.has(k)) {
        pushVal(valueMap.get(k)!, v.join('='));
        continue;
      }
    }
    if (boolMap.has(a)) {
      res.flags.add(boolMap.get(a)!);
      continue;
    }
    if (valueMap.has(a)) {
      const v = args[i + 1];
      if (v === undefined) fail(`error: switch \`${a.replace(/^-+/, '')}' requires a value`);
      pushVal(valueMap.get(a)!, v);
      i++;
      continue;
    }
    // -n5 o -5 para log
    if (/^-\d+$/.test(a) && valueMap.has('-n')) {
      pushVal(valueMap.get('-n')!, a.slice(1));
      continue;
    }
    // opciones cortas combinadas: -am "msg"
    if (/^-[a-zA-Z]{2,}$/.test(a)) {
      const chars = a.slice(1).split('');
      let ok = true;
      const pending: [string, string | null][] = [];
      chars.forEach((ch, idx) => {
        const name = '-' + ch;
        if (boolMap.has(name)) pending.push([boolMap.get(name)!, null]);
        else if (valueMap.has(name) && idx === chars.length - 1) pending.push([valueMap.get(name)!, '']);
        else ok = false;
      });
      if (ok) {
        for (const [k, v] of pending) {
          if (v === null) res.flags.add(k);
          else {
            const val = args[i + 1];
            if (val === undefined) fail(`error: switch \`${k.slice(1)}' requires a value`);
            pushVal(k, val);
            i++;
          }
        }
        continue;
      }
    }
    if (a.startsWith('-') && a !== '-') {
      fail(`error: unknown option \`${a.replace(/^-+/, '')}'`, `La opción «${a}» no existe para git ${command} (o no está simulada).`);
    }
    res.rest.push(a);
  }
  return res;
}

export const lastValue = (p: ParsedArgs, k: string) => p.values[k]?.[p.values[k].length - 1];
