import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders plain text with inline ($...$) and block ($$...$$) LaTeX math via KaTeX,
 * plus simple **bold** emphasis.
 */
export function MathText({ text, className = '' }: MathTextProps) {
  if (!text) return null;

  // Normalize accidental unwrapped LaTeX if entire string looks like a pure formula with backslashes
  const normalized =
    !text.includes('$') && /\\(frac|sin|cos|tan|sqrt|theta|pi|sum|lim|int|le|ge|neq|pm|cdot|times)\b/.test(text)
      ? text.replace(
          /((?:\\[a-zA-Z]+(?:\{[^}]*\})*|[a-zA-Z0-9^_+\-=().,/<>|\s]){3,})/g,
          (m) => (m.includes('\\') ? `$${m.trim()}$` : m)
        )
      : text;

  // Split by $$...$$ (display math) or $...$ (inline math)
  const parts = normalized.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
          const tex = part.slice(2, -2).trim();
          try {
            const html = katex.renderToString(tex, {
              displayMode: true,
              throwOnError: false,
            });
            return (
              <span
                key={idx}
                className="block my-2 overflow-x-auto text-center"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch {
            return <code key={idx}>{tex}</code>;
          }
        }
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          const tex = part.slice(1, -1).trim();
          try {
            const html = katex.renderToString(tex, {
              displayMode: false,
              throwOnError: false,
            });
            return (
              <span
                key={idx}
                className="inline-block align-baseline mx-0.5"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          } catch {
            return <code key={idx}>{tex}</code>;
          }
        }
        // Render **bold** inside plain text
        const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
        return (
          <span key={idx} className="whitespace-pre-wrap">
            {boldParts.map((bp, bIdx) =>
              bp.startsWith('**') && bp.endsWith('**') && bp.length > 4 ? (
                <strong key={bIdx} className="font-bold text-slate-900">
                  {bp.slice(2, -2)}
                </strong>
              ) : (
                <span key={bIdx}>{bp}</span>
              )
            )}
          </span>
        );
      })}
    </span>
  );
}
