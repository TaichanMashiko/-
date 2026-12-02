import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  HelpCircle,
  Maximize2,
  Minimize2,
  Move,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import type { SlideTargetKind } from '../services/aiTutorService';
import {
  persistLectureSession,
  persistSlideKnowhow,
} from '../services/lectureStore';
import { getDeckById, getSlideMeta } from '../services/materialsService';
import type {
  LectureSession,
  RichLectureNote,
  RichNoteExample,
  RichNoteFormulaGuide,
  RichNoteQA,
  RichNoteSection,
  SlideKnowhow,
} from '../types';
import { inferMathDiagramFromText, MathDiagram } from './MathDiagram';
import { MathText } from './MathText';
import { PdfPageViewer } from './PdfPageViewer';
import { SlideAiTutorDrawer } from './SlideAiTutorDrawer';
import { ViewOnlyPdfModal } from './ViewOnlyPdfModal';

interface RichLectureNoteViewProps {
  session: LectureSession;
  compact?: boolean;
  onPracticeTopic?: (topic: string, textbookPage?: number | null) => void;
  onSessionUpdated?: (session: LectureSession) => void;
}

interface NoteSlide {
  id: string;
  badge: string;
  title: string;
  boardPage: number;
  textbookPage?: number | null;
  worksheetPage?: number | null;
  highConfusion?: boolean;
  targetKind: SlideTargetKind | null;
  targetIndex?: number;
  originalItem: unknown;
  fullContext: string;
  render: () => React.ReactNode;
}

interface SelectionBox {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

/**
 * Extract clean text from a DOM element, converting KaTeX nodes cleanly into `$...$`
 * from their `<annotation encoding="application/x-tex">` without duplicating MathML/HTML text.
 */
function extractCleanElementText(el: Element): string {
  if (el.classList.contains('katex')) {
    const tex = el
      .querySelector('annotation[encoding="application/x-tex"]')
      ?.textContent?.trim();
    return tex ? `$${tex}$` : '';
  }
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('[data-no-extract="true"]').forEach((n) => n.remove());
  clone.querySelectorAll('.katex').forEach((kEl) => {
    const tex = kEl
      .querySelector('annotation[encoding="application/x-tex"]')
      ?.textContent?.trim();
    const replacement = document.createTextNode(tex ? ` $${tex}$ ` : '');
    kEl.replaceWith(replacement);
  });
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function RichLectureNoteView({
  session,
  compact = false,
  onPracticeTopic,
  onSessionUpdated,
}: RichLectureNoteViewProps) {
  const [localSession, setLocalSession] = useState<LectureSession>(session);
  useEffect(() => {
    setLocalSession(session);
  }, [session]);

  const note = localSession.richNote;
  const deck = useMemo(
    () => getDeckById(localSession.deckId),
    [localSession.deckId]
  );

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

  // Draggable PiP offset (dx right, dy up from bottom-left)
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>({
    x: 12,
    y: 12,
  });
  const pipDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  // Region selection & AI tutor state
  const [selectMode, setSelectMode] = useState(false);
  const [dragBox, setDragBox] = useState<SelectionBox | null>(null);
  const [activeSelection, setActiveSelection] = useState<{
    box: SelectionBox;
    excerpt: string;
    croppedImageBase64?: string;
  } | null>(null);
  const selectStartRef = useRef<{ x: number; y: number } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const slideContentRef = useRef<HTMLDivElement | null>(null);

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
      targetKind: 'cover',
      originalItem: {
        learningGoal: note.learningGoal,
        comprehensionOverview: note.comprehensionOverview,
      },
      fullContext: `学習目標: ${note.learningGoal}\n復習アドバイス: ${note.comprehensionOverview}`,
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

      // Card A: Core Concept & Formula (with visual math diagram when applicable!)
      const secDiagram =
        sec.diagram ??
        inferMathDiagramFromText(`${sec.title} ${sec.content} ${sec.formula ?? ''}`);

      list.push({
        id: `sec-a-${idx}`,
        badge: `${icon} ポイント ${idx + 1}`,
        title: sec.title,
        boardPage: bp,
        textbookPage: sec.textbookPage,
        worksheetPage: wsPage,
        highConfusion: sec.highConfusion,
        targetKind: 'section',
        targetIndex: idx,
        originalItem: sec,
        fullContext: `見出し: ${sec.title}\n解説: ${sec.content}\n公式: ${sec.formula ?? ''}\n手順: ${(sec.steps ?? []).join(' / ')}\n注意: ${sec.caution ?? ''}\nコツ: ${sec.tip ?? ''}`,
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

            <div
              className={
                secDiagram
                  ? 'grid grid-cols-1 md:grid-cols-[1fr_250px] gap-4 items-center'
                  : 'space-y-4'
              }
            >
              <div className="space-y-3">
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
              </div>

              {secDiagram && <MathDiagram spec={secDiagram} />}
            </div>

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
          targetKind: 'section',
          targetIndex: idx,
          originalItem: sec,
          fullContext: `見出し: ${sec.title}\n解説: ${sec.content}\n手順: ${(sec.steps ?? []).join(' / ')}\n注意: ${sec.caution ?? ''}\nコツ: ${sec.tip ?? ''}`,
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
        targetKind: 'qa',
        targetIndex: qi,
        originalItem: qa,
        fullContext: `疑問: ${qa.studentQuestion}\n回答: ${qa.answer}`,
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

    // Worked Examples (1 problem per slide, clean steps + visual math diagram!)
    note.examples.forEach((ex, ei) => {
      const bp = findBoardPage(ex.textbookPage, 0.7);
      const wsPage =
        ex.worksheetPage || getSlideMeta(deck, bp)?.worksheetPage || firstWorksheetPage;
      const exDiagram =
        ex.diagram ??
        inferMathDiagramFromText(
          `${ex.problem} ${ex.approach} ${ex.solutionSteps.join(' ')}`
        );
      list.push({
        id: `ex-${ei}`,
        badge: `✏️ 例題 ${ei + 1}`,
        title: ex.title,
        boardPage: bp,
        textbookPage: ex.textbookPage,
        worksheetPage: wsPage,
        targetKind: 'example',
        targetIndex: ei,
        originalItem: ex,
        fullContext: `例題: ${ex.title}\n問題: ${ex.problem}\n方針: ${ex.approach}\n解答手順: ${ex.solutionSteps.join(' / ')}\n答え: ${ex.finalAnswer}`,
        render: () => (
          <div className="flex flex-col justify-center h-full space-y-3.5 px-2 sm:px-6">
            <h3 className="text-base sm:text-xl font-bold text-slate-900">
              ✏️ {ex.title}
            </h3>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm sm:text-base font-semibold text-slate-900">
              <MathText text={ex.problem} />
            </div>
            <div
              className={
                exDiagram
                  ? 'grid grid-cols-1 md:grid-cols-[1fr_250px] gap-4 items-start'
                  : 'space-y-3'
              }
            >
              <div className="space-y-2.5">
                {ex.approach && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-amber-950">
                    <strong>💡 最初の一手:</strong>{' '}
                    <MathText text={ex.approach} />
                  </div>
                )}
                <ol className="space-y-1.5 text-xs sm:text-sm">
                  {ex.solutionSteps.map((step, si) => (
                    <li key={si} className="flex items-start gap-2 text-slate-800">
                      <span
                        data-no-extract="true"
                        className="shrink-0 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[11px]"
                      >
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
              {exDiagram && <MathDiagram spec={exDiagram} />}
            </div>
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
        targetKind: 'formulaGuide',
        originalItem: { items: note.formulaGuide },
        fullContext: note.formulaGuide
          .map((fg) => `${fg.condition} → ${fg.formula} (${fg.note})`)
          .join('\n'),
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
        targetKind: null,
        originalItem: sc,
        fullContext: `確認クイズ: ${sc.question}\n選択肢: ${sc.choices.join(' / ')}\n正解: ${sc.answer}\n解説: ${sc.explanation}`,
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
      targetKind: 'summary',
      originalItem: {
        summaryPoints: note.summaryPoints,
        nextStudyAction: note.nextStudyAction,
      },
      fullContext: `まとめ: ${note.summaryPoints.join(' / ')}\n次にやること: ${note.nextStudyAction}`,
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
    setSelectMode(false);
    setDragBox(null);
    setActiveSelection(null);
  }, [session.id]);

  // Clear selection when switching slides
  useEffect(() => {
    setSelectMode(false);
    setDragBox(null);
    setActiveSelection(null);
  }, [slideIdx, swapped]);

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
      if (e.key === 'Escape') {
        if (selectMode) {
          setSelectMode(false);
          setDragBox(null);
          return;
        }
        if (activeSelection) {
          setActiveSelection(null);
          return;
        }
        if (isFullscreen) {
          setIsFullscreen(false);
        }
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSelection, isFullscreen, modalPdf, selectMode, slides.length]);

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

  // --- Draggable PiP Handlers ---
  const handlePipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pipDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pipPos.x,
      origY: pipPos.y,
      moved: false,
    };
  };

  const handlePipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pipDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) >= 6) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    const boxRect = canvasBoxRef.current?.getBoundingClientRect();
    const pipW = e.currentTarget.offsetWidth || 150;
    const pipH = e.currentTarget.offsetHeight || 112;
    const maxX = boxRect ? Math.max(8, boxRect.width - pipW - 8) : 600;
    const maxY = boxRect ? Math.max(8, boxRect.height - pipH - 8) : 400;
    // pipPos.x = left offset, pipPos.y = bottom offset
    const nextX = Math.min(maxX, Math.max(8, drag.origX + dx));
    const nextY = Math.min(maxY, Math.max(8, drag.origY - dy));
    setPipPos({ x: nextX, y: nextY });
  };

  const handlePipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pipDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    pipDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!drag.moved) {
      setSwapped((v) => !v);
    }
  };

  // --- Region Selection Handlers ---
  const handleSelectPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectMode) return;
    const rect = canvasBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    selectStartRef.current = { x: xPct, y: yPct };
    setDragBox({ xPct, yPct, wPct: 0, hPct: 0 });
  };

  const handleSelectPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = selectStartRef.current;
    if (!start || !selectMode) return;
    const rect = canvasBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const curXPct = Math.min(
      100,
      Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const curYPct = Math.min(
      100,
      Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)
    );
    setDragBox({
      xPct: Math.min(start.x, curXPct),
      yPct: Math.min(start.y, curYPct),
      wPct: Math.abs(curXPct - start.x),
      hPct: Math.abs(curYPct - start.y),
    });
  };

  const handleSelectPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectStartRef.current || !selectMode) return;
    selectStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const containerRect = canvasBoxRef.current?.getBoundingClientRect();
    if (!containerRect || !dragBox || (dragBox.wPct < 1.5 && dragBox.hPct < 1.5)) {
      setDragBox(null);
      return;
    }

    const selClientLeft = containerRect.left + (dragBox.xPct / 100) * containerRect.width;
    const selClientTop = containerRect.top + (dragBox.yPct / 100) * containerRect.height;
    const selClientRight = selClientLeft + (dragBox.wPct / 100) * containerRect.width;
    const selClientBottom = selClientTop + (dragBox.hPct / 100) * containerRect.height;

    let excerpt = '';
    let croppedImageBase64: string | undefined;

    if (!swapped && slideContentRef.current) {
      // Extract clean text (with proper $LaTeX$) from elements overlapping the drawn rectangle
      const candidates = Array.from(
        slideContentRef.current.querySelectorAll(
          'h2, h3, p, li, td, th, .katex'
        )
      );
      const overlapping = candidates.filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return (
          r.right >= selClientLeft &&
          r.left <= selClientRight &&
          r.bottom >= selClientTop &&
          r.top <= selClientBottom
        );
      });
      // Skip child elements if their ancestor is already in the overlapping list (prevents duplication)
      const topLevel = overlapping.filter(
        (el) => !overlapping.some((other) => other !== el && other.contains(el))
      );
      const picked: string[] = [];
      const seen = new Set<string>();
      for (const el of topLevel) {
        const txt = extractCleanElementText(el);
        if (txt && !seen.has(txt)) {
          seen.add(txt);
          picked.push(txt);
        }
      }
      excerpt = picked.join('\n').slice(0, 500);
    } else if (swapped && canvasBoxRef.current) {
      // Crop the exact drawn region from the rendered PDF <canvas>
      const pdfCanvas = canvasBoxRef.current.querySelector('canvas');
      if (pdfCanvas && pdfCanvas.width > 0 && pdfCanvas.height > 0) {
        const cr = pdfCanvas.getBoundingClientRect();
        const interLeft = Math.max(selClientLeft, cr.left);
        const interTop = Math.max(selClientTop, cr.top);
        const interRight = Math.min(selClientRight, cr.right);
        const interBottom = Math.min(selClientBottom, cr.bottom);
        if (interRight > interLeft + 4 && interBottom > interTop + 4) {
          const scaleX = pdfCanvas.width / cr.width;
          const scaleY = pdfCanvas.height / cr.height;
          const sx = (interLeft - cr.left) * scaleX;
          const sy = (interTop - cr.top) * scaleY;
          const sw = (interRight - interLeft) * scaleX;
          const sh = (interBottom - interTop) * scaleY;
          const outW = Math.min(640, Math.max(80, Math.round(sw)));
          const outH = Math.max(40, Math.round((sh / sw) * outW));
          const off = document.createElement('canvas');
          off.width = outW;
          off.height = outH;
          const ctx = off.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outW, outH);
            ctx.drawImage(pdfCanvas, sx, sy, sw, sh, 0, 0, outW, outH);
            try {
              croppedImageBase64 = off.toDataURL('image/jpeg', 0.78);
            } catch {
              // ignore tainted canvas
            }
          }
        }
      }
      excerpt = `元の板書スライド p.${currentSlide.boardPage}（${currentSlide.title}）の囲んだ箇所`;
    }

    if (!excerpt) {
      excerpt = `${currentSlide.badge}「${currentSlide.title}」の囲んだ部分`;
    }

    setSelectMode(false);
    setActiveSelection({
      box: dragBox,
      excerpt,
      croppedImageBase64,
    });
    setDragBox(null);
  };

  if (!note || slides.length === 0) return null;

  const currentSlide = slides[Math.min(slideIdx, slides.length - 1)];

  const handleApplyImprovedItem = async (
    improvedItem: Record<string, unknown> | null,
    knowhow: SlideKnowhow
  ) => {
    // 1. Always save know-how for future slides
    await persistSlideKnowhow(localSession.roomId, knowhow);

    // 2. Patch current slide's RichLectureNote if rebuild returned improved data
    if (!improvedItem || !currentSlide.targetKind || !localSession.richNote) {
      return;
    }

    const nextNote: RichLectureNote = {
      ...localSession.richNote,
      sections: [...localSession.richNote.sections],
      examples: [...localSession.richNote.examples],
      classQA: [...(localSession.richNote.classQA ?? [])],
      formulaGuide: [...localSession.richNote.formulaGuide],
      summaryPoints: [...localSession.richNote.summaryPoints],
    };

    const idx = currentSlide.targetIndex ?? 0;

    if (currentSlide.targetKind === 'cover') {
      if (typeof improvedItem.learningGoal === 'string' && improvedItem.learningGoal.trim()) {
        nextNote.learningGoal = improvedItem.learningGoal.trim();
      }
      if (
        typeof improvedItem.comprehensionOverview === 'string' &&
        improvedItem.comprehensionOverview.trim()
      ) {
        nextNote.comprehensionOverview = improvedItem.comprehensionOverview.trim();
      }
    } else if (currentSlide.targetKind === 'section' && nextNote.sections[idx]) {
      const prev = nextNote.sections[idx];
      const updatedSec: RichNoteSection = {
        ...prev,
        title: String(improvedItem.title || prev.title),
        content: String(improvedItem.content || prev.content),
        highConfusion: true,
        steps: Array.isArray(improvedItem.steps)
          ? improvedItem.steps.map(String).filter(Boolean)
          : prev.steps,
        formula:
          typeof improvedItem.formula === 'string'
            ? improvedItem.formula
            : prev.formula,
        caution:
          typeof improvedItem.caution === 'string'
            ? improvedItem.caution
            : prev.caution,
        tip:
          typeof improvedItem.tip === 'string' ? improvedItem.tip : prev.tip,
      };
      nextNote.sections[idx] = updatedSec;
    } else if (currentSlide.targetKind === 'example' && nextNote.examples[idx]) {
      const prev = nextNote.examples[idx];
      const updatedEx: RichNoteExample = {
        ...prev,
        title: String(improvedItem.title || prev.title),
        problem: String(improvedItem.problem || prev.problem),
        approach: String(improvedItem.approach || prev.approach),
        solutionSteps: Array.isArray(improvedItem.solutionSteps)
          ? improvedItem.solutionSteps.map(String).filter(Boolean)
          : prev.solutionSteps,
        finalAnswer: String(improvedItem.finalAnswer || prev.finalAnswer),
        commonMistake:
          typeof improvedItem.commonMistake === 'string'
            ? improvedItem.commonMistake
            : prev.commonMistake,
      };
      nextNote.examples[idx] = updatedEx;
    } else if (currentSlide.targetKind === 'qa' && nextNote.classQA[idx]) {
      const prev = nextNote.classQA[idx];
      const updatedQa: RichNoteQA = {
        ...prev,
        studentQuestion: String(
          improvedItem.studentQuestion || prev.studentQuestion
        ),
        answer: String(improvedItem.answer || prev.answer),
      };
      nextNote.classQA[idx] = updatedQa;
    } else if (
      currentSlide.targetKind === 'formulaGuide' &&
      Array.isArray(improvedItem.items)
    ) {
      const parsed = (improvedItem.items as Array<Record<string, unknown>>)
        .filter((it) => it && typeof it === 'object')
        .map(
          (it): RichNoteFormulaGuide => ({
            condition: String(it.condition || ''),
            formula: String(it.formula || ''),
            note: String(it.note || ''),
          })
        )
        .filter((it) => it.condition || it.formula);
      if (parsed.length > 0) {
        nextNote.formulaGuide = parsed;
      }
    } else if (currentSlide.targetKind === 'summary') {
      if (Array.isArray(improvedItem.summaryPoints)) {
        const pts = improvedItem.summaryPoints.map(String).filter(Boolean);
        if (pts.length > 0) nextNote.summaryPoints = pts;
      }
      if (
        typeof improvedItem.nextStudyAction === 'string' &&
        improvedItem.nextStudyAction.trim()
      ) {
        nextNote.nextStudyAction = improvedItem.nextStudyAction.trim();
      }
    }

    const updatedSession: LectureSession = {
      ...localSession,
      richNote: nextNote,
      updatedAtMs: Date.now(),
    };
    setLocalSession(updatedSession);
    await persistLectureSession(localSession.roomId, updatedSession);
    onSessionUpdated?.(updatedSession);
  };

  return (
    <div className="space-y-3">
      {/* Slide Deck Stage (with Smaller Draggable Swappable PiP & Region-Select AI Help) */}
      <div
        ref={stageRef}
        className={`${
          isFullscreen
            ? 'fixed inset-0 z-50 h-screen w-screen bg-slate-950 p-3 sm:p-5 flex flex-col gap-2.5'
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

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Step 1: AIにわからないところを聞く Button */}
            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  setSelectMode(false);
                  setDragBox(null);
                } else {
                  setActiveSelection(null);
                  setSelectMode(true);
                }
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                selectMode
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
              }`}
              title="わからない部分を四角く囲んでAI先生に質問する"
            >
              {selectMode ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <HelpCircle className="w-3.5 h-3.5" />
              )}
              <span>
                {selectMode ? '範囲選択をキャンセル' : 'AIにわからないところを聞く'}
              </span>
            </button>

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

        {/* Main Stage (never changes width or height when selecting or opening AI drawer!) */}
        <div
          className={`relative flex flex-col gap-3 ${
            isFullscreen ? 'flex-1 min-h-0' : ''
          }`}
        >
          {/* Main 16:9 Stage + Draggable Smaller PiP Thumbnail */}
          <div
            ref={canvasBoxRef}
            className={`relative w-full rounded-2xl overflow-hidden border shadow-sm ${
              isFullscreen
                ? 'flex-1 min-h-0 border-slate-800 bg-white'
                : compact
                  ? 'min-h-[380px] border-slate-200 bg-white'
                  : 'min-h-[460px] sm:min-h-[520px] border-slate-200 bg-white'
            }`}
          >
            {/* Floating Select Mode Instruction Banner (never shifts slide height!) */}
            {selectMode && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 max-w-[92%] bg-amber-100/95 backdrop-blur-xs border border-amber-400 text-amber-950 rounded-xl px-3.5 py-2 text-xs font-bold shadow-md flex items-center gap-2">
                <span>
                  ✏️ わからない部分をドラッグして四角く囲んでください
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(false);
                    setDragBox(null);
                  }}
                  className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 hover:bg-amber-50 cursor-pointer shrink-0"
                >
                  キャンセル
                </button>
              </div>
            )}
            {/* MAIN VIEW */}
            {!swapped ? (
              <div
                ref={slideContentRef}
                className="w-full h-full overflow-y-auto p-5 sm:p-8 pb-24"
              >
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

            {/* Highlight box for active selection (percentage-locked, never shifts!) */}
            {activeSelection && (
              <div
                style={{
                  left: `${activeSelection.box.xPct}%`,
                  top: `${activeSelection.box.yPct}%`,
                  width: `${activeSelection.box.wPct}%`,
                  height: `${activeSelection.box.hPct}%`,
                }}
                className="pointer-events-none absolute z-20 rounded-lg border-2 border-dashed border-amber-500 bg-amber-400/15 shadow-sm"
              />
            )}

            {/* Interactive Region Selection Overlay */}
            {selectMode && (
              <div
                onPointerDown={handleSelectPointerDown}
                onPointerMove={handleSelectPointerMove}
                onPointerUp={handleSelectPointerUp}
                className="absolute inset-0 z-30 cursor-crosshair touch-none bg-indigo-950/5"
              >
                {dragBox && (
                  <div
                    style={{
                      left: `${dragBox.xPct}%`,
                      top: `${dragBox.yPct}%`,
                      width: `${dragBox.wPct}%`,
                      height: `${dragBox.hPct}%`,
                    }}
                    className="pointer-events-none absolute rounded-lg border-2 border-indigo-600 bg-indigo-500/20"
                  />
                )}
              </div>
            )}

            {/* SMALLER, DRAGGABLE SWAPPABLE PiP THUMBNAIL */}
            {deck?.slidePdfUrl && !selectMode && (
              <div
                role="button"
                tabIndex={0}
                onPointerDown={handlePipPointerDown}
                onPointerMove={handlePipPointerMove}
                onPointerUp={handlePipPointerUp}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSwapped((v) => !v);
                  }
                }}
                style={{
                  left: `${pipPos.x}px`,
                  bottom: `${pipPos.y}px`,
                }}
                title="ドラッグで自由に移動 ／ クリックでメイン画面と入れ替え"
                className="group absolute z-20 w-32 sm:w-40 aspect-[4/3] rounded-xl overflow-hidden border-2 border-indigo-500/90 hover:border-amber-400 bg-slate-900 shadow-lg select-none touch-none cursor-grab active:cursor-grabbing text-left"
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
                  <div className="w-full h-full pointer-events-none bg-white p-2 flex flex-col justify-center gap-0.5 overflow-hidden">
                    <span className="text-[9px] font-bold text-indigo-600 truncate">
                      {currentSlide.badge}
                    </span>
                    <p className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-tight">
                      {currentSlide.title}
                    </p>
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/85 text-white px-1.5 py-0.5 text-[9px] font-bold flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-0.5 truncate">
                    <Move className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {!swapped ? `板書 p.${currentSlide.boardPage}` : '講義記録へ'}
                    </span>
                  </span>
                  <ArrowLeftRight className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                </div>
              </div>
            )}

            {/* Fullscreen: Floating AI Drawer docked on opposite side of circled box so slide NEVER shifts */}
            {activeSelection && isFullscreen && (
              <div
                className={`absolute top-3 bottom-3 z-40 w-[380px] max-w-[92%] flex flex-col justify-center ${
                  activeSelection.box.xPct + activeSelection.box.wPct / 2 > 55
                    ? 'left-3'
                    : 'right-3'
                }`}
              >
                <SlideAiTutorDrawer
                  roomId={localSession.roomId}
                  subject={
                    deck?.subject ||
                    (localSession.deckId.startsWith('m2-') ? '数学Ⅱ' : '数学Ⅰ')
                  }
                  chapter={localSession.chapter}
                  deckTitle={localSession.deckTitle}
                  slideBadge={currentSlide.badge}
                  slideTitle={currentSlide.title}
                  slideFullContext={currentSlide.fullContext}
                  targetKind={currentSlide.targetKind}
                  originalItem={currentSlide.originalItem}
                  selectedExcerpt={activeSelection.excerpt}
                  croppedImageBase64={activeSelection.croppedImageBase64}
                  onApplyImprovedItem={handleApplyImprovedItem}
                  onReselect={() => {
                    setActiveSelection(null);
                    setSelectMode(true);
                  }}
                  onClose={() => setActiveSelection(null)}
                />
              </div>
            )}
          </div>

          {/* Non-fullscreen: AI Clarification & Slide Rebuild Panel cleanly below slide */}
          {activeSelection && !isFullscreen && (
            <div className="w-full">
              <SlideAiTutorDrawer
                roomId={localSession.roomId}
                subject={
                  deck?.subject ||
                  (localSession.deckId.startsWith('m2-') ? '数学Ⅱ' : '数学Ⅰ')
                }
                chapter={localSession.chapter}
                deckTitle={localSession.deckTitle}
                slideBadge={currentSlide.badge}
                slideTitle={currentSlide.title}
                slideFullContext={currentSlide.fullContext}
                targetKind={currentSlide.targetKind}
                originalItem={currentSlide.originalItem}
                selectedExcerpt={activeSelection.excerpt}
                croppedImageBase64={activeSelection.croppedImageBase64}
                onApplyImprovedItem={handleApplyImprovedItem}
                onReselect={() => {
                  setActiveSelection(null);
                  setSelectMode(true);
                }}
                onClose={() => setActiveSelection(null)}
              />
            </div>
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
