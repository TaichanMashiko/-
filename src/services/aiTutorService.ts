import { findPrerequisitesForTopic } from '../data/mathPrerequisites';
import type {
  AdaptiveProblem,
  DeckInfo,
  LectureSegment,
  MessageData,
  MathDiagramSpec,
  RichLectureNote,
  SlideKnowhow,
  SlideQaMessage,
  StudentLearningLog,
} from '../types';
import { fetchSlideKnowhowForPrompt } from './lectureStore';
import {
  getRecommendedTestsForTopic,
  resolveMathSubject,
  type MathSubject,
} from './materialsService';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * Safely parse JSON returned by Gemini, even when LaTeX commands like \sin, \theta, \frac, \pi
 * are single-escaped inside JSON strings (which would otherwise throw "Bad escaped character in JSON"
 * or corrupt \theta / \frac into control chars).
 */
function sanitizeJsonWithLatex(input: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }

    // Inside JSON string literal
    if (ch === '"') {
      inString = false;
      out += ch;
      continue;
    }
    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      continue;
    }
    if (ch === '\\') {
      const next = input[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }
      // Already escaped backslash, quote, slash, or valid \uXXXX
      if (next === '\\' || next === '"' || next === '/') {
        out += '\\' + next;
        i++;
        continue;
      }
      if (
        next === 'u' &&
        /^[0-9a-fA-F]{4}$/.test(input.slice(i + 2, i + 6))
      ) {
        out += input.slice(i, i + 6);
        i += 5;
        continue;
      }
      // Ambiguous JSON escapes (\t, \f, \b, \r, \n) that are actually LaTeX commands
      // e.g., \theta, \tan, \times, \text, \frac, \beta, \right, \neq
      const afterNext = input[i + 2] ?? '';
      if (
        (next === 't' || next === 'f' || next === 'b' || next === 'r') &&
        /[a-zA-Z]/.test(afterNext)
      ) {
        out += '\\\\' + next;
        i++;
        continue;
      }
      if (
        next === 'n' &&
        /^(eq|e\b|abla|u\b|ot|i\b|mid|less|gtr|leq|geq|subseteq|subset|parallel|sim|cong)/.test(
          input.slice(i + 2, i + 12)
        )
      ) {
        out += '\\\\n';
        i++;
        continue;
      }
      // Legitimate JSON escape (\n, \t, \r, \b, \f)
      if (
        next === 'n' ||
        next === 't' ||
        next === 'r' ||
        next === 'b' ||
        next === 'f'
      ) {
        out += '\\' + next;
        i++;
        continue;
      }
      // Any other \X (e.g. \sin, \cos, \pi, \sqrt, \le, \ge, \cdot, \alpha, \{, \}) -> double-escape!
      out += '\\\\' + next;
      i++;
      continue;
    }

    out += ch;
  }
  return out;
}

function safeParseAiJson<T>(raw: string, isArray = false): T | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(isArray ? /\[[\s\S]*\]/ : /\{[\s\S]*\}/);
  if (!match) return null;
  const candidate = match[0];

  // Always sanitize LaTeX backslashes FIRST so \theta / \frac don't silently become TAB/FF
  const sanitized = sanitizeJsonWithLatex(candidate);
  try {
    return JSON.parse(sanitized) as T;
  } catch {
    // Fallback: try raw candidate in case sanitizer over-escaped something
    return JSON.parse(candidate) as T;
  }
}

async function callServerGemini(
  prompt: string,
  jsonMode = false,
  imageBase64?: string
): Promise<string> {
  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      jsonMode,
      model: GEMINI_MODEL,
      ...(imageBase64 ? { imageBase64, imageMimeType: 'image/jpeg' } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    text?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return (data.text ?? '').trim();
}

/**
 * Generate structured Japanese lecture notes (summary, keyPoints, per-segment aiNote)
 * from recorded lecture segments. Uses Gemini when API key is configured, otherwise
 * produces a rich structured summary from slide metadata + transcripts.
 */
export async function generateLectureNotes(
  deck: DeckInfo,
  segments: LectureSegment[],
  sessionMessages: MessageData[] = [],
  roomId?: string
): Promise<{
  summary: string;
  keyPoints: string[];
  richNote: RichLectureNote;
  segments: LectureSegment[];
}> {
  if (segments.length === 0) {
    return {
      summary: `${deck.title} の授業記録です。`,
      keyPoints: ['記録されたスライド区間がありません。'],
      richNote: {
        learningGoal: `${deck.title} の基本事項を理解する。`,
        comprehensionOverview: '記録されたスライド区間がありません。',
        sections: [],
        classQA: [],
        examples: [],
        formulaGuide: [],
        selfChecks: [],
        summaryPoints: ['記録されたスライド区間がありません。'],
        nextStudyAction: 'ワークシートの基本問題を確認しましょう。',
      },
      segments,
    };
  }

  const subject = resolveMathSubject(deck.subject, deck.id);
  const recTests = getRecommendedTestsForTopic(
    deck.chapter,
    segments.map((s) => s.topic).join(' '),
    subject
  );
  const prereqChain = findPrerequisitesForTopic(
    deck.chapter,
    segments.map((s) => s.topic).join(' '),
    subject
  );

  // Deduplicate/group segments by logical slide so AI gets rich slide snippets + transcripts
  const slideContextList = segments.map((seg) => {
    const slideInfo = deck.slides[Math.max(0, seg.slidePage - 1)];
    const resolvedWsPage = slideInfo?.worksheetPage || seg.worksheetPage || 1;
    const resolvedTbPage = slideInfo?.textbookPage ?? seg.textbookPage;
    const pageMsgs = sessionMessages
      .filter((m) => m.slidePage === seg.slidePage)
      .map((m) => m.text);
    return {
      slidePage: seg.slidePage,
      sourceSlide: slideInfo?.sourceSlide ?? seg.slidePage,
      textbookPage: resolvedTbPage,
      worksheetPage: resolvedWsPage,
      topic: slideInfo?.topic || seg.topic,
      problemTag: slideInfo?.problemTag || seg.problemTag,
      slideContentSnippet: slideInfo?.snippet ?? '',
      teacherTranscript: seg.transcript.slice(0, 1400),
      studentConfusionCount: seg.confusionCount,
      studentQuestions: pageMsgs,
    };
  });

  const allLiveQuestions = sessionMessages
    .slice(0, 20)
    .map((m) => ({
      slidePage: m.slidePage ?? null,
      text: m.text,
      kind: m.kind,
    }));

  const knowhowItems = await fetchSlideKnowhowForPrompt(roomId);
  const knowhowBlock =
    knowhowItems.length > 0
      ? `\n【過去の生徒のつまずきから蓄積されたスライド作成ノウハウ（今後のスライド方針として必ず反映すること）】\n${knowhowItems
          .map(
            (k, i) =>
              `${i + 1}. [${k.subject} ${k.slideTitle}] ${k.guidelineRule}（つまずき例: ${k.studentQuestionSummary}）`
          )
          .join('\n')}\n`
      : '';

  let aiErrorMsg = '';

  try {
    const prompt = `あなたは高校${subject}の最高峰のカリスマ教員兼・教材編集者です。
生徒が「授業を忘れてしまっても、この資料だけを読めば授業を思い出し、自力でワークシートやテストの問題を解ける」レベルの、圧倒的にわかりやすい自習用講義資料を JSON で作成してください。
${knowhowBlock}
【絶対厳守ルール】
1. **授業への忠実性（最重要）**: 必ず「スライド進行（slideContentSnippet・topic・problemTag）」と「先生の解説（teacherTranscript）」で実際に扱った内容・問題・公式だけを中心に講義資料を作成してください。授業で扱っていない別トピックを勝手に創作しないでください。
2. 音声認識の生の文字起こしには「じゃあ行きます」「チーター（θの誤変換）」「コサインAが3/2（計算途中の言い間違い等）」のような話し言葉や誤変換が含まれます。**生の文字起こしを絶対にそのまま転記せず**、数学的に正しく精査・清書した教科書・参考書レベルの美しい日本語に書き直してください。
3. スライド本文・教科書ページ・ワークシートページ・生徒のつまずき回数・生徒の質問を統合し、つまずきや質問が多かった箇所は \`highConfusion: true\` にして、途中式を1行も省略しない超ていねいな \`steps\` と前提知識 \`tip\` を書いてください。
4. 必ず数式は LaTeX 記法（インラインは $...$、独立数式は $$...$$）で囲んでください（例: $\\sin^2\\theta + \\cos^2\\theta = 1$）。JSON内のバックスラッシュは二重エスケープ（\\\\frac, \\\\sin, \\\\theta 等）してください。
5. \`tags\` には分野名やキーワードのみを入れ、「ワーク p.〜」のようなページ番号タグは含めないでください（ワークページ番号はシステム側で自動付与します）。

【授業メタ情報】
- 科目・単元: ${subject} ${deck.title}
- 関連する前提知識: ${prereqChain.prerequisites.map((p) => `${p.title}（${p.grade}）: ${p.formula}`).join(' / ')}
- 関連する確認テスト: ${recTests.slice(0, 4).map((t) => t.title).join(' / ')}

【スライド進行＋先生の解説＋生徒のつまずきデータ】
${JSON.stringify(slideContextList, null, 2)}

【授業中に生徒から届いた質問・コメント一覧】
${JSON.stringify(allLiveQuestions, null, 2)}

以下のJSON形式のみで返答してください:
{
  "summary": "授業全体の総括（2〜3文）",
  "keyPoints": ["重要ポイント1", "重要ポイント2", "重要ポイント3"],
  "richNote": {
    "tags": ["分野タグ1（例: 三角関数）", "内容タグ2（例: 相互関係）", "ワーク内容タグ3"],
    "learningGoal": "今回の授業で自力でできるようになること（具体的に1〜2文）",
    "comprehensionOverview": "今回の授業の理解度・つまずき傾向の分析と、復習で特に力を入れるべき箇所のアドバイス（2文）",
    "sections": [
      {
        "id": "sec-1",
        "title": "わかりやすいセクション見出し",
        "importance": 3,
        "kind": "definition または theorem または concept",
        "highConfusion": true,
        "textbookPage": 131,
        "worksheetPage": 1,
        "content": "話し言葉を完全に除去し、精査したわかりやすい解説本文（$...$ 数式使用）",
        "steps": ["Step 1: まず〇〇を確認する", "Step 2: 次に△△を変形する", "Step 3: 最後に答えを求める"],
        "formula": "$$\\\\sin^2\\\\theta + \\\\cos^2\\\\theta = 1$$",
        "caution": "生徒がつまずきやすい具体的な罠・符号ミスなど",
        "tip": "覚え方のコツや、土台となる中学・前単元の前提知識リマインダー",
        "diagram": { "type": "unit_circle | right_triangle | parabola | trig_graph | number_line", "lineType": "cos | sin", "value": 0.866, "valueLabel": "√3/2", "anglesDeg": [30, 330], "angleLabels": ["π/6", "11π/6"], "showTriangle": true, "caption": "図の簡潔な説明（図が役立つ場合のみ付与）" }
      }
    ],
    "classQA": [
      {
        "studentQuestion": "授業中に出た生徒の疑問（またはつまずきから想定される代表的な疑問）",
        "answer": "先生の解説を踏まえた、モヤモヤが一発で晴れる丁寧な回答（$...$ 数式使用）"
      }
    ],
    "examples": [
      {
        "title": "例題1: 〇〇の解法",
        "textbookPage": 131,
        "worksheetPage": 1,
        "problem": "具体的な問題文（$...$ 数式使用）",
        "approach": "最初の一手・どこに着目すればよいか（1〜2文）",
        "solutionSteps": [
          "Step 1: （途中式と理由）",
          "Step 2: （途中式と理由）",
          "Step 3: （仕上げ）"
        ],
        "finalAnswer": "最終的な答え（$...$ 数式使用）",
        "commonMistake": "ここでやりがちなミスとその防ぎ方",
        "diagram": { "type": "unit_circle | right_triangle | parabola | trig_graph | number_line", "lineType": "cos | sin", "value": 0.866, "valueLabel": "√3/2", "anglesDeg": [30, 330], "angleLabels": ["π/6", "11π/6"], "showTriangle": true, "caption": "この例題を図で理解するポイント" }
      }
    ],
    "formulaGuide": [
      {
        "condition": "問題にこう書いてあったら / この形のとき",
        "formula": "使う公式（$...$）",
        "note": "見分け方・使い分けのコツ"
      }
    ],
    "selfChecks": [
      {
        "question": "授業内容だけで自力で解けるか試す確認問題（$...$ 数式使用）",
        "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
        "answer": "正解の選択肢（choicesのいずれかと完全一致）",
        "explanation": "なぜその答えになるかの明快な解説（$...$ 数式使用）"
      }
    ],
    "summaryPoints": ["今日の最重要ポイント1", "今日の最重要ポイント2", "今日の最重要ポイント3"],
    "nextStudyAction": "次に開くべきワークシートのページ番号と、おすすめ10分間テストの案内"
  },
  "segmentNotes": [
    { "slidePage": 1, "aiNote": "このスライドでの要点（1〜2文）" }
  ]
}`;

      const raw = await callServerGemini(prompt, true);
      const parsed = safeParseAiJson<{
        summary?: string;
        keyPoints?: string[];
        richNote?: Record<string, unknown>;
        segmentNotes?: { slidePage: number; aiNote: string }[];
      }>(raw);
      if (parsed) {
        const noteByPage = new Map<number, string>();
        for (const item of parsed.segmentNotes ?? []) {
          noteByPage.set(Number(item.slidePage), item.aiNote);
        }
        const fallbackRich = buildFallbackRichNote(
          deck,
          segments,
          prereqChain.prerequisites,
          recTests.map((t) => t.title)
        );
        const rn = (parsed.richNote ?? {}) as Record<string, unknown>;
        const rawSections = Array.isArray(rn.sections)
          ? (rn.sections as Array<Record<string, unknown>>)
          : [];
        const rawQA = Array.isArray(rn.classQA)
          ? (rn.classQA as Array<Record<string, unknown>>)
          : [];
        const rawExamples = Array.isArray(rn.examples)
          ? (rn.examples as Array<Record<string, unknown>>)
          : [];
        const rawGuide = Array.isArray(rn.formulaGuide)
          ? (rn.formulaGuide as Array<Record<string, unknown>>)
          : [];
        const rawChecks = Array.isArray(rn.selfChecks)
          ? (rn.selfChecks as Array<Record<string, unknown>>)
          : [];

        const richNote: RichLectureNote = {
          generatedByAi: true,
          tags: Array.isArray(rn.tags)
            ? rn.tags.map(String).filter(Boolean).slice(0, 6)
            : fallbackRich.tags,
          learningGoal:
            String(rn.learningGoal || '') || fallbackRich.learningGoal,
          comprehensionOverview:
            String(rn.comprehensionOverview || '') ||
            fallbackRich.comprehensionOverview,
          sections:
            rawSections.length > 0
              ? rawSections.map((s, idx) => ({
                  id: String(s.id || `sec-${idx + 1}`),
                  title: String(s.title || `ポイント ${idx + 1}`),
                  importance: (s.importance === 1 || s.importance === 2
                    ? s.importance
                    : 3) as 1 | 2 | 3,
                  kind:
                    s.kind === 'definition' || s.kind === 'theorem'
                      ? s.kind
                      : 'concept',
                  highConfusion: Boolean(s.highConfusion),
                  textbookPage:
                    s.textbookPage != null ? Number(s.textbookPage) : null,
                  worksheetPage:
                    s.worksheetPage != null ? Number(s.worksheetPage) : null,
                  content: String(s.content || ''),
                  steps: Array.isArray(s.steps)
                    ? s.steps.map(String).filter(Boolean)
                    : undefined,
                  formula: s.formula ? String(s.formula) : undefined,
                  caution: s.caution ? String(s.caution) : undefined,
                  tip: s.tip ? String(s.tip) : undefined,
                  diagram:
                    s.diagram &&
                    typeof s.diagram === 'object' &&
                    typeof (s.diagram as Record<string, unknown>).type === 'string'
                      ? (s.diagram as MathDiagramSpec)
                      : undefined,
                }))
              : fallbackRich.sections,
          classQA: rawQA
            .map((q) => ({
              studentQuestion: String(q.studentQuestion || q.question || ''),
              answer: String(q.answer || ''),
              slidePage:
                q.slidePage != null ? Number(q.slidePage) : undefined,
            }))
            .filter((q) => q.studentQuestion && q.answer),
          examples: rawExamples.map((ex) => ({
            title: String(ex.title || '例題'),
            textbookPage:
              ex.textbookPage != null ? Number(ex.textbookPage) : null,
            worksheetPage:
              ex.worksheetPage != null ? Number(ex.worksheetPage) : null,
            problem: String(ex.problem || ''),
            approach: String(ex.approach || ''),
            solutionSteps: Array.isArray(ex.solutionSteps)
              ? ex.solutionSteps.map(String).filter(Boolean)
              : ex.solution
                ? [String(ex.solution)]
                : [],
            finalAnswer: String(ex.finalAnswer || ''),
            commonMistake: ex.commonMistake
              ? String(ex.commonMistake)
              : undefined,
            diagram:
              ex.diagram &&
              typeof ex.diagram === 'object' &&
              typeof (ex.diagram as Record<string, unknown>).type === 'string'
                ? (ex.diagram as MathDiagramSpec)
                : undefined,
          })),
          formulaGuide: rawGuide
            .map((g) => ({
              condition: String(g.condition || g.name || ''),
              formula: String(g.formula || ''),
              note: String(g.note || g.description || ''),
            }))
            .filter((g) => g.condition || g.formula),
          selfChecks: rawChecks
            .map((q) => {
              const ch = Array.isArray(q.choices)
                ? q.choices.map(String)
                : Array.isArray(q.options)
                  ? q.options.map(String)
                  : [];
              return {
                question: String(q.question || ''),
                choices: ch,
                answer: String(q.answer || ''),
                explanation: String(q.explanation || ''),
              };
            })
            .filter((q) => q.question && q.choices.length >= 2 && q.answer),
          summaryPoints:
            Array.isArray(rn.summaryPoints) && rn.summaryPoints.length > 0
              ? rn.summaryPoints.map(String)
              : fallbackRich.summaryPoints,
          nextStudyAction:
            String(rn.nextStudyAction || '') || fallbackRich.nextStudyAction,
        };

        return {
          summary:
            parsed.summary ||
            `${deck.title}（スライド ${segments[0].slidePage}〜${segments[segments.length - 1].slidePage}）の講義記録です。`,
          keyPoints:
            parsed.keyPoints && parsed.keyPoints.length > 0
              ? parsed.keyPoints
              : buildFallbackKeyPoints(deck, segments),
          richNote,
          segments: segments.map((seg) => ({
            ...seg,
            aiNote:
              noteByPage.get(seg.slidePage) || buildFallbackSegmentNote(seg),
          })),
        };
      }
  } catch (err) {
    aiErrorMsg = err instanceof Error ? err.message : String(err);
    console.error('Gemini generateLectureNotes error:', err);
  }

  // Deterministic structured fallback
  const startSlide = segments[0].slidePage;
  const endSlide = segments[segments.length - 1].slidePage;
  const tbPages = segments
    .map((s) => s.textbookPage)
    .filter((p): p is number => p != null && p > 0);
  const tbText =
    tbPages.length > 0
      ? `（教科書 p.${Math.min(...tbPages)}〜p.${Math.max(...tbPages)}）`
      : '';
  const totalConfused = segments.reduce((acc, s) => acc + s.confusionCount, 0);
  const hardest = [...segments].sort(
    (a, b) => b.confusionCount - a.confusionCount
  )[0];
  const mainPrereq = prereqChain.prerequisites[0];

  const summary =
    `【今回の学習範囲】${deck.title} のスライド p.${startSlide}〜p.${endSlide}${tbText}を学習しました。` +
    (totalConfused > 0 && hardest
      ? ` 特にスライド p.${hardest.slidePage}「${hardest.topic}」でつまずきが多かったため、ワークシート p.${hardest.worksheetPage} と前提知識「${mainPrereq?.title ?? '基本公式'}」を確認して復習しましょう。`
      : ` ワークシート・解答PDFや対応する「${recTests[0]?.title ?? '10分間テスト'}」を使って定着させましょう。`);

  return {
    summary,
    keyPoints: buildFallbackKeyPoints(deck, segments),
    richNote: {
      ...buildFallbackRichNote(
        deck,
        segments,
        prereqChain.prerequisites,
        recTests.map((t) => t.title)
      ),
      generatedByAi: false,
      aiError: aiErrorMsg || undefined,
    },
    segments: segments.map((seg) => ({
      ...seg,
      aiNote: seg.aiNote || buildFallbackSegmentNote(seg),
    })),
  };
}

function buildFallbackRichNote(
  deck: DeckInfo,
  segments: LectureSegment[],
  prereqs: Array<{
    title: string;
    grade: string;
    summary: string;
    formula: string;
  }>,
  recTestTitles: string[]
): RichLectureNote {
  const uniqueTopics = Array.from(
    new Set(
      segments
        .map((s) => s.topic)
        .filter((t) => t && !/^p\.\d+$/i.test(t.trim()) && t.length >= 2)
    )
  ).slice(0, 4);
  if (uniqueTopics.length === 0) {
    uniqueTopics.push(deck.chapterName || deck.title);
  }
  const wsPages = Array.from(
    new Set(segments.map((s) => s.worksheetPage).filter((p) => p > 0))
  );

  return {
    generatedByAi: false,
    tags: [
      deck.subject || '数学Ⅰ',
      deck.chapterName,
      wsPages.length > 0
        ? `ワーク p.${Math.min(...wsPages)}〜${Math.max(...wsPages)}`
        : 'ワークシート',
    ].filter(Boolean),
    learningGoal: `${deck.title}（${uniqueTopics.join('・')}）の考え方を理解し、ワークシートの問題を自力で解けるようになる。`,
    comprehensionOverview:
      '授業の進行とつまずきポイントをもとに、復習しやすい順で整理しています。わからない箇所は前提知識とワーク解答を合わせて確認しましょう。',
    sections: uniqueTopics.map((topic, idx) => {
      const seg = segments.find((s) => s.topic === topic);
      const pr = prereqs[idx % Math.max(1, prereqs.length)];
      return {
        id: `sec-${idx + 1}`,
        title: topic,
        importance: 3 as const,
        kind: idx === 0 ? ('definition' as const) : ('theorem' as const),
        highConfusion: Boolean(seg && seg.confusionCount > 0),
        textbookPage: seg?.textbookPage ?? null,
        worksheetPage: seg?.worksheetPage ?? null,
        content: `${topic} について、定義・公式の意味を確認し、ワークシートの該当問題と解答の手順を見比べながら解けるようにしましょう。`,
        formula: pr?.formula,
        tip: pr
          ? `${pr.grade}で学んだ「${pr.title}」が土台になります。${pr.summary}`
          : undefined,
      };
    }),
    classQA: [],
    examples: [],
    formulaGuide: prereqs.slice(0, 2).map((p) => ({
      condition: p.title,
      formula: p.formula,
      note: p.grade,
    })),
    selfChecks: [],
    summaryPoints: buildFallbackKeyPoints(deck, segments),
    nextStudyAction: `まずはワークシート ${wsPages.length > 0 ? `p.${Math.min(...wsPages)}〜p.${Math.max(...wsPages)}` : '該当ページ'} を解き、仕上げに「${recTestTitles[0] ?? '10分間テスト'}」に挑戦しましょう！`,
  };
}

function buildFallbackKeyPoints(
  deck: DeckInfo,
  segments: LectureSegment[]
): string[] {
  const topics = Array.from(
    new Set(
      segments
        .map((s) =>
          s.problemTag ? `${s.topic}（${s.problemTag}）` : s.topic
        )
        .filter(Boolean)
    )
  ).slice(0, 4);

  const pts = topics.map((t) => `${t} の考え方と解き方を確認する`);
  if (pts.length === 0) {
    pts.push(`${deck.title} の基本事項と例題を確認する`);
  }
  const confusedSegs = segments.filter((s) => s.confusionCount > 0);
  if (confusedSegs.length > 0) {
    pts.push(
      `つまずきが多かったスライド: ${confusedSegs
        .slice(0, 3)
        .map((s) => `p.${s.slidePage}（ワーク p.${s.worksheetPage}）`)
        .join('・')}`
    );
  }
  return pts;
}

function buildFallbackSegmentNote(seg: LectureSegment): string {
  const ref = [
    seg.textbookPage ? `教科書 p.${seg.textbookPage}` : null,
    `ワークシート p.${seg.worksheetPage}`,
  ]
    .filter(Boolean)
    .join(' / ');
  if (seg.transcript.trim().length > 15) {
    const excerpt = seg.transcript.trim().slice(0, 90);
    return `【解説メモ】${excerpt}${seg.transcript.length > 90 ? '…' : ''}（${ref}）`;
  }
  return `【${seg.topic}${seg.problemTag ? `・${seg.problemTag}` : ''}】${ref} と見比べながら公式・途中式を確認しましょう。`;
}

/**
 * Generate an instant AI explanation/hint when a student posts "ここがわからない" on a note.
 */
export async function generateCommentHint(params: {
  subject?: MathSubject;
  deckTitle: string;
  chapter?: number;
  topic: string;
  textbookPage: number | null;
  worksheetPage: number;
  questionText: string;
  transcript: string;
}): Promise<string> {
  const subject = params.subject ?? '数学Ⅰ';
  const prereq = findPrerequisitesForTopic(
    params.chapter ?? 1,
    params.topic,
    subject
  );
  const prereqSummary = prereq.prerequisites
    .slice(0, 2)
    .map((p) => `「${p.title}（${p.grade}）」(${p.formula})`)
    .join('、');

  try {
    const prompt = `高校${subject}の優しい先生として、生徒の疑問に4行以内でわかりやすくヒントを出してください。
必ず「つまずきの原因になりやすい前提知識（中学数学や前の単元）」にも1文で触れてフォローしてください。
単元: ${params.deckTitle} / テーマ: ${params.topic}
関連する前提知識: ${prereqSummary}
教科書: ${params.textbookPage ? `p.${params.textbookPage}` : '該当ページ'} / ワークシート: p.${params.worksheetPage}
先生の解説ログ: ${params.transcript.slice(0, 300) || 'なし'}
生徒の質問: ${params.questionText}`;
    const text = await callServerGemini(prompt, false);
    if (text) return text;
  } catch {
    // fallback below
  }
  return `💡 ヒント（${params.topic}）: まずは土台となる前提知識 ${prereqSummary} を確認してから、ワークシート p.${params.worksheetPage} の解答PDFで「最初の1行目の式変形」を見比べてみましょう！`;
}

/**
 * Generate 3 similar practice problems specifically for a selected page/topic ("このページの類題を解く").
 */
export async function generateSimilarProblemsForPage(params: {
  subject?: MathSubject;
  chapter: number;
  deckId: string;
  deckTitle: string;
  topic: string;
  textbookPage: number | null;
  worksheetPage: number;
  difficulty: 'basic' | 'standard' | 'challenge';
}): Promise<AdaptiveProblem[]> {
  const subject = params.subject ?? resolveMathSubject(undefined, params.deckId);
  try {
    const prompt = `あなたは高校${subject}の先生です。生徒が「このページの類題を解きたい！」と言っています。
以下のページ内容にぴったり合った4択の類題を3問作成してください。
単元: ${params.deckTitle}
テーマ: ${params.topic}
教科書: ${params.textbookPage ? `p.${params.textbookPage}` : '該当箇所'} / ワークシート: p.${params.worksheetPage}
難易度: ${params.difficulty}

以下のJSON配列のみで返答してください:
[
  {
    "topic": "テーマ名",
    "question": "問題文",
    "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
    "answer": "正解の選択肢（choicesのいずれかと完全一致）",
    "hints": ["前提知識を思い出すヒント1", "解き方のヒント2"],
    "explanation": "わかりやすい途中式と解説"
  }
]`;
    const raw = await callServerGemini(prompt, true);
    const arrMatch = raw.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      const parsed = JSON.parse(arrMatch[0]) as Array<{
        topic: string;
        question: string;
        choices: string[];
        answer: string;
        hints: string[];
        explanation: string;
      }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 3).map((p, i) => ({
          id: `sim_prob_${Date.now()}_${i}`,
          chapter: params.chapter,
          deckId: params.deckId,
          topic: p.topic || params.topic,
          difficulty: params.difficulty,
          textbookPage: params.textbookPage,
          worksheetPage: params.worksheetPage,
          question: p.question,
          choices: p.choices,
          answer: p.answer,
          hints: p.hints ?? [],
          explanation: p.explanation ?? '',
          source: 'ai' as const,
        }));
      }
    }
  } catch {
    // fallback below
  }
  return [0, 1, 2].map((i) => ({
    ...generateProceduralProblem(
      params.chapter,
      params.deckId,
      params.difficulty,
      params.topic,
      i
    ),
    textbookPage: params.textbookPage,
    worksheetPage: params.worksheetPage,
  }));
}

// --- Procedural Adaptive Math I Problem Generator (always works offline + AI upgrade) ---

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randNonZero(min: number, max: number): number {
  let v = 0;
  while (v === 0) v = randInt(min, max);
  return v;
}

function fmtSigned(n: number, suffix = ''): string {
  if (n === 0) return '';
  return n > 0 ? `+ ${n}${suffix}` : `- ${Math.abs(n)}${suffix}`;
}

function generateProceduralMath2Problem(
  chapter: number,
  deckId: string,
  difficulty: 'basic' | 'standard' | 'challenge',
  topicHint: string,
  idx: number
): AdaptiveProblem {
  const id = `prob_m2_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
  if (chapter === 1) {
    const items = [
      {
        q: '複素数 (3 + 2i) + (1 - 5i) を計算せよ。',
        ans: '4 - 3i',
        choices: ['4 - 3i', '4 + 7i', '2 - 3i', '4 + 3i'],
        hints: ['実部どうし、虚部どうしを足し算します。'],
        exp: '(3 + 1) + (2 - 5)i = 4 - 3i です。',
      },
      {
        q: '多項式 P(x) = x³ - 2x² + 3x - 1 を x - 2 で割った余りを求めよ。',
        ans: '5',
        choices: ['5', '3', '-1', '7'],
        hints: ['剰余の定理より、余りは P(2) に等しくなります。'],
        exp: 'P(2) = 8 - 8 + 6 - 1 = 5 です。',
      },
      {
        q: '(2 + i)(2 - i) の値を求めよ。',
        ans: '5',
        choices: ['5', '3', '4 - i', '4 + i'],
        hints: ['(a + b)(a - b) = a² - b² と i² = -1 を使います。'],
        exp: '2² - i² = 4 - (-1) = 5 です。',
      },
    ];
    const p = items[idx % items.length];
    return {
      id, chapter, deckId, topic: topicHint || '複素数・剰余の定理', difficulty,
      question: p.q, choices: [...p.choices].sort(() => Math.random() - 0.5),
      answer: p.ans, hints: p.hints, explanation: p.exp, source: 'generator',
    };
  }
  if (chapter === 2) {
    const items = [
      {
        q: '中心 (2, -3)、半径 4 の円の方程式はどれか？',
        ans: '(x - 2)² + (y + 3)² = 16',
        choices: ['(x - 2)² + (y + 3)² = 16', '(x + 2)² + (y - 3)² = 16', '(x - 2)² + (y + 3)² = 4', '(x - 2)² + (y - 3)² = 16'],
        hints: ['中心 (a, b)、半径 r の円は (x - a)² + (y - b)² = r² です。'],
        exp: 'a = 2, b = -3, r = 4 を代入して (x - 2)² + (y + 3)² = 16 です。',
      },
      {
        q: '直線 y = 3x - 1 に垂直な直線の傾きはいくらか？',
        ans: '-1/3',
        choices: ['-1/3', '3', '-3', '1/3'],
        hints: ['2直線が垂直 ⇔ 傾きの積 m₁m₂ = -1 です。'],
        exp: '3 × m = -1 より m = -1/3 です。',
      },
      {
        q: '2点 A(1, 2), B(5, 6) の中点の座標は？',
        ans: '(3, 4)',
        choices: ['(3, 4)', '(6, 8)', '(2, 2)', '(4, 4)'],
        hints: ['中点は x座標・y座標それぞれの平均です。'],
        exp: '((1+5)/2, (2+6)/2) = (3, 4) です。',
      },
    ];
    const p = items[idx % items.length];
    return {
      id, chapter, deckId, topic: topicHint || '図形と方程式', difficulty,
      question: p.q, choices: [...p.choices].sort(() => Math.random() - 0.5),
      answer: p.ans, hints: p.hints, explanation: p.exp, source: 'generator',
    };
  }
  if (chapter === 3) {
    const items = [
      {
        q: '弧度法 π/3 ラジアンは度数法で何度か？',
        ans: '60°',
        choices: ['60°', '30°', '45°', '120°'],
        hints: ['π ラジアン = 180° です。'],
        exp: '180° ÷ 3 = 60° です。',
      },
      {
        q: 'sin(5π/6) の値を求めよ。',
        ans: '1/2',
        choices: ['1/2', '-1/2', '√3/2', '-√3/2'],
        hints: ['5π/6 = 150° は第2象限で、y座標(sin)は正です。', '30°・60°・90°の辺の比 1:2:√3 を使いましょう。'],
        exp: 'sin 150° = sin 30° = 1/2 です。',
      },
      {
        q: 'cos(π/4) × sin(π/4) の値は？',
        ans: '1/2',
        choices: ['1/2', '√2/2', '1', '1/4'],
        hints: ['45°(π/4)の直角三角形は 1:1:√2 より cos(π/4) = sin(π/4) = 1/√2 です。'],
        exp: '(1/√2) × (1/√2) = 1/2 です。',
      },
    ];
    const p = items[idx % items.length];
    return {
      id, chapter, deckId, topic: topicHint || '三角関数', difficulty,
      question: p.q, choices: [...p.choices].sort(() => Math.random() - 0.5),
      answer: p.ans, hints: p.hints, explanation: p.exp, source: 'generator',
    };
  }
  if (chapter === 4) {
    const items = [
      {
        q: 'log₂ 16 の値を求めよ。',
        ans: '4',
        choices: ['4', '8', '2', '3'],
        hints: ['2 を何乗すると 16 になるか考えましょう。'],
        exp: '2⁴ = 16 より log₂ 16 = 4 です。',
      },
      {
        q: 'log₁₀ 2 + log₁₀ 5 の値は？',
        ans: '1',
        choices: ['1', '7', '10', '0'],
        hints: ['logₐ M + logₐ N = logₐ (MN) を使います。'],
        exp: 'log₁₀ (2 × 5) = log₁₀ 10 = 1 です。',
      },
      {
        q: '8^(2/3) の値を求めよ。',
        ans: '4',
        choices: ['4', '2', '16', '6'],
        hints: ['8 = 2³ なので (2³)^(2/3) を計算します。'],
        exp: '(2³)^(2/3) = 2² = 4 です。',
      },
    ];
    const p = items[idx % items.length];
    return {
      id, chapter, deckId, topic: topicHint || '指数関数・対数関数', difficulty,
      question: p.q, choices: [...p.choices].sort(() => Math.random() - 0.5),
      answer: p.ans, hints: p.hints, explanation: p.exp, source: 'generator',
    };
  }
  // Chapter 5: 微分と積分
  const items = [
    {
      q: 'f(x) = x³ - 3x² + 2x の導関数 f\'(x) を求めよ。',
      ans: '3x² - 6x + 2',
      choices: ['3x² - 6x + 2', '3x² - 3x + 2', 'x² - 6x + 2', '3x² - 6x'],
      hints: ['(xⁿ)\' = n·xⁿ⁻¹ を各項に適用します。'],
      exp: '3x² - 6x + 2 です。',
    },
    {
      q: '定積分 ∫[0→2] 3x² dx の値を求めよ。',
      ans: '8',
      choices: ['8', '4', '12', '6'],
      hints: ['3x² の不定積分は x³ です。'],
      exp: '[x³]₀² = 2³ - 0³ = 8 です。',
    },
    {
      q: '曲線 y = x² 上の点 (2, 4) における接線の傾きは？',
      ans: '4',
      choices: ['4', '2', '8', '1'],
      hints: ['接線の傾きは y\' = 2x に x = 2 を代入した値です。'],
      exp: 'y\' = 2x より x = 2 のとき 2 × 2 = 4 です。',
    },
  ];
  const p = items[idx % items.length];
  return {
    id, chapter: 5, deckId, topic: topicHint || '微分法と積分法', difficulty,
    question: p.q, choices: [...p.choices].sort(() => Math.random() - 0.5),
    answer: p.ans, hints: p.hints, explanation: p.exp, source: 'generator',
  };
}

function generateProceduralMathBProblem(
  chapter: number,
  deckId: string,
  difficulty: 'basic' | 'standard' | 'challenge',
  topicHint: string,
  idx: number
): AdaptiveProblem {
  const id = `prob_mb_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
  if (chapter === 1) {
    const a1 = randInt(2, 8);
    const d = randInt(2, 6);
    const n = randInt(6, 12);
    const an = a1 + (n - 1) * d;
    const ans = `${an}`;
    return {
      id,
      chapter,
      deckId,
      topic: topicHint || '等差数列の一般項',
      difficulty,
      question: `初項 ${a1}、公差 ${d} の等差数列 {aₙ} について、第 ${n} 項 a_${n} の値を求めよ。`,
      choices: [
        ans,
        `${a1 + n * d}`,
        `${an - d}`,
        `${a1 + (n - 1) * (d + 1)}`,
      ].sort(() => Math.random() - 0.5),
      answer: ans,
      hints: [
        '等差数列の一般項は aₙ = a₁ + (n - 1)d です。',
        `a₁ = ${a1}, d = ${d}, n = ${n} を代入して計算します。`,
      ],
      explanation: `a_${n} = ${a1} + (${n} - 1) × ${d} = ${a1} + ${(n - 1) * d} = ${an} です。`,
      source: 'generator',
    };
  }
  // Chapter 2: 統計的な推測（二項分布の期待値・分散）
  const nTrials = randInt(4, 10) * 10;
  const pDen = [2, 4, 5][randInt(0, 2)];
  const expVal = nTrials / pDen;
  const ans = `${expVal}`;
  return {
    id,
    chapter,
    deckId,
    topic: topicHint || '二項分布の期待値',
    difficulty,
    question: `二項分布 B(${nTrials}, 1/${pDen}) に従う確率変数 X の期待値 E(X) を求めよ。`,
    choices: [
      ans,
      `${expVal + 5}`,
      `${Math.max(1, expVal - 4)}`,
      `${nTrials}`,
    ].sort(() => Math.random() - 0.5),
    answer: ans,
    hints: [
      '二項分布 B(n, p) に従う確率変数 X の期待値は E(X) = np です。',
      `n = ${nTrials}, p = 1/${pDen} を掛け合わせましょう。`,
    ],
    explanation: `E(X) = np = ${nTrials} × (1/${pDen}) = ${expVal} です。`,
    source: 'generator',
  };
}

function generateProceduralProblem(
  chapter: number,
  deckId: string,
  difficulty: 'basic' | 'standard' | 'challenge',
  topicHint: string,
  idx: number
): AdaptiveProblem {
  if (deckId.startsWith('mb-')) {
    return generateProceduralMathBProblem(chapter, deckId, difficulty, topicHint, idx);
  }
  if (deckId.startsWith('m2-')) {
    return generateProceduralMath2Problem(chapter, deckId, difficulty, topicHint, idx);
  }
  const id = `prob_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;

  if (chapter === 1) {
    // 1章 数と式
    if (difficulty === 'basic') {
      const a = randInt(2, 6);
      const b = randInt(1, 7);
      const c = randNonZero(-5, 5);
      const bSum = b + c;
      const prod = b * c;
      const ans = `x^2 ${fmtSigned(bSum, 'x')} ${fmtSigned(prod)}`.replace(/\s+/g, ' ').trim();
      return {
        id,
        chapter,
        deckId,
        topic: topicHint || '多項式の展開',
        difficulty,
        question: `次の式を展開せよ： (x + ${b})(x ${c > 0 ? `+ ${c}` : `- ${Math.abs(c)}`})`,
        choices: [
          ans,
          `x^2 ${fmtSigned(bSum + 1, 'x')} ${fmtSigned(prod)}`.trim(),
          `x^2 ${fmtSigned(bSum, 'x')} ${fmtSigned(-prod)}`.trim(),
          `x^2 ${fmtSigned(b - c, 'x')} ${fmtSigned(prod)}`.trim(),
        ].sort(() => Math.random() - 0.5),
        answer: ans,
        hints: [
          '公式 (x + a)(x + b) = x² + (a + b)x + ab を使います。',
          `今回は a = ${b}, b = ${c} なので、和は ${bSum}、積は ${prod} です。`,
        ],
        explanation: `(x + ${b})(x ${c > 0 ? `+ ${c}` : `- ${Math.abs(c)}`}) = x² + (${b} ${c > 0 ? `+ ${c}` : `- ${Math.abs(c)}`})x + (${b})×(${c}) = ${ans} です。（参考: ${a}などの係数が付く場合も同様に分配法則を使います）`,
        source: 'generator',
      };
    }
    if (difficulty === 'standard') {
      const p = randInt(2, 5);
      const q = randInt(1, 6);
      const ans = `(x + ${p})(x + ${q})`;
      return {
        id,
        chapter,
        deckId,
        topic: topicHint || '因数分解',
        difficulty,
        question: `次の式を因数分解せよ： x^2 + ${p + q}x + ${p * q}`,
        choices: [
          ans,
          `(x + ${p + 1})(x + ${q})`,
          `(x - ${p})(x - ${q})`,
          `(x + ${p * q})(x + 1)`,
        ].sort(() => Math.random() - 0.5),
        answer: ans,
        hints: [
          `足して ${p + q}、掛けて ${p * q} になる2つの整数を探しましょう。`,
          `${p} と ${q} の和と積を確かめてみましょう。`,
        ],
        explanation: `${p} + ${q} = ${p + q}、${p} × ${q} = ${p * q} より、x² + ${p + q}x + ${p * q} = ${ans} となります。`,
        source: 'generator',
      };
    }
    // challenge: absolute value inequality
    const k = randInt(2, 5);
    const m = randInt(1, 4);
    const left = m - k;
    const right = m + k;
    const ans = `${left} < x < ${right}`;
    return {
      id,
      chapter,
      deckId,
      topic: topicHint || '絶対値を含む1次不等式',
      difficulty,
      question: `次の1次不等式を解け： |x - ${m}| < ${k}`,
      choices: [
        ans,
        `x < ${left}, ${right} < x`,
        `${-k} < x < ${k}`,
        `${left - 1} < x < ${right + 1}`,
      ].sort(() => Math.random() - 0.5),
      answer: ans,
      hints: [
        '|A| < c (c > 0) は -c < A < c と同値です。',
        `-${k} < x - ${m} < ${k} の各辺に ${m} を足しましょう。`,
      ],
      explanation: `|x - ${m}| < ${k} より -${k} < x - ${m} < ${k}。各辺に ${m} を加えて ${ans} です。`,
      source: 'generator',
    };
  }

  if (chapter === 2) {
    // 2章 集合と論証
    const items = [
      {
        q: '実数 x について、「x = 3」は「x² = 9」であるための何条件か？',
        ans: '十分条件であるが必要条件ではない',
        choices: [
          '十分条件であるが必要条件ではない',
          '必要条件であるが十分条件ではない',
          '必要十分条件である',
          '必要条件でも十分条件でもない',
        ],
        hints: [
          '「x = 3 ⇒ x² = 9」の真偽と、逆「x² = 9 ⇒ x = 3」の真偽を調べましょう。',
          '逆には x = -3 という反例があります。',
        ],
        exp: 'x = 3 ⇒ x² = 9 は真、x² = 9 ⇒ x = 3 は偽（反例 x = -3）。よって十分条件であるが必要条件ではありません。',
      },
      {
        q: '全体集合 U = {1,2,3,4,5,6}、A = {1,2,4}、B = {2,3,4,6} のとき、A ∩ B はどれか？',
        ans: '{2, 4}',
        choices: ['{2, 4}', '{1, 2, 3, 4, 6}', '{1, 3, 6}', '{5}'],
        hints: ['∩（共通部分）は、A と B の両方に含まれる要素の集まりです。'],
        exp: 'A と B に共通して含まれる要素は 2 と 4 なので、A ∩ B = {2, 4} です。',
      },
      {
        q: '命題「n が 4 の倍数ならば、n は 2 の倍数である」の対偶はどれか？',
        ans: 'n が 2 の倍数でないならば、n は 4 の倍数でない',
        choices: [
          'n が 2 の倍数でないならば、n は 4 の倍数でない',
          'n が 2 の倍数ならば、n は 4 の倍数である',
          'n が 4 の倍数でないならば、n は 2 の倍数でない',
          'n が 2 の倍数ならば、n は 4 の倍数でない',
        ],
        hints: ['「p ⇒ q」の対偶は「(qでない) ⇒ (pでない)」です。'],
        exp: '仮定と結論を入れ替えてそれぞれ否定すると「n が 2 の倍数でないならば、n は 4 の倍数でない」になります。',
      },
    ];
    const picked = items[idx % items.length];
    return {
      id,
      chapter,
      deckId,
      topic: topicHint || '集合と命題・必要十分条件',
      difficulty,
      question: picked.q,
      choices: [...picked.choices].sort(() => Math.random() - 0.5),
      answer: picked.ans,
      hints: picked.hints,
      explanation: picked.exp,
      source: 'generator',
    };
  }

  if (chapter === 3) {
    // 3章 2次関数
    const p = randNonZero(-4, 4);
    const q = randNonZero(-5, 5);
    const b = -2 * p;
    const c = p * p + q;
    const ans = `(${p}, ${q})`;
    return {
      id,
      chapter,
      deckId,
      topic: topicHint || '2次関数の平方完成と頂点',
      difficulty,
      question: `2次関数 y = x^2 ${fmtSigned(b, 'x')} ${fmtSigned(c)} の頂点の座標を求めよ。`,
      choices: [
        ans,
        `(${-p}, ${q})`,
        `(${p}, ${-q})`,
        `(${b}, ${c})`,
      ].sort(() => Math.random() - 0.5),
      answer: ans,
      hints: [
        'y = (x - p)² + q の形に平方完成しましょう。',
        `x の係数 ${b} の半分は ${b / 2} です。`,
      ],
      explanation: `y = (x ${p > 0 ? `- ${p}` : `+ ${Math.abs(p)}`})² - ${p * p} ${fmtSigned(c)} = (x ${p > 0 ? `- ${p}` : `+ ${Math.abs(p)}`})² ${fmtSigned(q)} より、頂点は ${ans} です。`,
      source: 'generator',
    };
  }

  if (chapter === 4) {
    // 4章 図形と計量
    const items = [
      {
        q: 'sin 30° + cos 60° の値を求めよ。',
        ans: '1',
        choices: ['1', '√3', '1/2', '√2'],
        hints: ['sin 30° = 1/2、cos 60° = 1/2 です。'],
        exp: 'sin 30° = 1/2、cos 60° = 1/2 なので、1/2 + 1/2 = 1 です。',
      },
      {
        q: '△ABC において b = 4, c = 6, A = 30° のとき、△ABC の面積 S を求めよ。',
        ans: '6',
        choices: ['6', '12', '6√3', '12√3'],
        hints: ['面積公式 S = (1/2)bc sin A を使います。', 'sin 30° = 1/2 です。'],
        exp: 'S = (1/2) × 4 × 6 × sin 30° = 12 × (1/2) = 6 です。',
      },
      {
        q: '0° ≦ θ ≦ 180° で cos θ = -1/2 のとき、θ の値は？',
        ans: '120°',
        choices: ['120°', '60°', '150°', '135°'],
        hints: ['cos θ が負なので鈍角（90° < θ ≦ 180°）です。', 'cos 60° = 1/2 なので 180° - 60° を考えます。'],
        exp: 'cos(180° - 60°) = -cos 60° = -1/2 より、θ = 120° です。',
      },
    ];
    const picked = items[idx % items.length];
    return {
      id,
      chapter,
      deckId,
      topic: topicHint || '三角比と図形の計量',
      difficulty,
      question: picked.q,
      choices: [...picked.choices].sort(() => Math.random() - 0.5),
      answer: picked.ans,
      hints: picked.hints,
      explanation: picked.exp,
      source: 'generator',
    };
  }

  // 5章 データの分析
  const base = randInt(4, 9);
  const data = [base - 2, base, base, base + 2, base + 5];
  const mean = (data.reduce((a, b) => a + b, 0) / data.length).toFixed(1);
  const ans = `${mean}`;
  return {
    id,
    chapter: 5,
    deckId,
    topic: topicHint || '代表値（平均値・中央値）',
    difficulty,
    question: `次の5個のデータ [${data.join(', ')}] の平均値を求めよ。`,
    choices: [
      ans,
      `${(Number(mean) + 1).toFixed(1)}`,
      `${(Number(mean) - 0.5).toFixed(1)}`,
      `${base}.0`,
    ].sort(() => Math.random() - 0.5),
    answer: ans,
    hints: ['データの合計を個数（5）で割ります。'],
    explanation: `合計は ${data.reduce((a, b) => a + b, 0)}、データの個数は 5 なので、平均値は ${mean} です。`,
    source: 'generator',
  };
}

/**
 * Generate a personalized set of 3 adaptive problems based on the student's weak spots.
 */
export async function generateAdaptiveProblems(params: {
  weakLogs: StudentLearningLog[];
  fallbackChapter: number;
  fallbackDeckId: string;
  difficulty: 'basic' | 'standard' | 'challenge';
}): Promise<AdaptiveProblem[]> {
  const targetLog = params.weakLogs[0];
  const chapter = targetLog?.chapter || params.fallbackChapter || 1;
  const deckId = targetLog?.deckId || params.fallbackDeckId || 'm1-ch1-s1';
  const topicHint = targetLog?.topic || '';

  try {
    const weakSummary = params.weakLogs
      .slice(0, 5)
      .map(
        (l) =>
          `${l.deckTitle} p.${l.slidePage}（${l.topic}）: ${l.detail || l.eventType}`
      )
      .join('\n');

    const prompt = `あなたは高校数学の個別指導AIです。生徒の「わからない」履歴に合わせて、4択の確認演習問題を3問作成してください。
難易度: ${params.difficulty}
対象の章: 第${chapter}章
生徒のつまずき履歴:
${weakSummary || `第${chapter}章の基本復習`}

以下のJSON配列のみで返答してください:
[
  {
    "topic": "テーマ名",
    "question": "問題文",
    "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
    "answer": "正解の選択肢（choicesのいずれかと完全一致）",
    "hints": ["ヒント1", "ヒント2"],
    "explanation": "わかりやすい解説"
  }
]`;
    const raw = await callServerGemini(prompt, true);
    const parsed = safeParseAiJson<
      Array<{
        topic: string;
        question: string;
        choices: string[];
        answer: string;
        hints: string[];
        explanation: string;
      }>
    >(raw, true);
    if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 3).map((p, i) => ({
          id: `ai_prob_${Date.now()}_${i}`,
          chapter,
          deckId,
          topic: p.topic || topicHint || `第${chapter}章`,
          difficulty: params.difficulty,
          textbookPage: targetLog?.textbookPage ?? null,
          worksheetPage: targetLog?.worksheetPage ?? 1,
          question: p.question,
          choices: p.choices,
          answer: p.answer,
          hints: p.hints ?? [],
          explanation: p.explanation ?? '',
          source: 'ai' as const,
        }));
    }
  } catch {
    // Fall back to procedural generator
  }

  return [0, 1, 2].map((i) =>
    generateProceduralProblem(
      chapter,
      deckId,
      params.difficulty,
      topicHint,
      i
    )
  );
}

/**
 * Interactive multi-turn explanation for a specific circled/selected region on a lecture slide.
 */
export async function explainConfusedSlideRegion(params: {
  subject: string;
  deckTitle: string;
  slideBadge: string;
  slideTitle: string;
  slideFullContext: string;
  selectedExcerpt: string;
  userQuestion: string;
  history: SlideQaMessage[];
  croppedImageBase64?: string;
}): Promise<string> {
  const historyText =
    params.history.length > 0
      ? params.history
          .map((m) => `${m.role === 'student' ? '生徒' : 'AI先生'}: ${m.text}`)
          .join('\n')
      : '（これが最初の質問）';

  const prompt = `あなたは高校${params.subject}の超わかりやすい個別指導の先生です。
生徒がスライドのわかりづらい部分を四角く囲んで質問しました。

【厳守ルール（わかりやすさ最優先）】
1. **前置き・挨拶は一切禁止**（「質問ありがとう！」「モヤモヤするよね」等のムダな共感文は書かず、1行目から核心に入る）。
2. 必ず以下の構成で簡潔・明快に答える：
   - **結論（ひとことで）**: 1〜2文で「なぜそうなるか」の核心をズバリ書く。
   - **図解ブロック（単位円・直角三角形・放物線・グラフ・数直線が有効なときは必ず出す！）**:
     \`\`\`diagram
     {"type":"unit_circle","lineType":"cos","value":0.866,"valueLabel":"√3/2","anglesDeg":[30,330],"angleLabels":["π/6","11π/6"],"showTriangle":true,"caption":"単位円上の x=√3/2 と 1:2:√3 の三角形"}
     \`\`\`
     ※使える type: "unit_circle" / "right_triangle" (angleLabel, baseLabel, heightLabel, hypotenuseLabel) / "parabola" (a, p, q, vertexLabel, roots, rootLabels) / "trig_graph" (func, threshold, thresholdLabel) / "number_line" (points, intervals)
   - **ステップ解説**: 番号付きで3〜4行以内、途中式を省かず具体例を交えて説明。
3. 数式は必ず LaTeX（$...$）で囲む。
4. 最後に1行だけ「まだ疑問が残る部分があれば続けて聞いてください。」と添える。

【単元・スライド情報】
- 単元: ${params.subject} ${params.deckTitle}
- スライド: ${params.slideBadge} / ${params.slideTitle}
- スライド全体の内容:
${params.slideFullContext}

【生徒が四角く囲んで指定した箇所】
${params.selectedExcerpt || '（添付画像の囲んだ部分を参照）'}

【これまでの対話履歴】
${historyText}

【今回の生徒の質問】
${params.userQuestion}`;

  return callServerGemini(prompt, false, params.croppedImageBase64);
}

export type SlideTargetKind =
  | 'cover'
  | 'section'
  | 'example'
  | 'qa'
  | 'formulaGuide'
  | 'summary';

/**
 * Once the student clicks "納得した", rebuild the target slide data using the
 * dialogue that helped them understand AND extract reusable slide-design know-how.
 */
export async function rebuildSlideAndExtractKnowhow(params: {
  roomId: string;
  subject: string;
  chapter: number;
  deckTitle: string;
  slideTitle: string;
  targetKind: SlideTargetKind;
  originalItem: unknown;
  confusedExcerpt: string;
  dialogue: SlideQaMessage[];
}): Promise<{
  improvedItem: Record<string, unknown> | null;
  knowhow: SlideKnowhow;
}> {
  const dialogueText = params.dialogue
    .map((m) => `${m.role === 'student' ? '生徒' : 'AI先生'}: ${m.text}`)
    .join('\n');

  const schemaHint: Record<SlideTargetKind, string> = {
    cover: `{ "learningGoal": "改善した学習目標", "comprehensionOverview": "改善した復習アドバイス" }`,
    section: `{ "id": "元のidを維持", "title": "見出し", "importance": 3, "kind": "元のkindを維持", "highConfusion": true, "textbookPage": 元の値, "worksheetPage": 元の値, "content": "納得につながったかみ砕いた解説本文（簡潔に）", "steps": ["省略なしのStep 1", "Step 2", "..."], "formula": "必要なら数式（$$...$$）", "caution": "つまずきポイントの注意点", "tip": "納得の決め手になったコツ・イメージ" }`,
    example: `{ "title": "例題タイトル", "textbookPage": 元の値, "worksheetPage": 元の値, "problem": "問題文", "approach": "最初の一手・考え方", "solutionSteps": ["Step 1: 途中式と理由", "Step 2: ..."], "finalAnswer": "最終解答", "commonMistake": "やりがちなミス" }`,
    qa: `{ "studentQuestion": "疑問", "answer": "納得につながった明快な回答" }`,
    formulaGuide: `{ "items": [ { "condition": "この形のとき", "formula": "$公式$", "note": "使い分けのコツ" } ] }`,
    summary: `{ "summaryPoints": ["ポイント1", "ポイント2", "..."], "nextStudyAction": "次にやるべきこと" }`,
  };

  const prompt = `あなたは高校${params.subject}の教材編集長です。
生徒が講義スライドのわかりづらい部分を質問し、以下の対話を通じてついに納得しました。

【タスク1: スライドを作り直す】
納得に至るまでの過程（どのたとえ・途中式・言い換えが効いたか）を活かして、元のスライドデータをよりわかりやすく作り直してください。
※1枚のスライドの情報量が多すぎないように、要点を絞ってスッキリ構造化してください。
※数式は LaTeX 記法（$...$ / $$...$$）を使い、JSON内のバックスラッシュは二重エスケープ（\\\\frac, \\\\sin 等）してください。

【タスク2: 今後のスライド方針のノウハウを抽出する】
今回のつまずきと納得の過程から、今後の別単元・別授業のスライド自動生成でも活かせる汎用的な「スライド作成ノウハウ（ルール）」を1〜2文で抽出してください。

【対象スライド情報】
- 単元: ${params.subject} ${params.deckTitle}
- スライド種別: ${params.targetKind}
- スライド名: ${params.slideTitle}
- 元のスライドデータ(JSON):
${JSON.stringify(params.originalItem, null, 2)}

【生徒がわかりづらいと囲んだ部分】
${params.confusedExcerpt}

【生徒が納得するまでの対話履歴】
${dialogueText}

以下のJSON形式のみで返答してください:
{
  "improvedItem": ${schemaHint[params.targetKind]},
  "knowhow": {
    "studentQuestionSummary": "生徒が何につまずいたか（1文）",
    "effectiveExplanationSummary": "どんな説明・ステップで納得できたか（1文）",
    "guidelineRule": "今後のスライド作成時に必ず守るべき改善ノウハウ（具体的かつ簡潔に1〜2文）"
  }
}`;

  const raw = await callServerGemini(prompt, true);
  let improvedItem: Record<string, unknown> | null = null;
  let khRaw: Record<string, unknown> = {};

  const parsed = safeParseAiJson<{
    improvedItem?: Record<string, unknown>;
    knowhow?: Record<string, unknown>;
  }>(raw);
  if (parsed) {
    if (parsed.improvedItem && typeof parsed.improvedItem === 'object') {
      improvedItem = parsed.improvedItem;
    }
    if (parsed.knowhow && typeof parsed.knowhow === 'object') {
      khRaw = parsed.knowhow;
    }
  }

  const firstStudentQ =
    params.dialogue.find((m) => m.role === 'student')?.text ??
    params.confusedExcerpt;

  const knowhow: SlideKnowhow = {
    id: `kh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    roomId: params.roomId,
    subject: params.subject,
    chapter: params.chapter,
    deckTitle: params.deckTitle,
    slideTitle: params.slideTitle,
    confusedExcerpt: params.confusedExcerpt.slice(0, 200),
    studentQuestionSummary:
      String(khRaw.studentQuestionSummary || '').trim() ||
      firstStudentQ.slice(0, 120),
    effectiveExplanationSummary:
      String(khRaw.effectiveExplanationSummary || '').trim() ||
      '途中式と理由を段階的に補足することで理解が深まった。',
    guidelineRule:
      String(khRaw.guidelineRule || '').trim() ||
      '式変形や公式の適用理由を省略せず、具体例や図的イメージを添えて説明する。',
    createdAtMs: Date.now(),
  };

  return { improvedItem, knowhow };
}
