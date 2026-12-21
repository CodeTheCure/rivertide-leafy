import { Fragment, type ReactNode } from "react";

// Groups: 1 = ***both***, 2 = **strong**, 3 = `code`, 4 = [link text], 5 = link url, 6 = *em*.
// Each call builds its own regex because renderInline calls itself for nested marks.
const INLINE_SOURCE = String.raw`\*\*\*(?=\S)([\s\S]+?)\*\*\*|\*\*(?=\S)([\s\S]+?)\*\*|\x60([^\x60]+)\x60|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*(?=[^\s*])([^*]+?)\*`;

function renderInline(text: string): ReactNode[] {
  const pattern = new RegExp(INLINE_SOURCE, 'g');
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    key += 1;
    if (match[1] !== undefined) {
      parts.push(<strong key={key}><em>{renderInline(match[1])}</em></strong>);
    } else if (match[2] !== undefined) {
      // Render the inside too, so links, code and nested emphasis inside bold are not shown as markup.
      parts.push(<strong key={key}>{renderInline(match[2])}</strong>);
    } else if (match[3] !== undefined) {
      parts.push(<code key={key} className="rt-md-code">{match[3]}</code>);
    } else if (match[4] !== undefined && match[5]) {
      parts.push(
        <a key={key} href={match[5]} target="_blank" rel="noopener noreferrer" className="rt-md-link">
          {renderInline(match[4])}
        </a>,
      );
    } else if (match[6] !== undefined) {
      parts.push(<em key={key}>{renderInline(match[6])}</em>);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2;
}

function isTableDivider(line: string): boolean {
  return /^\|[\s:-]+(\|[\s:-]+)*\|$/.test(line.trim());
}

function parseCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const QUOTE_RE = /^>\s?/;
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})/;

function heading(level: number, content: ReactNode, key: number): ReactNode {
  const className = `rt-md-heading rt-md-h${Math.min(6, Math.max(1, level))}`;
  switch (level) {
    case 1:
      return <h1 key={key} className={className}>{content}</h1>;
    case 2:
      return <h2 key={key} className={className}>{content}</h2>;
    case 3:
      return <h3 key={key} className={className}>{content}</h3>;
    case 4:
      return <h4 key={key} className={className}>{content}</h4>;
    case 5:
      return <h5 key={key} className={className}>{content}</h5>;
    default:
      return <h6 key={key} className={className}>{content}</h6>;
  }
}

function startsBlock(trimmed: string): boolean {
  return (
    /^[-*•]\s+/.test(trimmed) ||
    /^\d+\.\s+/.test(trimmed) ||
    HEADING_RE.test(trimmed) ||
    QUOTE_RE.test(trimmed) ||
    FENCE_OPEN_RE.test(trimmed)
  );
}

export function Markdown({ text }: { readonly text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? "```";
      const fenceChar = marker[0] ?? "`";
      const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar === "`" ? "`" : "~"}{${marker.length},}[ \\t]*$`);
      i += 1;
      const code: string[] = [];
      while (i < lines.length) {
        const candidate = lines[i] ?? "";
        i += 1;
        if (closeRe.test(candidate)) break;
        code.push(candidate);
      }
      blocks.push(
        <pre key={blocks.length} className="rt-md-pre">
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (QUOTE_RE.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const current = (lines[i] ?? "").trim();
        if (QUOTE_RE.test(current)) {
          quoteLines.push(current.replace(QUOTE_RE, ""));
          i += 1;
        } else if (current === "" && QUOTE_RE.test((lines[i + 1] ?? "").trim())) {
          quoteLines.push("");
          i += 1;
        } else {
          break;
        }
      }
      blocks.push(
        <blockquote key={blocks.length} className="rt-md-quote">
          {quoteLines.map((quoteLine, idx) => (
            <Fragment key={idx}>
              {idx > 0 ? <br /> : null}
              {renderInline(quoteLine)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (isTableRow(trimmed) && i + 1 < lines.length && isTableDivider(lines[i + 1] ?? "")) {
      const headers = parseCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i] ?? "")) {
        rows.push(parseCells(lines[i] ?? ""));
        i += 1;
      }
      blocks.push(
        <div key={blocks.length} className="rt-md-table-wrap">
          <table className="rt-md-table">
            <thead>
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx}>{renderInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {r.map((c, cIdx) => (
                    <td key={cIdx}>{renderInline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={blocks.length} className="rt-md-list">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={blocks.length} className="rt-md-list rt-md-list--ordered">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      blocks.push(heading((headingMatch[1] ?? "#").length, renderInline(headingMatch[2] ?? ""), blocks.length));
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !startsBlock((lines[i] ?? "").trim()) &&
      !(isTableRow(lines[i] ?? "") && i + 1 < lines.length && isTableDivider(lines[i + 1] ?? ""))
    ) {
      paraLines.push(lines[i] ?? "");
      i += 1;
    }
    blocks.push(
      <p key={blocks.length} className="rt-md-p">
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="rt-md">{blocks}</div>;
}
