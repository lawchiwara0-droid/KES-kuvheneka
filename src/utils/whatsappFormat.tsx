import type { ReactNode } from 'react';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Pure React inline parser for WhatsApp formatting (*bold*, _italic_, ~strike~, `mono`, and http(s) URLs).
 * Never uses dangerouslySetInnerHTML.
 */
function parseInlineLine(line: string, lineKey: number): ReactNode[] {
  const tokenRegex =
    /(https?:\/\/[^\s)]+)|(\*[^*\n]+?\*)|(_[^_\n]+?_)|(~[^~\n]+?~)|(`[^`\n]+?`)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const [full, url, bold, italic, strike, code] = match;
    const key = `${lineKey}-${partIdx++}`;

    if (url && isSafeHttpUrl(url)) {
      nodes.push(
        <a
          key={key}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-300 underline decoration-sky-400/50 underline-offset-2 break-all hover:text-sky-200"
        >
          {url}
        </a>,
      );
    } else if (bold && bold.length > 2) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#F4F7F8]">
          {bold.slice(1, -1)}
        </strong>,
      );
    } else if (italic && italic.length > 2) {
      nodes.push(
        <em key={key} className="italic text-[#D8E2E6]">
          {italic.slice(1, -1)}
        </em>,
      );
    } else if (strike && strike.length > 2) {
      nodes.push(
        <s key={key} className="line-through text-[#99AAB2]">
          {strike.slice(1, -1)}
        </s>,
      );
    } else if (code && code.length > 2) {
      nodes.push(
        <code
          key={key}
          className="font-mono text-[13px] bg-black/25 px-1 py-0.5 rounded text-amber-200"
        >
          {code.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(full);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

export function renderWhatsAppBody(text: string): ReactNode {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return lines.map((line, idx) => {
    if (line.trim() === '') {
      return <div key={idx} className="h-3" aria-hidden="true" />;
    }
    return (
      <p key={idx} className="leading-[1.52] break-words whitespace-pre-wrap">
        {parseInlineLine(line, idx)}
      </p>
    );
  });
}
