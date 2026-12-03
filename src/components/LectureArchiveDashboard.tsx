import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  Lightbulb,
  Maximize2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  generateCommentHint,
  generateLectureNotes,
} from '../services/aiTutorService';
import {
  deleteLectureSession,
  persistLectureSession,
  persistNoteComment,
  persistStudentLog,
  subscribeSlideKnowhow,
  toggleNoteCommentResolved,
} from '../services/lectureStore';
import {
  getDeckById,
  getSlideMeta,
  resolveMathSubject,
} from '../services/materialsService';
import type {
  LectureSession,
  MessageData,
  NoteComment,
  SlideKnowhow,
  UserRole,
} from '../types';
import { RichLectureNoteView } from './RichLectureNoteView';

interface LectureArchiveDashboardProps {
  roomId: string;
  role: UserRole;
  userUid: string;
  userName: string;
  userEmail?: string;
  sessions: LectureSession[];
  messages?: MessageData[];
  comments: NoteComment[];
  initialSessionId?: string;
  onSessionDeleted?: (sessionId: string) => void;
  onSessionUpdated?: (session: LectureSession) => void;
  onPracticeTopic?: (topic: string, textbookPage?: number | null) => void;
}

export function LectureArchiveDashboard({
  roomId,
  role,
  userUid,
  userName,
  userEmail = '',
  sessions,
  messages = [],
  comments,
  initialSessionId,
  onSessionDeleted,
  onSessionUpdated,
  onPracticeTopic,
}: LectureArchiveDashboardProps) {
  const [openSessionId, setOpenSessionId] = useState<string | null>(
    () => initialSessionId || null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Reader mode states
  const [resummarizingId, setResummarizingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [commentKind, setCommentKind] = useState<'confused' | 'question'>(
    'confused'
  );
  const [submittingComment, setSubmittingComment] = useState(false);
  const [upgradedMap, setUpgradedMap] = useState<
    Record<string, LectureSession>
  >({});
  const [knowhowList, setKnowhowList] = useState<SlideKnowhow[]>([]);
  const [showKnowhow, setShowKnowhow] = useState(false);

  const autoUpgradedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return subscribeSlideKnowhow(roomId, setKnowhowList);
  }, [roomId]);

  const resolvedSessions = useMemo(
    () => sessions.map((s) => upgradedMap[s.id] ?? s),
    [sessions, upgradedMap]
  );

  const openSession = useMemo(
    () => resolvedSessions.find((s) => s.id === openSessionId) ?? null,
    [openSessionId, resolvedSessions]
  );

  // Compute accurate worksheet page range dynamically from precomputed manifest
  const resolveWorksheetRange = (s: LectureSession): string => {
    const deck = getDeckById(s.deckId);
    if (!deck) return s.worksheetPageRange || '';
    const pages: number[] = [];
    const start = Math.max(1, s.startPage || 1);
    const end = Math.max(start, s.endPage || start);
    for (let p = start; p <= end; p++) {
      const m = getSlideMeta(deck, p);
      if (m?.worksheetPage) pages.push(m.worksheetPage);
    }
    if (pages.length === 0) {
      for (const seg of s.segments ?? []) {
        const m = getSlideMeta(deck, seg.slidePage);
        if (m?.worksheetPage) pages.push(m.worksheetPage);
      }
    }
    if (pages.length === 0) return s.worksheetPageRange || '';
    const min = Math.min(...pages);
    const max = Math.max(...pages);
    return min === max ? `p.${min}` : `p.${min}〜p.${max}`;
  };

  // Extract tags for each session: Subject, Chapter/Field, Worksheet range, AI tags
  const getSessionTags = (s: LectureSession): string[] => {
    const deck = getDeckById(s.deckId);
    const subject = resolveMathSubject(deck?.subject, s.deckId);
    const wsRange = resolveWorksheetRange(s);
    const tags = new Set<string>();
    tags.add(subject);
    if (s.chapterName) tags.add(s.chapterName);
    if (wsRange) tags.add(`ワーク ${wsRange}`);
    for (const t of s.richNote?.tags ?? []) {
      const trimmed = String(t || '').trim();
      if (!trimmed || trimmed.length > 18) continue;
      // Exclude stale worksheet page tags so only dynamically resolved wsRange is shown
      if (/^ワーク/.test(trimmed)) continue;
      tags.add(trimmed);
    }
    return Array.from(tags);
  };

  // All unique tags across all sessions for the 3VMath-style filter bar
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      for (const t of getSessionTags(s)) set.add(t);
    }
    return Array.from(set);
  }, [sessions]);

  // Filtered & sorted sessions for Dashboard Grid
  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sessions.filter((s) => {
      const tags = getSessionTags(s);
      if (selectedTag !== 'ALL' && !tags.includes(selectedTag)) return false;
      if (!q) return true;
      const dateStr = new Date(s.startedAtMs).toLocaleDateString('ja-JP');
      const hay = [
        s.deckTitle,
        s.chapterName,
        s.summary,
        s.richNote?.learningGoal ?? '',
        s.worksheetPageRange,
        s.textbookPageRange,
        dateStr,
        ...tags,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) =>
      sortOrder === 'desc'
        ? b.startedAtMs - a.startedAtMs
        : a.startedAtMs - b.startedAtMs
    );
  }, [searchQuery, selectedTag, sessions, sortOrder]);

  const handleResummarize = async (session: LectureSession) => {
    const deck = getDeckById(session.deckId);
    if (!deck || resummarizingId) return;
    setResummarizingId(session.id);
    setStatusMsg(null);
    try {
      const sessionMsgs = messages.filter(
        (m) =>
          m.createdAtMs >= session.startedAtMs &&
          (!session.endedAtMs || m.createdAtMs <= session.endedAtMs + 60_000)
      );
      const generated = await generateLectureNotes(
        deck,
        session.segments,
        sessionMsgs,
        roomId
      );
      if (!generated.richNote.generatedByAi) {
        // Do NOT overwrite an existing note with generic fallback on AI failure
        setStatusMsg(
          `⚠️ AI接続エラー: ${generated.richNote.aiError || 'API設定を確認してください'}`
        );
        return;
      }
      const updated: LectureSession = {
        ...session,
        worksheetPageRange: resolveWorksheetRange(session) || session.worksheetPageRange,
        summary: generated.summary,
        keyPoints: generated.keyPoints,
        richNote: generated.richNote,
        segments: generated.segments,
        updatedAtMs: Date.now(),
      };
      await persistLectureSession(roomId, updated);
      setUpgradedMap((prev) => ({ ...prev, [updated.id]: updated }));
      onSessionUpdated?.(updated);
      setStatusMsg('✨ Gemini AI で講義資料を精査・清書しました！');
    } finally {
      setResummarizingId(null);
    }
  };

  // Auto-upgrade ONLY for teacher if a legacy session wasn't AI-refined yet.
  // Once saved to Firestore (with generatedByAi: true), all accounts share the saved slides without regenerating.
  useEffect(() => {
    if (
      role !== 'teacher' ||
      !openSession ||
      openSession.status !== 'ended' ||
      openSession.richNote?.generatedByAi === true ||
      autoUpgradedRef.current.has(openSession.id)
    ) {
      return;
    }
    autoUpgradedRef.current.add(openSession.id);
    void handleResummarize(openSession);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, openSession?.id, openSession?.richNote?.generatedByAi]);

  const handleDelete = async (session: LectureSession) => {
    const ok = window.confirm(
      `講義記録「${session.deckTitle}」を削除してもよろしいですか？`
    );
    if (!ok) return;
    setDeletingId(session.id);
    try {
      await deleteLectureSession(roomId, session.id);
      onSessionDeleted?.(session.id);
      setOpenSessionId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handlePostComment = async (session: LectureSession) => {
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const text = commentText.trim();
      const deck = getDeckById(session.deckId);
      let aiHint: string | undefined;
      if (role === 'student') {
        aiHint = await generateCommentHint({
          subject: resolveMathSubject(deck?.subject, session.deckId),
          deckTitle: session.deckTitle,
          chapter: session.chapter,
          topic: session.chapterName || session.deckTitle,
          textbookPage: null,
          worksheetPage: 1,
          questionText: text,
          transcript: session.summary,
        });
      }

      await persistNoteComment(roomId, {
        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roomId,
        sessionId: session.id,
        deckId: session.deckId,
        slidePage: session.endPage,
        textbookPage: null,
        worksheetPage: 1,
        authorUid: userUid,
        authorName: role === 'teacher' ? `${userName}（先生）` : userName,
        authorRole: role,
        kind: role === 'teacher' ? 'reply' : commentKind,
        text,
        resolved: role === 'teacher',
        aiHint,
        createdAtMs: Date.now(),
      });

      if (role === 'student') {
        await persistStudentLog(roomId, {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          roomId,
          studentUid: userUid,
          studentEmail: userEmail,
          studentName: userName,
          deckId: session.deckId,
          deckTitle: session.deckTitle,
          chapter: session.chapter,
          slidePage: session.endPage,
          textbookPage: null,
          worksheetPage: 1,
          topic: session.chapterName || session.deckTitle,
          eventType: commentKind === 'confused' ? 'confused' : 'question',
          detail: text,
          createdAtMs: Date.now(),
        });
      }

      setCommentText('');
    } finally {
      setSubmittingComment(false);
    }
  };

  // ===================== MODE 2: FULL-PAGE READER VIEW =====================
  if (openSession) {
    const sessionComments = comments.filter(
      (c) => c.sessionId === openSession.id
    );
    const tags = getSessionTags(openSession);

    return (
      <div className="w-full max-w-4xl mx-auto space-y-5 pb-10">
        {/* Top Reader Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-16 z-20 shadow-xs">
          <button
            type="button"
            onClick={() => setOpenSessionId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>講義記録一覧に戻る</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {openSession.richNote?.generatedByAi ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                AI精査済みノート
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                {resummarizingId === openSession.id
                  ? 'AIで精査・整理中...'
                  : '標準まとめ'}
              </span>
            )}

            {role === 'teacher' && (
              <>
                <button
                  type="button"
                  disabled={resummarizingId === openSession.id}
                  onClick={() => void handleResummarize(openSession)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      resummarizingId === openSession.id ? 'animate-spin' : ''
                    }`}
                  />
                  <span>AIで再整理</span>
                </button>
                <button
                  type="button"
                  disabled={deletingId === openSession.id}
                  onClick={() => void handleDelete(openSession)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>削除</span>
                </button>
              </>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5">
            {statusMsg}
          </div>
        )}

        {openSession.richNote?.aiError && !openSession.richNote.generatedByAi && (
          <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
            ⚠️ AI精査エラー: {openSession.richNote.aiError}
          </div>
        )}

        {/* Tags Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-200/80 text-slate-700 text-[11px] font-semibold"
            >
              <Tag className="w-3 h-3 text-slate-500" />
              {t}
            </span>
          ))}
        </div>

        {/* Full-Width Clean 3VMath-Style Document */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-xs">
          {resummarizingId === openSession.id ? (
            <div className="py-16 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-900">
                音声文字起こし・スライド内容・生徒の反応を Gemini AI が精査しています...
              </p>
              <p className="text-xs text-slate-500">
                数秒でわかりやすい自習用講義資料にまとまります。
              </p>
            </div>
          ) : openSession.richNote ? (
            <RichLectureNoteView
              session={openSession}
              onPracticeTopic={onPracticeTopic}
              onSessionUpdated={(updated) => {
                setUpgradedMap((prev) => ({ ...prev, [updated.id]: updated }));
                onSessionUpdated?.(updated);
              }}
            />
          ) : (
            <p className="text-sm text-slate-700">{openSession.summary}</p>
          )}
        </div>

        {/* Comments / Q&A Box at bottom of Full-Page Reader */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              <span>この講義記録への質問・コメント</span>
            </h3>
            <span className="text-xs font-mono-tabular text-slate-500">
              {sessionComments.length}件
            </span>
          </div>

          {sessionComments.length > 0 && (
            <div className="space-y-2">
              {sessionComments.map((c) => (
                <div
                  key={c.id}
                  className={`p-3 rounded-xl text-xs border flex items-start justify-between gap-2 ${
                    c.authorRole === 'teacher'
                      ? 'bg-blue-50/70 border-blue-200'
                      : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {c.authorName}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {c.kind === 'confused'
                          ? 'ここがわからない'
                          : c.kind === 'reply'
                            ? '先生からの補足'
                            : '質問'}
                      </span>
                    </div>
                    <p className="text-slate-800">{c.text}</p>
                    {c.aiHint && (
                      <p className="text-[11px] text-indigo-800 bg-white/90 rounded p-2 leading-relaxed">
                        {c.aiHint}
                      </p>
                    )}
                  </div>
                  {role === 'teacher' && c.authorRole === 'student' && (
                    <button
                      type="button"
                      onClick={() =>
                        void toggleNoteCommentResolved(roomId, c.id, !c.resolved)
                      }
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        c.resolved
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{c.resolved ? '解決済' : '解決にする'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handlePostComment(openSession);
            }}
            className="space-y-2 pt-1"
          >
            {role === 'student' && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCommentKind('confused')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    commentKind === 'confused'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  ここがわからない
                </button>
                <button
                  type="button"
                  onClick={() => setCommentKind('question')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    commentKind === 'question'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  質問する
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={
                  role === 'teacher'
                    ? '生徒への補足説明やコメントを追加...'
                    : 'わからなかった箇所や質問を入力（AIヒントも即表示）...'
                }
                className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={submittingComment}
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>送信</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  // ===================== MODE 1: 3VMATH-STYLE DASHBOARD GRID =====================
  return (
    <div className="w-full max-w-6xl mx-auto space-y-5">
      {/* Search & Tag Filter Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              <span>講義記録アーカイブ（ダッシュボード）</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              日付・分野・ワークシート内容のタグで絞り込んで、見やすい全体表示で復習できます。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="単元・日付・ワークで検索..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortOrder === 'desc' ? '新しい順' : '古い順'}</span>
            </button>
          </div>
        </div>

        {/* Tag Filter Pills */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedTag === 'ALL'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              すべて ({sessions.length})
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setSelectedTag(selectedTag === tag ? 'ALL' : tag)
                }
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedTag === tag
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Accumulated Slide Improvement Know-how Banner */}
        {knowhowList.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowKnowhow((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
              <span>
                蓄積されたスライド改善ノウハウ（{knowhowList.length}件・今後の講義資料に自動反映）
              </span>
            </button>
            {showKnowhow && (
              <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {knowhowList.slice(0, 8).map((kh) => (
                  <div
                    key={kh.id}
                    className="bg-amber-50/60 border border-amber-200 rounded-xl p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-amber-800 font-semibold">
                      <span className="truncate">
                        {kh.subject} / {kh.slideTitle}
                      </span>
                      <span className="shrink-0">
                        {new Date(kh.createdAtMs).toLocaleDateString('ja-JP')}
                      </span>
                    </div>
                    <p className="font-bold text-slate-900 leading-relaxed">
                      💡 {kh.guidelineRule}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      つまずき: {kh.studentQuestionSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cards Grid */}
      {filteredSessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-indigo-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            {sessions.length === 0
              ? 'まだ講義記録がありません'
              : '条件に一致する講義記録がありません'}
          </p>
          <p className="text-xs text-slate-500">
            {sessions.length === 0
              ? '授業を開始して終了すると、ここに自動で講義資料カードが追加されます。'
              : '検索ワードやタグを解除してみてください。'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSessions.map((s) => {
            const dateStr = new Date(s.startedAtMs).toLocaleDateString(
              'ja-JP',
              { year: 'numeric', month: 'long', day: 'numeric' }
            );
            const tags = getSessionTags(s);
            const totalConfused = Object.values(s.confusedPages ?? {}).reduce(
              (a, b) => a + b,
              0
            );
            const cmtCount = comments.filter((c) => c.sessionId === s.id).length;

            return (
              <div
                key={s.id}
                onClick={() => setOpenSessionId(s.id)}
                className="group bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs hover:shadow-md transition-all cursor-pointer"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                      <Calendar className="w-3.5 h-3.5 text-blue-600" />
                      {dateStr}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        s.richNote?.generatedByAi
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {s.richNote?.generatedByAi ? '✨ AI精査済' : '記録済'}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors leading-snug">
                    {s.deckTitle}
                  </h3>

                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                    {s.richNote?.learningGoal || s.summary}
                  </p>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {tags.slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2 text-slate-500">
                    {resolveWorksheetRange(s) && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                        <FileText className="w-3 h-3" />
                        {resolveWorksheetRange(s)}
                      </span>
                    )}
                    {totalConfused > 0 && (
                      <span className="text-rose-600 font-semibold">
                        ？{totalConfused}
                      </span>
                    )}
                    {cmtCount > 0 && <span>💬{cmtCount}</span>}
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-blue-600 group-hover:translate-x-0.5 transition-transform">
                    <Maximize2 className="w-3 h-3" />
                    <span>全体で読む</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
