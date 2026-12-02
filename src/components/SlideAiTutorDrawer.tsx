import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crop,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  explainConfusedSlideRegion,
  rebuildSlideAndExtractKnowhow,
  type SlideTargetKind,
} from '../services/aiTutorService';
import type { MathDiagramSpec, SlideKnowhow, SlideQaMessage } from '../types';
import { inferMathDiagramFromText, MathDiagram } from './MathDiagram';
import { MathText } from './MathText';

function parseAiMessageWithDiagrams(
  text: string,
  fallbackContext: string
): { cleanText: string; diagrams: MathDiagramSpec[] } {
  const diagrams: MathDiagramSpec[] = [];
  const cleanText = text
    .replace(/```diagram\s*([\s\S]*?)```/gi, (_m, jsonStr: string) => {
      try {
        const obj = JSON.parse(jsonStr.trim()) as MathDiagramSpec;
        if (obj && typeof obj.type === 'string') {
          diagrams.push(obj);
        }
      } catch {
        // ignore malformed diagram block
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (diagrams.length === 0) {
    const inferred = inferMathDiagramFromText(`${text}\n${fallbackContext}`);
    if (inferred) diagrams.push(inferred);
  }
  return { cleanText, diagrams };
}

interface SlideAiTutorDrawerProps {
  roomId: string;
  subject: string;
  chapter: number;
  deckTitle: string;
  slideBadge: string;
  slideTitle: string;
  slideFullContext: string;
  targetKind: SlideTargetKind | null;
  originalItem: unknown;
  selectedExcerpt: string;
  croppedImageBase64?: string;
  onApplyImprovedItem: (
    improvedItem: Record<string, unknown> | null,
    knowhow: SlideKnowhow
  ) => Promise<void>;
  onReselect: () => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  '式変形の途中がどうしてこうなるのかわからない',
  'なぜこの公式・考え方を使うのかわからない',
  '記号や言葉の意味がよくわからない',
  'もっと具体例を使ってかみ砕いて教えて',
];

export function SlideAiTutorDrawer({
  roomId,
  subject,
  chapter,
  deckTitle,
  slideBadge,
  slideTitle,
  slideFullContext,
  targetKind,
  originalItem,
  selectedExcerpt,
  croppedImageBase64,
  onApplyImprovedItem,
  onReselect,
  onClose,
}: SlideAiTutorDrawerProps) {
  const [messages, setMessages] = useState<SlideQaMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<{
    rebuilt: boolean;
    knowhow: SlideKnowhow;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, loading, savedResult]);

  const handleAsk = async (questionOverride?: string) => {
    const q = (questionOverride ?? input).trim();
    if (!q || loading || rebuilding) return;
    setErrorMsg(null);
    const nextHistory: SlideQaMessage[] = [
      ...messages,
      { role: 'student', text: q },
    ];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const reply = await explainConfusedSlideRegion({
        subject,
        deckTitle,
        slideBadge,
        slideTitle,
        slideFullContext,
        selectedExcerpt,
        userQuestion: q,
        history: messages,
        croppedImageBase64,
      });
      setMessages([...nextHistory, { role: 'ai', text: reply }]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `AI解説の取得に失敗しました: ${err.message}`
          : 'AI解説の取得に失敗しました。もう一度お試しください。'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUnderstoodAndRebuild = async () => {
    if (rebuilding || loading || messages.length === 0) return;
    setRebuilding(true);
    setErrorMsg(null);
    try {
      const effectiveKind: SlideTargetKind = targetKind ?? 'section';
      const result = await rebuildSlideAndExtractKnowhow({
        roomId,
        subject,
        chapter,
        deckTitle,
        slideTitle,
        targetKind: effectiveKind,
        originalItem: originalItem ?? { title: slideTitle, content: slideFullContext },
        confusedExcerpt: selectedExcerpt,
        dialogue: messages,
      });
      await onApplyImprovedItem(
        targetKind ? result.improvedItem : null,
        result.knowhow
      );
      setSavedResult({
        rebuilt: Boolean(targetKind && result.improvedItem),
        knowhow: result.knowhow,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `スライド改善に失敗しました: ${err.message}`
          : 'スライド改善に失敗しました。'
      );
    } finally {
      setRebuilding(false);
    }
  };

  const hasAiReply = messages.some((m) => m.role === 'ai');

  return (
    <div className="bg-white border-2 border-indigo-200 rounded-2xl shadow-lg overflow-hidden flex flex-col max-h-[540px]">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-xs sm:text-sm font-bold truncate">
            AI先生にわからないところを聞く（納得するまで何度でもOK）
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onReselect}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold cursor-pointer"
            title="囲む範囲を選び直す"
          >
            <Crop className="w-3.5 h-3.5" />
            <span>囲み直す</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
            title="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Selected region preview */}
      <div className="px-4 py-2.5 bg-amber-50/90 border-b border-amber-200 flex items-start gap-3 shrink-0">
        {croppedImageBase64 && (
          <img
            src={croppedImageBase64}
            alt="囲んだ板書箇所"
            className="w-24 h-16 object-contain rounded-lg border border-amber-300 bg-white shrink-0"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-amber-800">
            📌 囲んで指定した部分
          </p>
          <div className="text-xs text-slate-800 line-clamp-3 mt-0.5 leading-relaxed">
            {selectedExcerpt ? (
              <MathText text={selectedExcerpt} />
            ) : (
              '（板書スライドの画像範囲を指定中）'
            )}
          </div>
        </div>
      </div>

      {/* Chat & Explanation Body */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70"
      >
        {messages.length === 0 && !savedResult && (
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-slate-700">
              ここがどうわからないですか？ 下から選ぶか、自由に書いてください：
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleAsk(qp)}
                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-medium text-slate-800 text-left transition-colors cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => {
          const parsedAi =
            m.role === 'ai'
              ? parseAiMessageWithDiagrams(m.text, selectedExcerpt)
              : null;
          return (
            <div
              key={idx}
              className={`flex ${
                m.role === 'student' ? 'justify-end' : 'justify-start'
              }`}
            >
              <div
                className={`max-w-[94%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed space-y-2 ${
                  m.role === 'student'
                    ? 'bg-indigo-600 text-white rounded-br-sm'
                    : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-xs'
                }`}
              >
                {m.role === 'ai' && (
                  <span className="block text-[10px] font-bold text-indigo-600">
                    ✨ AI先生の解説
                  </span>
                )}
                {parsedAi && parsedAi.diagrams.length > 0 && (
                  <div className="space-y-2">
                    {parsedAi.diagrams.map((d, di) => (
                      <MathDiagram key={di} spec={d} compact />
                    ))}
                  </div>
                )}
                <div className="whitespace-pre-wrap">
                  <MathText text={parsedAi ? parsedAi.cleanText : m.text} />
                </div>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2 w-fit">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>わかりやすい解説を作成しています...</span>
          </div>
        )}

        {rebuilding && (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              納得までの流れを活かしてスライドを作り直し、今後のノウハウとして保存しています...
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            ⚠️ {errorMsg}
          </div>
        )}

        {savedResult && (
          <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                {savedResult.rebuilt
                  ? 'スライドをわかりやすい内容に作り直しました！'
                  : '理解の過程を学習ノウハウとして保存しました！'}
              </span>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-emerald-800 flex items-center gap-1">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                <span>今後のスライド作成ノウハウとして蓄積されました</span>
              </p>
              <p className="text-slate-700 leading-relaxed">
                {savedResult.knowhow.guidelineRule}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              改善されたスライドを見る
            </button>
          </div>
        )}
      </div>

      {/* Footer: Follow-up input + "納得した！" CTA */}
      {!savedResult && (
        <div className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
          {hasAiReply && (
            <button
              type="button"
              disabled={loading || rebuilding}
              onClick={() => void handleUnderstoodAndRebuild()}
              className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                わかった！納得した（この過程でスライドを作り直す＆ノウハウ保存）
              </span>
            </button>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading || rebuilding}
              placeholder={
                hasAiReply
                  ? 'まだわからないところを続けて聞く...'
                  : 'ここがどうわからないか入力...'
              }
              className="flex-1 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={loading || rebuilding || !input.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>聞く</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
