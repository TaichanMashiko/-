import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Maximize2,
  Minimize2,
  Target,
  XCircle,
} from 'lucide-react';
import { getDeckById, getSlideMeta } from '../services/materialsService';
import type { LectureSession } from '../types';
import { MathText } from './MathText';
import { PdfPageViewer } from './PdfPageViewer';
import { ViewOnlyPdfModal } from './ViewOnlyPdfModal';

interface RichLectureNoteViewProps {
  session: LectureSession;
  compact?: boolean;
  onPracticeTopic?: (topic: string, textbookPage?: number | null) => void;
}

interface NoteSlide {
  id: string;
  badge: string;
  title: string;
  boardPage: number;
  textbookPage?: number | null;
  worksheetPage?: number | null;
  highConfusion?: boolean;
  render: () => React.ReactNode;
}

export function RichLectureNoteView({
  session,
  compact = false,
  onPracticeTopic,
}: RichLectureNoteViewProps) {
  const note = session.richNote;
  const deck = useMemo(() => getDeckById(session.deckId), [session.deckId]);

  const [slideIdx, setSlideIdx] = useState(0);
  const [swapped, setSwapped] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [checkSelections, setCheckSelections] = useState<
    Record<number, string>
  >({});
  const [modalPdf, setModalPdf] = useState<{
    title: string;
    url: string;
    page: number;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);

  // Compute accurate worksheet range from current manifest (fixes old "p.1〜p.1" sessions too)
  const resolvedWorksheetRange = useMemo(() => {
    if (!deck) return session.worksheetPageRange || 'p.1';
    const pages: number[] = [];
    const start = Math.max(1, session.startPage);
    const end = Math.min(deck.pageCount, Math.max(start, session.endPage));
    for (let p = start; p <= end; p++) {
      const m = getSlideMeta(deck, p);
      if (m?.worksheetPage) pages.push(m.worksheetPage);
    }
    if (pages.length === 0) return session.worksheetPageRange || 'p.1';
    const minW = Math.min(...pages);
    const maxW = Math.max(...pages);
    return minW === maxW ? `p.${minW}` : `p.${minW}〜p.${maxW}`;
  }, [deck, session.endPage, session.startPage, session.worksheetPageRange]);

  const firstWorksheetPage = useMemo(() => {
    const m = getSlideMeta(deck, session.startPage);
    return m?.worksheetPage ?? 1;
  }, [deck, session.startPage]);

  // Helper: map a section's textbookPage or index to the closest digital board slidePage in this session
  const findBoardPage = (
    tbPage: number | null | undefined,
    orderRatio: number
  ): number => {
    if (deck && tbPage) {
      const start = Math.max(1, session.startPage);
      const end = Math.min(deck.pageCount, Math.max(start, session.endPage));
      for (let p = start; p <= end; p++) {
        const meta = getSlideMeta(deck, p);
        if (meta?.textbookPage === tbPage) return p;
      }
    }
    const span = Math.max(0, session.endPage - session.startPage);
    return Math.min(
      deck?.pageCount ?? session.endPage,
      session.startPage + Math.round(span * orderRatio)
    );
  };

  // Build bite-sized, low-density slides from the AI-refined RichLectureNote
  const slides: NoteSlide[] = useMemo(() => {
    if (!note) return [];
    const list: NoteSlide[] = [];
    const dateStr = new Date(session.startedAtMs).toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    // Slide 1: Cover & Learning Goal
    list.push({
      id: 'cover',
      badge: '今日の学習目標',
      title: session.deckTitle,
      boardPage: session.startPage,
      worksheetPage: firstWorksheetPage,
      render: () => (
        <div className="flex flex-col justify-center h-full space-y-5 px-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="px-2.5 py-1 rounded-full bg-slate-100 font-semibold text-slate-700">
              📅 {dateStr}
            </span>
            {session.textbookPageRange && (
              <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold">
                教科書 {session.textbookPageRange}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
              ワーク {resolvedWorksheetRange}
            </span>
          </div>

          <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {session.deckTitle}
          </h2>

          <div className="bg-blue-50/80 border-l-4 border-blue-600 rounded-r-xl p-4 text-sm sm:text-base text-slate-900 leading-relaxed">
            <span className="block text-xs font-bold text-blue-700 mb-1">
              🎯 学習目標
            </span>
            <MathText text={note.learningGoal} />
          </div>

          {note.comprehensionOverview && (
            <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5 text-xs sm:text-sm text-indigo-950 leading-relaxed">
              <span className="font-bold text-indigo-700 mr-1.5">
                📊 復習アドバイス:
              </span>
              <MathText text={note.comprehensionOverview} />
            </div>
          )}

          {/* View-only PDF buttons (NO raw download links!) */}
          {deck && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              {deck.worksheetQuestionPdfUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setModalPdf({
                      title: `${deck.title} ワーク問題`,
                      url: deck.worksheetQuestionPdfUrl,
                      page: firstWorksheetPage,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer"
                >
                  📄 ワーク問題を見る（p.{firstWorksheetPage}〜）
                </button>
              )}
              {deck.worksheetAnswerPdfUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setModalPdf({
                      title: `${deck.title} ワーク解答`,
                      url: deck.worksheetAnswerPdfUrl,
                      page: firstWorksheetPage,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-semibold cursor-pointer"
                >
                  ✅ ワーク解答を見る
                </button>
              )}
              {deck.detailedAnswerPdfUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setModalPdf({
                      title: `${deck.title} 教科書 詳細解答`,
                      url: deck.detailedAnswerPdfUrl,
                      page: 1,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 font-semibold cursor-pointer"
                >
                  📘 詳細解答を見る
                </button>
              )}
            </div>
          )}
        </div>
      ),
    });

    // Section Slides (split cleanly so each slide is concise and easy to read)
    const totalSections = Math.max(1, note.sections.length);
    note.sections.forEach((sec, idx) => {
      const bp = findBoardPage(sec.textbookPage, (idx + 0.5) / totalSections);
      const wsPage =
        sec.worksheetPage || getSlideMeta(deck, bp)?.worksheetPage || firstWorksheetPage;
      const icon =
        sec.kind === 'definition' ? '📖' : sec.kind === 'theorem' ? '📜' : '📌';

      // Card A: Core Concept & Formula
      list.push({
        id: `sec-a-${idx}`,
        badge: `${icon} ポイント ${idx + 1}`,
        title: sec.title,
        boardPage: bp,
        textbookPage: sec.textbookPage,
        worksheetPage: wsPage,
        highConfusion: sec.highConfusion,
        render: () => (
          <div className="flex flex-col justify-center h-full space-y-4 px-2 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              {sec.highConfusion && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                  <Flame className="w-3.5 h-3.5" />
                  つまずき集中・超ていねい解説
                </span>
              )}
              <span className="text-amber-500 text-xs font-bold">
                {'★'.repeat(Math.min(3, Math.max(1, sec.importance)))}
              </span>
            </div>

            <h3 className="text-lg sm:text-2xl font-bold text-slate-900">
              {icon} {sec.title}
            </h3>

            <div className="text-sm sm:text-base text-slate-800 leading-relaxed">
              <MathText text={sec.content} />
            </div>

            {sec.formula && (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-4 py-3 text-base sm:text-lg text-slate-900 overflow-x-auto">
                <MathText
                  text={
                    sec.formula.includes('$')
                      ? sec.formula
                      : `$$${sec.formula}$$`
                  }
                />
              </div>
            )}

            {onPracticeTopic && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onPracticeTopic(sec.title, sec.textbookPage ?? null)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>この内容の類題を解く</span>
                </button>
              </div>
            )}
          </div>
        ),
      });

      // Card B: Steps + Caution + Prerequisite Tip (separate slide so nothing is cramped!)
      if (
        (sec.steps && sec.steps.length > 0) ||
        sec.caution ||
        sec.tip
      ) {
        list.push({
          id: `sec-b-${idx}`,
          badge: `🪜 解き方＆注意 (${idx + 1})`,
          title: `${sec.title} の攻略`,
          boardPage: bp,
          textbookPage: sec.textbookPage,
          worksheetPage: wsPage,
          highConfusion: sec.highConfusion,
          render: () => (
            <div className="flex flex-col justify-center h-full space-y-4 px-2 sm:px-6">
              <h3 className="text-base sm:text-xl font-bold text-slate-900">
                🪜 {sec.title} — 解き方とつまずき対策
              </h3>

              {sec.steps && sec.steps.length > 0 && (
                <ol className="space-y-2 text-xs sm:text-sm">
                  {sec.steps.map((st, si) => (
                    <li
                      key={si}
                      className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    >
                      <span className="shrink-0 w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center">
                        {si + 1}
                      </span>
                      <span className="text-slate-800 leading-relaxed pt-0.5">
                        <MathText text={st} />
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {sec.caution && (
                <div className="bg-rose-50 border-l-4 border-rose-500 rounded-r-xl p-3 text-xs sm:text-sm text-rose-950">
                  <strong className="text-rose-700 block mb-0.5">
                    ⚠️ 間違いやすいポイント
                  </strong>
                  <MathText text={sec.caution} />
                </div>
              )}

              {sec.tip && (
                <div className="bg-emerald-50 border-l-4 border-emerald-500 rounded-r-xl p-3 text-xs sm:text-sm text-emerald-950">
                  <strong className="text-emerald-700 block mb-0.5">
                    💡 コツ・前提知識リマインダー
                  </strong>
                  <MathText text={sec.tip} />
                </div>
              )}
            </div>
          ),
        });
      }
    });

    // Class Q&A Slides (1 per slide)
    (note.classQA ?? []).forEach((qa, qi) => {
      const bp = qa.slidePage || findBoardPage(null, 0.5);
      list.push({
        id: `qa-${qi}`,
        badge: `💬 授業中の疑問 Q&A`,
        title: `疑問 ${qi + 1}`,
        boardPage: bp,
        render: () => (
          <div className="flex flex-col justify-center h-full space-y-5 px-2 sm:px-6">
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-1">
              <span className="text-xs font-bold text-rose-600">
                Q. 授業で出た疑問
              </span>
              <p className="text-base sm:text-lg font-bold text-slate-900">
                <MathText text={qa.studentQuestion} />
              </p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-1">
              <span className="text-xs font-bold text-blue-700">
                A. わかりやすい解説
              </span>
              <div className="text-sm sm:text-base text-slate-800 leading-relaxed">
                <MathText text={qa.answer} />
              </div>
            </div>
          </div>
        ),
      });
    });

    // Worked Examples (1 problem per slide, clean steps)
    note.examples.forEach((ex, ei) => {
      const bp = findBoardPage(ex.textbookPage, 0.7);
      const wsPage =
        ex.worksheetPage || getSlideMeta(deck, bp)?.worksheetPage || firstWorksheetPage;
      list.push({
        id: `ex-${ei}`,
        badge: `✏️ 例題 ${ei + 1}`,
        title: ex.title,
        boardPage: bp,
        textbookPage: ex.textbookPage,
        worksheetPage: wsPage,
        render: () => (
          <div className="flex flex-col justify-center h-full space-y-3.5 px-2 sm:px-6">
            <h3 className="text-base sm:text-xl font-bold text-slate-900">
              ✏️ {ex.title}
            </h3>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm sm:text-base font-semibold text-slate-900">
              <MathText text={ex.problem} />
            </div>
            {ex.approach && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-amber-950">
                <strong>💡 最初の一手:</strong>{' '}
                <MathText text={ex.approach} />
              </div>
            )}
            <ol className="space-y-1.5 text-xs sm:text-sm">
              {ex.solutionSteps.map((step, si) => (
                <li key={si} className="flex items-start gap-2 text-slate-800">
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px]">
                    {si + 1}
                  </span>
                  <span className="leading-relaxed">
                    <MathText text={step} />
                  </span>
                </li>
              ))}
            </ol>
            {ex.finalAnswer && (
              <div className="text-sm sm:text-base font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2">
                答え: <MathText text={ex.finalAnswer} />
              </div>
            )}
          </div>
        ),
      });
    });

    // Formula Guide Slide
    if (note.formulaGuide.length > 0) {
      list.push({
        id: 'formula-guide',
        badge: '🧭 公式の使い分け',
        title: '公式・解法の使い分けガイド',
        boardPage: session.endPage,
        render: () => (
          <div className="flex flex-col justify-center h-full space-y-4 px-2 sm:px-6">
            <h3 className="text-base sm:text-xl font-bold text-slate-900">
              🧭 公式・解法の使い分けガイド
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3">こんなとき</th>
                    <th className="py-2.5 px-3">使う公式</th>
                    <th className="py-2.5 px-3">ポイント</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {note.formulaGuide.map((fg, i) => (
                    <tr key={i}>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                        <MathText text={fg.condition} />
                      </td>
                      <td className="py-2.5 px-3 text-indigo-900">
                        <MathText text={fg.formula} />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <MathText text={fg.note} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ),
      });
    }

    // Self-Check Quiz Slides (1 question per slide)
    (note.selfChecks ?? []).forEach((sc, qi) => {
      list.push({
        id: `check-${qi}`,
        badge: `✅ 自力チェック ${qi + 1}`,
        title: `確認クイズ ${qi + 1}`,
        boardPage: session.endPage,
        render: () => {
          const chosen = checkSelections[qi];
          const isAnswered = Boolean(chosen);
          const isCorrect = isAnswered && chosen === sc.answer;
          return (
            <div className="flex flex-col justify-center h-full space-y-4 px-2 sm:px-6">
              <h3 className="text-base sm:text-xl font-bold text-slate-900">
                ✅ Q{qi + 1}. <MathText text={sc.question} />
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                {sc.choices.map((c) => {
                  const isSel = chosen === c;
                  const showOk = isAnswered && c === sc.answer;
                  const showNg = isAnswered && isSel && c !== sc.answer;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setCheckSelections((prev) => ({ ...prev, [qi]: c }))
                      }
                      className={`px-4 py-3 rounded-xl border text-left font-semibold transition-colors cursor-pointer ${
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
                  className={`p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2 ${
                    isCorrect
                      ? 'bg-emerald-50 text-emerald-950 border border-emerald-200'
                      : 'bg-rose-50 text-rose-950 border border-rose-200'
                  }`}
                >
                  {isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-bold">
                      {isCorrect ? '正解！自力でバッチリ解けています！' : '惜しい！解説を確認しよう'}
                    </p>
                    <div className="mt-1">
                      <MathText text={sc.explanation} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        },
      });
    });

    // Final Summary Slide
    list.push({
      id: 'summary',
      badge: '🔖 まとめ',
      title: '今日のまとめ＆次にやること',
      boardPage: session.endPage,
      worksheetPage: firstWorksheetPage,
      render: () => (
        <div className="flex flex-col justify-center h-full space-y-5 px-2 sm:px-6">
          <h3 className="text-lg sm:text-2xl font-bold text-amber-950">
            🔖 今日のまとめ
          </h3>
          <ol className="list-decimal pl-6 space-y-2 text-sm sm:text-base text-slate-800 leading-relaxed">
            {note.summaryPoints.map((pt, i) => (
              <li key={i}>
                <MathText text={pt} />
              </li>
            ))}
          </ol>
          {note.nextStudyAction && (
            <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-xl p-4 text-sm font-semibold text-amber-950">
              🚀 次にやること: <MathText text={note.nextStudyAction} />
            </div>
          )}
        </div>
      ),
    });

    return list;
  }, [
    checkSelections,
    deck,
    firstWorksheetPage,
    note,
    onPracticeTopic,
    resolvedWorksheetRange,
    session.deckTitle,
    session.endPage,
    session.startPage,
    session.startedAtMs,
    session.textbookPageRange,
  ]);

  // Reset slide index when session changes
  useEffect(() => {
    setSlideIdx(0);
    setSwapped(false);
  }, [session.id]);

  // Sync browser fullscreen state
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setIsFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modalPdf) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen, modalPdf, slides.length]);

  const toggleFullscreen = () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      void stageRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    }
  };

  if (!note || slides.length === 0) return null;

  const currentSlide = slides[Math.min(slideIdx, slides.length - 1)];

  return (
    <div className="space-y-3">
      {/* Slide Deck Stage (with Swappable Bottom-Left Original Lecture Slide PiP) */}
      <div
        ref={stageRef}
        className={`${
          isFullscreen
            ? 'fixed inset-0 z-50 h-screen w-screen bg-slate-950 p-3 sm:p-5 flex flex-col gap-3'
            : 'relative flex flex-col gap-2.5'
        }`}
      >
        {/* Top Slide Meta Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs ${
            isFullscreen
              ? 'bg-slate-900 text-slate-100 border border-slate-800'
              : 'bg-slate-100 text-slate-800 border border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-bold">
              {currentSlide.badge}
            </span>
            <span className="font-mono-tabular font-bold">
              {slideIdx + 1} / {slides.length}
            </span>
            {currentSlide.textbookPage && (
              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                教科書 p.{currentSlide.textbookPage}
              </span>
            )}
            {currentSlide.worksheetPage && (
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                ワーク p.{currentSlide.worksheetPage}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSwapped((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
              title="講義記録スライドと元の板書スライドを入れ替え"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{swapped ? '講義記録をメインに' : '元の板書をメインに'}</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isFullscreen ? '全画面終了' : '全画面スライド'}</span>
            </button>
          </div>
        </div>

        {/* Main 16:9 Stage + Bottom-Left Swappable PiP Thumbnail */}
        <div
          className={`relative w-full rounded-2xl overflow-hidden border shadow-sm ${
            isFullscreen
              ? 'flex-1 min-h-0 border-slate-800 bg-white'
              : compact
                ? 'min-h-[380px] border-slate-200 bg-white'
                : 'min-h-[460px] sm:min-h-[520px] border-slate-200 bg-white'
          }`}
        >
          {/* MAIN VIEW */}
          {!swapped ? (
            <div className="w-full h-full overflow-y-auto p-5 sm:p-8 pb-28 sm:pb-32">
              {currentSlide.render()}
            </div>
          ) : (
            <div className="w-full h-full bg-black flex flex-col">
              <PdfPageViewer
                url={deck?.slidePdfUrl ?? null}
                page={currentSlide.boardPage}
                fitToContainer
                darkBackdrop
              />
            </div>
          )}

          {/* BOTTOM-LEFT SWAPPABLE PiP THUMBNAIL (Click to swap main <-> mini!) */}
          {deck?.slidePdfUrl && (
            <button
              type="button"
              onClick={() => setSwapped((v) => !v)}
              title="クリックでメイン画面と入れ替え"
              className="group absolute bottom-3 left-3 z-20 w-40 sm:w-56 aspect-[4/3] rounded-xl overflow-hidden border-2 border-indigo-500/90 hover:border-amber-400 bg-slate-900 shadow-xl transition-all hover:scale-[1.03] cursor-pointer text-left"
            >
              {!swapped ? (
                <div className="w-full h-full pointer-events-none bg-black flex flex-col">
                  <PdfPageViewer
                    url={deck.slidePdfUrl}
                    page={currentSlide.boardPage}
                    fitToContainer
                    darkBackdrop
                  />
                </div>
              ) : (
                <div className="w-full h-full bg-white p-2.5 flex flex-col justify-center gap-1 overflow-hidden">
                  <span className="text-[10px] font-bold text-indigo-600 truncate">
                    {currentSlide.badge}
                  </span>
                  <p className="text-xs font-bold text-slate-900 line-clamp-2">
                    {currentSlide.title}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    講義記録スライド ({slideIdx + 1}/{slides.length})
                  </p>
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-slate-950/85 text-white px-2 py-1 text-[10px] font-bold flex items-center justify-between">
                <span className="truncate">
                  {!swapped
                    ? `板書スライド p.${currentSlide.boardPage}`
                    : '講義記録へ戻す'}
                </span>
                <ArrowLeftRight className="w-3 h-3 text-amber-400 shrink-0 ml-1" />
              </div>
            </button>
          )}
        </div>

        {/* Bottom Slide Controls */}
        <div
          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border ${
            isFullscreen
              ? 'bg-slate-900 border-slate-800 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <button
            type="button"
            disabled={slideIdx <= 0}
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>前のスライド</span>
          </button>

          {/* Dot / Progress Bar */}
          <div className="flex items-center gap-1 overflow-x-auto max-w-[50%] px-1">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(idx)}
                title={`${idx + 1}. ${s.title}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === slideIdx
                    ? 'w-6 bg-indigo-600'
                    : 'w-2 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            disabled={slideIdx >= slides.length - 1}
            onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 cursor-pointer"
          >
            <span>次のスライド</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* View-Only PDF Modal (No download!) */}
      {modalPdf && (
        <ViewOnlyPdfModal
          title={modalPdf.title}
          url={modalPdf.url}
          initialPage={modalPdf.page}
          onClose={() => setModalPdf(null)}
        />
      )}
    </div>
  );
}
