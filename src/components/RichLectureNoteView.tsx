import type { LectureSession } from '../types';
import { MathText } from './MathText';

interface RichLectureNoteViewProps {
  session: LectureSession;
  compact?: boolean;
}

export function RichLectureNoteView({
  session,
  compact = false,
}: RichLectureNoteViewProps) {
  const note = session.richNote;
  if (!note) return null;

  const dateStr = new Date(session.startedAtMs).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const renderStars = (n: number) =>
    '★'.repeat(Math.min(3, Math.max(1, n)));

  return (
    <article className="space-y-4 text-slate-800">
      {/* 3VMath-style Header Card */}
      <div className="bg-gradient-to-r from-blue-50 via-indigo-50/70 to-white border-l-4 border-blue-600 rounded-r-xl p-4 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
          <span>
            <strong className="text-slate-800">授業日:</strong> {dateStr}
          </span>
          <span>
            <strong className="text-slate-800">単元:</strong> {session.deckTitle}
          </span>
          {session.textbookPageRange && (
            <span>
              <strong className="text-slate-800">教科書:</strong>{' '}
              {session.textbookPageRange}
            </span>
          )}
          {session.worksheetPageRange && (
            <span>
              <strong className="text-slate-800">ワーク:</strong>{' '}
              {session.worksheetPageRange}
            </span>
          )}
        </div>
        <p className="text-xs sm:text-sm leading-relaxed text-slate-900">
          <strong className="text-blue-700 mr-1.5">🎯 学習目標:</strong>
          <MathText text={note.learningGoal} />
        </p>
      </div>

      {/* Collapsible Table of Contents */}
      {!compact && note.sections.length > 0 && (
        <details className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
          <summary className="font-bold text-slate-800 cursor-pointer select-none">
            📑 目次（全 {note.sections.length} セクション）
          </summary>
          <ul className="mt-2 space-y-1 pl-4 list-disc text-blue-700">
            {note.sections.map((sec, idx) => (
              <li key={sec.id || idx}>
                <a
                  href={`#note-sec-${session.id}-${idx}`}
                  className="hover:underline"
                >
                  {idx + 1}. {sec.title}{' '}
                  <span className="text-amber-500 text-[10px]">
                    {renderStars(sec.importance)}
                  </span>
                </a>
              </li>
            ))}
            {note.examples.length > 0 && (
              <li>
                <a
                  href={`#note-examples-${session.id}`}
                  className="hover:underline"
                >
                  例題（{note.examples.length}問）
                </a>
              </li>
            )}
            {note.formulaGuide.length > 0 && (
              <li>
                <a
                  href={`#note-guide-${session.id}`}
                  className="hover:underline"
                >
                  公式の使い分けガイド
                </a>
              </li>
            )}
            {note.summaryPoints.length > 0 && (
              <li>
                <a
                  href={`#note-summary-${session.id}`}
                  className="hover:underline"
                >
                  まとめ
                </a>
              </li>
            )}
          </ul>
        </details>
      )}

      {/* Structured Sections (Definition / Theorem / Concept) */}
      <div className="space-y-3.5">
        {note.sections.map((sec, idx) => {
          const isDef = sec.kind === 'definition';
          const isThm = sec.kind === 'theorem';
          const borderClass = isDef
            ? 'border-blue-500 bg-blue-50/35'
            : isThm
              ? 'border-indigo-600 bg-indigo-50/35'
              : 'border-slate-400 bg-white';
          const icon = isDef ? '📖' : isThm ? '📜' : '📌';
          const badgeLabel = isDef ? '定義' : isThm ? '公式・定理' : '解説';

          return (
            <section
              key={sec.id || idx}
              id={`note-sec-${session.id}-${idx}`}
              className={`border border-slate-200 border-l-4 ${borderClass} rounded-xl p-4 space-y-2.5`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <span>{icon}</span>
                  <span>
                    {idx + 1}. {sec.title}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-semibold">
                    {badgeLabel}
                  </span>
                </h3>
                <span
                  className="text-xs font-bold text-amber-500 tracking-tight"
                  title="重要度"
                >
                  {renderStars(sec.importance)}
                </span>
              </div>

              <div className="text-xs sm:text-[13px] leading-relaxed text-slate-800">
                <MathText text={sec.content} />
              </div>

              {sec.formula && (
                <div className="bg-white border border-indigo-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 overflow-x-auto">
                  <MathText
                    text={
                      sec.formula.includes('$')
                        ? sec.formula
                        : `$$${sec.formula}$$`
                    }
                  />
                </div>
              )}

              {sec.caution && (
                <div className="bg-rose-50/90 border-l-4 border-rose-500 rounded-r-lg px-3 py-2 text-xs text-rose-950 space-y-0.5">
                  <p className="font-bold text-rose-700">
                    ⚠️ 間違いやすいポイント
                  </p>
                  <div className="leading-relaxed">
                    <MathText text={sec.caution} />
                  </div>
                </div>
              )}

              {sec.tip && (
                <div className="bg-emerald-50/90 border-l-4 border-emerald-500 rounded-r-lg px-3 py-2 text-xs text-emerald-950 space-y-0.5">
                  <p className="font-bold text-emerald-700">
                    💡 コツ・前提リマインダー
                  </p>
                  <div className="leading-relaxed">
                    <MathText text={sec.tip} />
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Examples with Collapsible Solutions */}
      {note.examples.length > 0 && (
        <section
          id={`note-examples-${session.id}`}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">
            ✏️ 例題（復習チェック）
          </h3>
          <div className="space-y-2.5">
            {note.examples.map((ex, i) => (
              <div
                key={i}
                className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs"
              >
                <p className="font-bold text-slate-900">{ex.title}</p>
                <div className="text-slate-800 leading-relaxed">
                  <MathText text={ex.problem} />
                </div>
                <details className="pt-1">
                  <summary className="cursor-pointer font-semibold text-blue-600 hover:text-blue-700">
                    解答・解説を見る
                  </summary>
                  <div className="mt-2 p-2.5 rounded-lg bg-white border border-blue-200 text-slate-800 leading-relaxed">
                    <MathText text={ex.solution} />
                  </div>
                </details>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Formula Usage Guide */}
      {note.formulaGuide.length > 0 && (
        <section
          id={`note-guide-${session.id}`}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
        >
          <h3 className="text-sm font-bold text-slate-900">
            🧭 公式の使い分けガイド
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">こんなとき</th>
                  <th className="py-2 px-3">使う公式</th>
                  <th className="py-2 px-3">ポイント</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {note.formulaGuide.map((fg, i) => (
                  <tr key={i}>
                    <td className="py-2 px-3 font-semibold text-slate-800">
                      <MathText text={fg.condition} />
                    </td>
                    <td className="py-2 px-3 text-indigo-900">
                      <MathText text={fg.formula} />
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      <MathText text={fg.note} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Summary Box */}
      {note.summaryPoints.length > 0 && (
        <section
          id={`note-summary-${session.id}`}
          className="bg-amber-50/70 border border-amber-200 border-l-4 border-l-amber-500 rounded-xl p-4 space-y-2"
        >
          <h3 className="text-sm font-bold text-amber-950">
            🔖 今回のまとめ
          </h3>
          <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-800 leading-relaxed">
            {note.summaryPoints.map((pt, i) => (
              <li key={i}>
                <MathText text={pt} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
