import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  LectureSession,
  NoteComment,
  SlideKnowhow,
  StudentLearningLog,
} from '../types';

const SESSIONS_LS_PREFIX = 'classpulse_sessions_v1_';
const COMMENTS_LS_PREFIX = 'classpulse_comments_v1_';
const LOGS_LS_PREFIX = 'classpulse_student_logs_v1_';
const KNOWHOW_LS_PREFIX = 'classpulse_slide_knowhow_v1_';
const KNOWHOW_GLOBAL_KEY = 'classpulse_slide_knowhow_global_v1';

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Recursively remove `undefined` properties before writing to Firestore.
 * Firestore rejects any document containing `undefined` field values.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function loadLocalSessions(roomId: string): LectureSession[] {
  return safeJsonParse<LectureSession[]>(
    localStorage.getItem(`${SESSIONS_LS_PREFIX}${roomId}`),
    []
  ).sort((a, b) => b.startedAtMs - a.startedAtMs);
}

export function saveLocalSession(roomId: string, session: LectureSession): void {
  const existing = loadLocalSessions(roomId).filter((s) => s.id !== session.id);
  const next = [session, ...existing].sort((a, b) => b.startedAtMs - a.startedAtMs);
  try {
    localStorage.setItem(`${SESSIONS_LS_PREFIX}${roomId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalComments(roomId: string): NoteComment[] {
  return safeJsonParse<NoteComment[]>(
    localStorage.getItem(`${COMMENTS_LS_PREFIX}${roomId}`),
    []
  ).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function saveLocalComment(roomId: string, comment: NoteComment): void {
  const existing = loadLocalComments(roomId).filter((c) => c.id !== comment.id);
  const next = [comment, ...existing].sort((a, b) => b.createdAtMs - a.createdAtMs);
  try {
    localStorage.setItem(`${COMMENTS_LS_PREFIX}${roomId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalStudentLogs(roomId: string): StudentLearningLog[] {
  return safeJsonParse<StudentLearningLog[]>(
    localStorage.getItem(`${LOGS_LS_PREFIX}${roomId}`),
    []
  ).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function saveLocalStudentLog(
  roomId: string,
  log: StudentLearningLog
): void {
  const existing = loadLocalStudentLogs(roomId).filter((l) => l.id !== log.id);
  const next = [log, ...existing]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 300);
  try {
    localStorage.setItem(`${LOGS_LS_PREFIX}${roomId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Save or update a LectureSession to Firestore (with localStorage mirror & graceful fallback).
 * Returns true if synced to Firestore, false if local-only fallback was used.
 */
export async function persistLectureSession(
  roomId: string,
  session: LectureSession
): Promise<boolean> {
  const cleanSession = stripUndefined(session);
  saveLocalSession(roomId, cleanSession);
  try {
    await setDoc(doc(db, 'rooms', roomId, 'sessions', cleanSession.id), {
      ...cleanSession,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('[persistLectureSession] Firestore save failed:', err);
    return false;
  }
}

export async function deleteLectureSession(
  roomId: string,
  sessionId: string
): Promise<boolean> {
  const remaining = loadLocalSessions(roomId).filter((s) => s.id !== sessionId);
  try {
    localStorage.setItem(
      `${SESSIONS_LS_PREFIX}${roomId}`,
      JSON.stringify(remaining)
    );
  } catch {
    // ignore
  }
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'sessions', sessionId));
    return true;
  } catch {
    return false;
  }
}

/**
 * Subscribe to LectureSessions for a room (Firestore + localStorage merge).
 */
export function subscribeLectureSessions(
  roomId: string,
  onUpdate: (sessions: LectureSession[], cloudSynced: boolean) => void
): () => void {
  // Emit local immediately for instant UX
  onUpdate(loadLocalSessions(roomId), true);

  const q = query(
    collection(db, 'rooms', roomId, 'sessions'),
    orderBy('startedAtMs', 'desc')
  );

  return onSnapshot(
    q,
    (snap) => {
      const cloudSessions: LectureSession[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          teacherUid: String(data.teacherUid ?? ''),
          deckId: String(data.deckId ?? ''),
          deckTitle: String(data.deckTitle ?? ''),
          unitKey: String(data.unitKey ?? ''),
          chapter: Number(data.chapter ?? 1),
          chapterName: String(data.chapterName ?? ''),
          sectionLabel: String(data.sectionLabel ?? ''),
          startPage: Number(data.startPage ?? 1),
          endPage: Number(data.endPage ?? 1),
          textbookPageRange: String(data.textbookPageRange ?? ''),
          worksheetPageRange: String(data.worksheetPageRange ?? ''),
          startedAtMs: Number(data.startedAtMs ?? Date.now()),
          endedAtMs: Number(data.endedAtMs ?? 0),
          status: data.status === 'live' ? 'live' : 'ended',
          summary: String(data.summary ?? ''),
          keyPoints: Array.isArray(data.keyPoints)
            ? data.keyPoints.map(String)
            : [],
          richNote:
            data.richNote && typeof data.richNote === 'object'
              ? (data.richNote as LectureSession['richNote'])
              : undefined,
          segments: Array.isArray(data.segments) ? data.segments : [],
          confusedPages:
            data.confusedPages && typeof data.confusedPages === 'object'
              ? (data.confusedPages as Record<string, number>)
              : {},
          unresolvedQuestionCount: Number(data.unresolvedQuestionCount ?? 0),
          updatedAtMs: Number(data.updatedAtMs ?? Date.now()),
        };
      });
      // Merge cloud and local: keep whichever has newer updatedAtMs (and never downgrade an AI-refined note)
      const localById = new Map(loadLocalSessions(roomId).map((s) => [s.id, s]));
      const mergedMap = new Map<string, LectureSession>();
      for (const cs of cloudSessions) {
        const ls = localById.get(cs.id);
        if (
          ls &&
          ((ls.richNote?.generatedByAi && !cs.richNote?.generatedByAi) ||
            ls.updatedAtMs > cs.updatedAtMs)
        ) {
          mergedMap.set(cs.id, ls);
        } else {
          mergedMap.set(cs.id, cs);
          saveLocalSession(roomId, cs);
        }
      }
      for (const ls of localById.values()) {
        if (!mergedMap.has(ls.id)) mergedMap.set(ls.id, ls);
      }
      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => b.startedAtMs - a.startedAtMs
      );
      onUpdate(merged, true);
    },
    () => {
      onUpdate(loadLocalSessions(roomId), false);
    }
  );
}

/**
 * Persist a NoteComment on a lecture note segment.
 */
export async function persistNoteComment(
  roomId: string,
  comment: NoteComment
): Promise<boolean> {
  const clean = stripUndefined(comment);
  saveLocalComment(roomId, clean);
  try {
    await setDoc(doc(db, 'rooms', roomId, 'noteComments', clean.id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function toggleNoteCommentResolved(
  roomId: string,
  commentId: string,
  resolved: boolean
): Promise<boolean> {
  const local = loadLocalComments(roomId);
  const target = local.find((c) => c.id === commentId);
  if (target) {
    saveLocalComment(roomId, { ...target, resolved });
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'noteComments', commentId), {
      resolved,
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribeNoteComments(
  roomId: string,
  onUpdate: (comments: NoteComment[]) => void
): () => void {
  onUpdate(loadLocalComments(roomId));
  const q = query(
    collection(db, 'rooms', roomId, 'noteComments'),
    orderBy('createdAtMs', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const cloud: NoteComment[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          sessionId: String(data.sessionId ?? ''),
          deckId: String(data.deckId ?? ''),
          slidePage: Number(data.slidePage ?? 1),
          textbookPage:
            data.textbookPage != null ? Number(data.textbookPage) : null,
          worksheetPage: Number(data.worksheetPage ?? 1),
          authorUid: String(data.authorUid ?? ''),
          authorName: String(data.authorName ?? '生徒'),
          authorRole: data.authorRole === 'teacher' ? 'teacher' : 'student',
          kind:
            data.kind === 'reply'
              ? 'reply'
              : data.kind === 'confused'
                ? 'confused'
                : 'question',
          text: String(data.text ?? ''),
          resolved: Boolean(data.resolved),
          aiHint: data.aiHint ? String(data.aiHint) : undefined,
          createdAtMs: Number(data.createdAtMs ?? Date.now()),
        };
      });
      const cloudIds = new Set(cloud.map((c) => c.id));
      const localOnly = loadLocalComments(roomId).filter(
        (c) => !cloudIds.has(c.id)
      );
      onUpdate(
        [...cloud, ...localOnly].sort((a, b) => b.createdAtMs - a.createdAtMs)
      );
    },
    () => {
      onUpdate(loadLocalComments(roomId));
    }
  );
}

/**
 * Record a student personal learning log (confused / understood / question / practice).
 */
export async function persistStudentLog(
  roomId: string,
  log: StudentLearningLog
): Promise<boolean> {
  saveLocalStudentLog(roomId, log);
  try {
    await setDoc(doc(db, 'rooms', roomId, 'studentLogs', log.id), {
      ...log,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribeStudentLogs(
  roomId: string,
  studentUid: string | null,
  onUpdate: (logs: StudentLearningLog[]) => void
): () => void {
  const filterLocal = () => {
    const all = loadLocalStudentLogs(roomId);
    return studentUid ? all.filter((l) => l.studentUid === studentUid) : all;
  };
  onUpdate(filterLocal());

  const baseCol = collection(db, 'rooms', roomId, 'studentLogs');
  const q = studentUid
    ? query(baseCol, where('studentUid', '==', studentUid))
    : query(baseCol);

  return onSnapshot(
    q,
    (snap) => {
      const cloud: StudentLearningLog[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          studentUid: String(data.studentUid ?? ''),
          studentEmail: String(data.studentEmail ?? ''),
          studentName: String(data.studentName ?? ''),
          deckId: String(data.deckId ?? ''),
          deckTitle: String(data.deckTitle ?? ''),
          chapter: Number(data.chapter ?? 1),
          slidePage: Number(data.slidePage ?? 1),
          textbookPage:
            data.textbookPage != null ? Number(data.textbookPage) : null,
          worksheetPage: Number(data.worksheetPage ?? 1),
          topic: String(data.topic ?? ''),
          eventType:
            (data.eventType as StudentLearningLog['eventType']) ?? 'confused',
          detail: String(data.detail ?? ''),
          createdAtMs: Number(data.createdAtMs ?? Date.now()),
        };
      });
      const cloudIds = new Set(cloud.map((l) => l.id));
      const localOnly = filterLocal().filter((l) => !cloudIds.has(l.id));
      onUpdate(
        [...cloud, ...localOnly].sort((a, b) => b.createdAtMs - a.createdAtMs)
      );
    },
    () => {
      onUpdate(filterLocal());
    }
  );
}

/**
 * Update room's live slide / lecture state gracefully (falls back silently if old rules reject new fields).
 */
export async function syncRoomSlideState(
  roomId: string,
  patch: Record<string, unknown>
): Promise<boolean> {
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

// --- Accumulated Slide Improvement Know-how ---

export function loadLocalSlideKnowhow(roomId?: string): SlideKnowhow[] {
  const globalList = safeJsonParse<SlideKnowhow[]>(
    localStorage.getItem(KNOWHOW_GLOBAL_KEY),
    []
  );
  if (!roomId) {
    return globalList.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }
  const roomList = safeJsonParse<SlideKnowhow[]>(
    localStorage.getItem(`${KNOWHOW_LS_PREFIX}${roomId}`),
    []
  );
  const byId = new Map<string, SlideKnowhow>();
  for (const item of [...globalList, ...roomList]) {
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function saveLocalSlideKnowhow(
  roomId: string,
  item: SlideKnowhow
): void {
  const saveToKey = (key: string) => {
    const existing = safeJsonParse<SlideKnowhow[]>(
      localStorage.getItem(key),
      []
    ).filter((k) => k.id !== item.id);
    const next = [item, ...existing]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 60);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };
  saveToKey(`${KNOWHOW_LS_PREFIX}${roomId}`);
  saveToKey(KNOWHOW_GLOBAL_KEY);
}

export async function persistSlideKnowhow(
  roomId: string,
  item: SlideKnowhow
): Promise<boolean> {
  const clean = stripUndefined(item);
  saveLocalSlideKnowhow(roomId, clean);
  try {
    await setDoc(doc(db, 'rooms', roomId, 'slideKnowhow', clean.id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function fetchSlideKnowhowForPrompt(
  roomId?: string
): Promise<SlideKnowhow[]> {
  const local = loadLocalSlideKnowhow(roomId);
  if (!roomId) return local.slice(0, 15);
  try {
    const q = query(
      collection(db, 'rooms', roomId, 'slideKnowhow'),
      orderBy('createdAtMs', 'desc')
    );
    const snap = await getDocs(q);
    const cloud: SlideKnowhow[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        roomId: String(data.roomId ?? roomId),
        subject: String(data.subject ?? '数学Ⅰ'),
        chapter: Number(data.chapter ?? 1),
        deckTitle: String(data.deckTitle ?? ''),
        slideTitle: String(data.slideTitle ?? ''),
        confusedExcerpt: String(data.confusedExcerpt ?? ''),
        studentQuestionSummary: String(data.studentQuestionSummary ?? ''),
        effectiveExplanationSummary: String(
          data.effectiveExplanationSummary ?? ''
        ),
        guidelineRule: String(data.guidelineRule ?? ''),
        createdAtMs: Number(data.createdAtMs ?? Date.now()),
      };
    });
    const byId = new Map<string, SlideKnowhow>();
    for (const item of [...local, ...cloud]) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values())
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 15);
  } catch {
    return local.slice(0, 15);
  }
}

export function subscribeSlideKnowhow(
  roomId: string,
  onUpdate: (items: SlideKnowhow[]) => void
): () => void {
  onUpdate(loadLocalSlideKnowhow(roomId));
  const q = query(
    collection(db, 'rooms', roomId, 'slideKnowhow'),
    orderBy('createdAtMs', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const cloud: SlideKnowhow[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          roomId: String(data.roomId ?? roomId),
          subject: String(data.subject ?? '数学Ⅰ'),
          chapter: Number(data.chapter ?? 1),
          deckTitle: String(data.deckTitle ?? ''),
          slideTitle: String(data.slideTitle ?? ''),
          confusedExcerpt: String(data.confusedExcerpt ?? ''),
          studentQuestionSummary: String(data.studentQuestionSummary ?? ''),
          effectiveExplanationSummary: String(
            data.effectiveExplanationSummary ?? ''
          ),
          guidelineRule: String(data.guidelineRule ?? ''),
          createdAtMs: Number(data.createdAtMs ?? Date.now()),
        };
      });
      const byId = new Map<string, SlideKnowhow>();
      for (const item of [...loadLocalSlideKnowhow(roomId), ...cloud]) {
        byId.set(item.id, item);
      }
      onUpdate(
        Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs)
      );
    },
    () => {
      onUpdate(loadLocalSlideKnowhow(roomId));
    }
  );
}
