import { useState } from 'react';
import {
  CheckCircle2,
  Flame,
  HelpCircle,
  Target,
  XCircle,
} from 'lucide-react';
import { getDeckById } from '../services/materialsService';
import type { LectureSession } from '../types';
import { MathText } from './MathText';

interface RichLectureNoteViewProps {
  session: LectureSession;
  compact?: boolean;
  onPracticeTopic?: (topic: string, textbookPage?: number | null) => void;
}

export function RichLectureNoteView({
  session,
  compact = false,
  onPracticeTopic,
}: RichLectureNoteViewProps) {
  const note = session.richNote;
  const deck = getDeckById(session.deckId);
  const [checkSelections, setCheckSelections] = useState<
    Record<number, string>
  >({});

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
      {/* Header & Learning Goal */}
      <div className="bg-gradient-to-r from-blue-50 via-indigo-50/70 to-white border-l-4 border-blue-600 rounded-r-xl p-4 space-y-2">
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

        {note.comprehensionOverview && (
          <div className="bg-white/90 border border-indigo-200 rounded-lg px-3 py-2 text-xs text-indigo-950 leading-relaxed">
            <strong className="text-indigo-700 mr-1">
              📊 授業の理解度・復習ポイント:
            </strong>
            <MathText text={note.comprehensionOverview} />
          </div>
        )}

        {/* Quick Material Links */}
        {deck && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            {deck.worksheetQuestionPdfUrl && (
              <a
                href={deck.worksheetQuestionPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold"
              >
                📄 ワーク問題PDF
              </a>
            )}
            {deck.worksheetAnswerPdfUrl && (
              <a
                href={deck.worksheetAnswerPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-semibold"
              >
                ✅ ワーク解答PDF
              </a>
            )}
            {deck.detailedAnswerPdfUrl && (
              <a
                href={deck.detailedAnswerPdfUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 font-semibold"
              >
                📘 教科書 詳細解答PDF
              </a>
            )}
          </div>
        )}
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
                  {sec.highConfusion && (
                    <span className="ml-1 text-rose-600 font-bold text-[10px]">
                      🔥要復習
                    </span>
                  )}
                </a>
              </li>
            ))}
            {note.classQA && note.classQA.length > 0 && (
              <li>
                <a href={`#note-qa-${session.id}`} className="hover:underline">
                  授業中の疑問 Q&amp;A（{note.classQA.length}件）
                </a>
              </li>
            )}
            {note.examples.length > 0 && (
              <li>
                <a
                  href={`#note-examples-${session.id}`}
                  className="hover:underline"
                >
                  完全解説つき例題（{note.examples.length}問）
                </a>
              </li>
            )}
            {note.selfChecks && note.selfChecks.length > 0 && (
              <li>
                <a
                  href={`#note-selfcheck-${session.id}`}
                  className="hover:underline"
                >
                  自力チェック問題（{note.selfChecks.length}問）
                </a>
              </li>
            )}
          </ul>
        </details>
      )}

      {/* Structured Sections (with Dynamic Scaffolding for High-Confusion Topics) */}
      <div className="space-y-3.5">
        {note.sections.map((sec, idx) => {
          const isDef = sec.kind === 'definition';
          const isThm = sec.kind === 'theorem';
          const borderClass = sec.highConfusion
            ? 'border-rose-500 bg-rose-50/25'
            : isDef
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
                <h3 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                  <span>{icon}</span>
                  <span>
                    {idx + 1}. {sec.title}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-semibold">
                    {badgeLabel}
                  </span>
                  {sec.highConfusion && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold">
                      <Flame className="w-3 h-3" />
                      つまずき集中・超ていねい解説
                    </span>
                  )}
                </h3>
                <div className="flex items-center gap-2">
                  {sec.textbookPage && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                      教科書 p.{sec.textbookPage}
                    </span>
                  )}
                  {sec.worksheetPage && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                      ワーク p.{sec.worksheetPage}
                    </span>
                  )}
                  <span className="text-xs font-bold text-amber-500">
                    {renderStars(sec.importance)}
                  </span>
                </div>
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

              {/* Step-by-step scaffolding */}
              {sec.steps && sec.steps.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                  <p className="font-bold text-slate-900">
                    🪜 考え方・解き方のステップ
                  </p>
                  <ol className="space-y-1.5 pl-1">
                    {sec.steps.map((st, si) => (
                      <li
                        key={si}
                        className="flex items-start gap-2 text-slate-800 leading-relaxed"
                      >
                        <span className="shrink-0 w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10px] flex items-center justify-center mt-0.5">
                          {si + 1}
                        </span>
                        <span className="flex-1">
                          <MathText text={st} />
                        </span>
                      </li>
                    ))}
                  </ol>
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
                    💡 コツ・前提知識リマインダー
                  </p>
                  <div className="leading-relaxed">
                    <MathText text={sec.tip} />
                  </div>
                </div>
              )}

              {onPracticeTopic && (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      onPracticeTopic(sec.title, sec.textbookPage ?? null)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                  >
                    <Target className="w-3 h-3" />
                    <span>この内容の類題を解く</span>
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Live Class Q&A Section */}
      {note.classQA && note.classQA.length > 0 && (
        <section
          id={`note-qa-${session.id}`}
          className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 space-y-2.5"
        >
          <h3 className="text-sm font-bold text-sky-950">
            💬 授業中の疑問 Q&amp;A
          </h3>
          <div className="space-y-2.5">
            {note.classQA.map((qa, i) => (
              <div
                key={i}
                className="bg-white border border-sky-200 rounded-lg p-3 space-y-1.5 text-xs"
              >
                <p className="font-bold text-slate-900 flex items-start gap-1.5">
                  <span className="text-rose-600 shrink-0">Q.</span>
                  <span>
                    <MathText text={qa.studentQuestion} />
                  </span>
                </p>
                <div className="text-slate-800 leading-relaxed flex items-start gap-1.5 pt-1 border-t border-slate-100">
                  <span className="text-blue-600 font-bold shrink-0">A.</span>
                  <div>
                    <MathText text={qa.answer} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Self-Study Worked Examples (Zero Skipped Steps) */}
      {note.examples.length > 0 && (
        <section
          id={`note-examples-${session.id}`}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">
            ✏️ 完全解説つき例題（これだけ読んで自力で解ける！）
          </h3>
          <div className="space-y-3">
            {note.examples.map((ex, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-slate-900">{ex.title}</p>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    {ex.textbookPage && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                        教科書 p.{ex.textbookPage}
                      </span>
                    )}
                    {ex.worksheetPage && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        ワーク p.{ex.worksheetPage}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3 text-slate-900 leading-relaxed font-medium">
                  <MathText text={ex.problem} />
                </div>

                {ex.approach && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-950">
                    <strong className="text-amber-800 mr-1">
                      💡 最初の一手（考え方）:
                    </strong>
                    <MathText text={ex.approach} />
                  </div>
                )}

                <details className="pt-0.5" open={!compact}>
                  <summary className="cursor-pointer font-bold text-blue-600 hover:text-blue-700 select-none">
                    途中式・完全解答を見る
                  </summary>
                  <div className="mt-2 p-3 rounded-lg bg-white border border-blue-200 space-y-2">
                    {ex.solutionSteps && ex.solutionSteps.length > 0 && (
                      <ol className="space-y-1.5">
                        {ex.solutionSteps.map((step, si) => (
                          <li
                            key={si}
                            className="flex items-start gap-2 text-slate-800 leading-relaxed"
                          >
                            <span className="shrink-0 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px] mt-0.5">
                              {si + 1}
                            </span>
                            <span className="flex-1">
                              <MathText text={step} />
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {ex.finalAnswer && (
                      <div className="pt-2 border-t border-slate-100 font-bold text-emerald-800">
                        答え: <MathText text={ex.finalAnswer} />
                      </div>
                    )}
                    {ex.commonMistake && (
                      <div className="p-2 rounded bg-rose-50 text-rose-900 text-[11px]">
                        <strong>⚠️ よくあるミス:</strong>{' '}
                        <MathText text={ex.commonMistake} />
                      </div>
                    )}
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
            🧭 公式・解法の使い分けガイド
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">こんなとき</th>
                  <th className="py-2 px-3">使う公式</th>
                  <th className="py-2 px-3">見分け方のポイント</th>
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

      {/* Interactive Self-Check Quiz right inside the Lecture Note */}
      {note.selfChecks && note.selfChecks.length > 0 && (
        <section
          id={`note-selfcheck-${session.id}`}
          className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4 text-indigo-600" />
            <span>✅ 自力チェック問題（この資料を読んで解けるか試そう！）</span>
          </h3>
          <div className="space-y-3">
            {note.selfChecks.map((sc, qi) => {
              const chosen = checkSelections[qi];
              const isAnswered = Boolean(chosen);
              const isCorrect = isAnswered && chosen === sc.answer;
              return (
                <div
                  key={qi}
                  className="bg-white border border-indigo-200 rounded-lg p-3.5 space-y-2.5 text-xs"
                >
                  <p className="font-bold text-slate-900 leading-relaxed">
                    Q{qi + 1}. <MathText text={sc.question} />
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {sc.choices.map((c) => {
                      const isSel = chosen === c;
                      const showOk = isAnswered && c === sc.answer;
                      const showNg = isAnswered && isSel && c !== sc.answer;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setCheckSelections((prev) => ({
                              ...prev,
                              [qi]: c,
                            }))
                          }
                          className={`px-3 py-2 rounded-lg border text-left font-semibold transition-colors cursor-pointer ${
                            showOk
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                              : showNg
                                ? 'bg-rose-50 border-rose-500 text-rose-900'
                                : 'bg-slate-50 hover:bg-indigo-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <MathText text={c} />
                        </button>
                      );
                    })}
                  </div>
                  {isAnswered && (
                    <div
                      className={`p-2.5 rounded-lg flex items-start gap-2 leading-relaxed ${
                        isCorrect
                          ? 'bg-emerald-50 text-emerald-950 border border-emerald-200'
                          : 'bg-rose-50 text-rose-950 border border-rose-200'
                      }`}
                    >
                      {isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-bold">
                          {isCorrect
                            ? '正解！自力でバッチリ解けています！'
                            : '惜しい！解説を確認してもう一回チャレンジしよう'}
                        </p>
                        <div className="mt-0.5">
                          <MathText text={sc.explanation} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Summary & Next Study Action */}
      <section
        id={`note-summary-${session.id}`}
        className="bg-amber-50/70 border border-amber-200 border-l-4 border-l-amber-500 rounded-xl p-4 space-y-2.5"
      >
        <h3 className="text-sm font-bold text-amber-950">🔖 今日のまとめ</h3>
        {note.summaryPoints.length > 0 && (
          <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-800 leading-relaxed">
            {note.summaryPoints.map((pt, i) => (
              <li key={i}>
                <MathText text={pt} />
              </li>
            ))}
          </ol>
        )}
        {note.nextStudyAction && (
          <div className="pt-2 border-t border-amber-200 text-xs font-semibold text-amber-950">
            🚀 次にやること: <MathText text={note.nextStudyAction} />
          </div>
        )}
      </section>
    </article>
  );
}
