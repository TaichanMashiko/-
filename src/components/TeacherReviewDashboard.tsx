import { useMemo } from 'react';
import { Users } from 'lucide-react';
import type {
  LectureSession,
  MessageData,
  NoteComment,
  StudentLearningLog,
} from '../types';
import { LectureArchiveDashboard } from './LectureArchiveDashboard';

interface TeacherReviewDashboardProps {
  roomId: string;
  teacherUid: string;
  teacherName: string;
  sessions: LectureSession[];
  messages: MessageData[];
  comments: NoteComment[];
  studentLogs: StudentLearningLog[];
  initialSessionId?: string;
  onSessionDeleted?: (sessionId: string) => void;
  onSessionUpdated?: (session: LectureSession) => void;
}

export function TeacherReviewDashboard({
  roomId,
  teacherUid,
  teacherName,
  sessions,
  messages,
  comments,
  studentLogs,
  initialSessionId,
  onSessionDeleted,
  onSessionUpdated,
}: TeacherReviewDashboardProps) {
  // Group student learning logs by student account for quick teacher follow-up
  const studentSummary = useMemo(() => {
    const map = new Map<
      string,
      { name: string; confusedCount: number; topics: string[] }
    >();
    for (const log of studentLogs) {
      if (log.eventType !== 'confused' && log.eventType !== 'question') continue;
      const key = log.studentUid || log.studentEmail || 'unknown';
      const existing = map.get(key) ?? {
        name: log.studentName || log.studentEmail || '生徒',
        confusedCount: 0,
        topics: [],
      };
      existing.confusedCount += 1;
      const label = `${log.topic} (p.${log.slidePage})`;
      if (!existing.topics.includes(label) && existing.topics.length < 3) {
        existing.topics.push(label);
      }
      map.set(key, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.confusedCount - a.confusedCount
    );
  }, [studentLogs]);

  return (
    <div className="space-y-5">
      {/* Main 3VMath-style Dashboard Grid + Full-Page Reader */}
      <LectureArchiveDashboard
        roomId={roomId}
        role="teacher"
        userUid={teacherUid}
        userName={teacherName}
        sessions={sessions}
        messages={messages}
        comments={comments}
        initialSessionId={initialSessionId}
        onSessionDeleted={onSessionDeleted}
        onSessionUpdated={onSessionUpdated}
      />

      {/* Collapsible Student Follow-up Summary */}
      {studentSummary.length > 0 && (
        <details className="max-w-6xl mx-auto bg-white border border-slate-200 rounded-2xl p-4">
          <summary className="cursor-pointer text-xs font-bold text-slate-800 flex items-center gap-2 select-none">
            <Users className="w-4 h-4 text-blue-600" />
            <span>生徒別つまずきフォロー一覧（{studentSummary.length}名）</span>
          </summary>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {studentSummary.map((st) => (
              <div
                key={st.name}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">
                    {st.name}
                  </span>
                  <span className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
                    ？{st.confusedCount}回
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {st.topics.join(' / ')}
                </p>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
