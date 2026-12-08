import { Fragment, type ReactNode } from 'react';
import './Markdown.css';

/** Renderizador de un subconjunto de Markdown, sin HTML inyectado. */
export function Markdown({ text, onCommand }: { text: string; onCommand?: (cmd: string) => void }) {
  return <div className="md">{renderBlocks(text.trim(), onCommand)}</div>;
}

export function Inline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('`')) out.push(<code key={k++} className="inline-code">{t.slice(1, -1)}</code>);
    else if (t.startsWith('**')) out.push(<strong key={k++}>{inline(t.slice(2, -2))}</strong>);
    else if (t.startsWith('*')) out.push(<em key={k++}>{inline(t.slice(1, -1))}</em>);
    else {
      const mm = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!;
      const external = /^https?:/.test(mm[2]);
      out.push(
        <a key={k++} href={mm[2]} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
          {mm[1]}
        </a>,
      );
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderBlocks(text: string, onCommand?: (cmd: string) => void): ReactNode[] {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]);
      i++;
      const code = body.join('\n');
      out.push(
        <div key={key++} className={`md-code ${lang === 'bash' || lang === 'sh' ? 'is-shell' : ''}`}>
          <pre>
            <code>{code}</code>
          </pre>
          {onCommand && (lang === 'bash' || lang === 'sh') && body.length === 1 && (
            <button type="button" className="btn btn-sm md-try" onClick={() => onCommand(code)}>
              Escribir en la terminal
            </button>
          )}
        </div>,
      );
      continue;
    }
    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length + 1;
      const Tag = (`h${Math.min(level, 5)}`) as 'h3';
      out.push(<Tag key={key++}>{inline(h[2])}</Tag>);
      i++;
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^>\s?/, ''));
      const first = body[0] ?? '';
      const kind = first.startsWith('⚠️') ? 'warn' : first.startsWith('💡') ? 'tip' : first.startsWith('🧠') ? 'idea' : 'note';
      out.push(
        <aside key={key++} className={`md-callout md-${kind}`}>
          {renderBlocks(body.join('\n'), onCommand)}
        </aside>,
      );
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith('|')) {
        const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={key++} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {head.map((c, j) => (
                  <th key={j} scope="col">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, j) => (
                    <td key={j}>{inline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d+\. /.test(line);
      const items: string[] = [];
      while (i < lines.length && /^(- |\d+\. )/.test(lines[i])) {
        items.push(lines[i].replace(/^(- |\d+\. )/, ''));
        i++;
        while (i < lines.length && /^ {2,}\S/.test(lines[i])) items[items.length - 1] += ' ' + lines[i++].trim();
      }
      const L = ordered ? 'ol' : 'ul';
      out.push(
        <L key={key++}>
          {items.map((it, j) => (
            <li key={j}>{inline(it)}</li>
          ))}
        </L>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{2,4}\s|>|\||- |\d+\. )/.test(lines[i])) para.push(lines[i++]);
    out.push(
      <p key={key++}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && ' '}
            {inline(p)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return out;
}
