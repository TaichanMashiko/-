import { GoogleGenAI } from '@google/genai';

interface VercelReq {
  method?: string;
  body?: {
    prompt?: string;
    jsonMode?: boolean;
    model?: string;
  };
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();

  if (!apiKey) {
    res.status(500).json({
      error: 'サーバー側に GEMINI_API_KEY が設定されていません。',
    });
    return;
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
  const jsonMode = Boolean(req.body?.jsonMode);
  const model =
    typeof req.body?.model === 'string' && req.body.model.trim()
      ? req.body.model.trim()
      : DEFAULT_MODEL;

  if (!prompt.trim()) {
    res.status(400).json({ error: 'prompt is required' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: jsonMode ? { responseMimeType: 'application/json' } : undefined,
    });
    res.status(200).json({ text: (response.text ?? '').trim() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: message });
  }
}
