import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
}

const BARE_LATEX_CMD =
  /\\(?:frac|dfrac|tfrac|sin|cos|tan|cot|sec|csc|log|ln|sqrt|theta|alpha|beta|gamma|delta|pi|omega|phi|sigma|sum|lim|int|le|leq|ge|geq|neq|ne|pm|mp|cdot|times|div|implies|Rightarrow|Leftarrow|iff|to|rightarrow|infty|quad|qquad|circ|angle|triangle|vec|overline|underline|text|mathrm|mathbf|left|right)\b/;

/**
 * Wrap stray unwrapped LaTeX expressions (like `\cos\theta` or `\frac{1}{2}`)
 * inside a plain-text segment that has no `$` delimiters.
 */
function wrapBareLatex(segment: string): string {
  if (!BARE_LATEX_CMD.test(segment)) return segment;
  return segment.replace(
    /((?:\\[a-zA-Z]+(?:\s*\{[^{}]*\})*|\^\{?[a-zA-Z0-9+-]+\}?|_\{?[a-zA-Z0-9+-]+\}?)(?:\s*(?:\\[a-zA-Z]+(?:\s*\{[^{}]*\})*|[a-zA-Z0-9^_+\-=().,/<>|]))*)/g,
    (match) => (match.includes('\\') ? `$${match.trim()}$` : match)
  );
}

function renderKatex(tex: string, displayMode: boolean, key: string): React.ReactNode {
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
    });
    return (
      <span
        key={key}
        className={
          displayMode
            ? 'block my-2 overflow-x-auto text-center'
            : 'inline-block align-baseline mx-0.5'
        }
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  } catch {
    return <code key={key}>{tex}</code>;
  }
}

function renderInlineAndBlockMath(raw: string, keyPrefix: string): React.ReactNode[] {
  // Normalize \[...\] and \(...\) into $$...$$ and $...$
  const preNormalized = raw
    .replace(/\\\[([\s\S]+?)\\\]/g, '$$$$$1$$$$')
    .replace(/\\\((.+?)\\\)/g, '$$$1$$');

  // Split by $$...$$ or $...$
  const parts = preNormalized.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      return renderKatex(part.slice(2, -2).trim(), true, key);
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return renderKatex(part.slice(1, -1).trim(), false, key);
    }
    // Check if this plain-text slice still contains stray bare LaTeX (e.g., `\cos\theta`)
    if (BARE_LATEX_CMD.test(part)) {
      const wrapped = wrapBareLatex(part);
      if (wrapped !== part) {
        const subParts = wrapped.split(/(\$[^$\n]+?\$)/g);
        return (
          <React.Fragment key={key}>
            {subParts.map((sp, sIdx) =>
              sp.startsWith('$') && sp.endsWith('$') && sp.length > 2 ? (
                renderKatex(sp.slice(1, -1).trim(), false, `${key}-b-${sIdx}`)
              ) : (
                <span key={`${key}-b-${sIdx}`} className="whitespace-pre-wrap">
                  {sp}
                </span>
              )
            )}
          </React.Fragment>
        );
      }
    }
    return (
      <span key={key} className="whitespace-pre-wrap">
        {part}
      </span>
    );
  });
}

/**
 * Renders text with **bold** emphasis (even wrapping math like `**$x$ 座標**`),
 * inline ($...$) and block ($$...$$) LaTeX math via KaTeX, and auto-recovers
 * stray unwrapped LaTeX commands like `\cos\theta`.
 */
export function MathText({ text, className = '' }: MathTextProps) {
  if (!text) return null;

  // Parse **bold** at outer level first so **$x$ 座標** works cleanly!
  const boldParts = text.split(/(\*\*[^*\n]+?\*\*)/g);

  return (
    <span className={className}>
      {boldParts.map((bp, bIdx) => {
        if (bp.startsWith('**') && bp.endsWith('**') && bp.length > 4) {
          return (
            <strong key={`b-${bIdx}`} className="font-bold text-slate-900">
              {renderInlineAndBlockMath(bp.slice(2, -2), `b-${bIdx}`)}
            </strong>
          );
        }
        return (
          <React.Fragment key={`t-${bIdx}`}>
            {renderInlineAndBlockMath(bp, `t-${bIdx}`)}
          </React.Fragment>
        );
      })}
    </span>
  );
}
