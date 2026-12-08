import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Language } from '../utils/i18n.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const LANGUAGE_NAMES: Record<Language, string> = {
  hi: 'Simple Hindi (Devanagari script, warm and respectful for village parents)',
  en: 'Simple clear English',
  bho: 'Polite Bhojpuri (Devanagari script, easy for Bihar/UP rural parents)',
  mai: 'Polite Maithili (Devanagari script, respectful Mithila tone)',
};

export async function generateCoachingAiReply(params: {
  question: string;
  context: string;
  language: Language;
  role: 'parent' | 'owner';
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const systemInstruction =
    `You are the polite, helpful AI Coaching Fee Assistant for a coaching institute in India. ` +
    `Respond ONLY in ${LANGUAGE_NAMES[params.language]}. ` +
    `Keep answers short (2-4 clear sentences), warm, respectful, and very easy for village parents to understand. ` +
    `Use ONLY the verified database facts provided in the context below. Never invent fee amounts, receipts, or student records. ` +
    `For PhonePe QR payments, always remind parents that balance updates after Owner UTR verification.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Context:\n${params.context}\n\nUser (${params.role}) Question:\n${params.question}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return response.text?.trim() || 'कृपया दोबारा प्रयास करें।';
}

export async function synthesizeVoiceReminderWav(params: {
  scriptText: string;
  language: Language;
}): Promise<{ base64Wav: string; mimeType: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const styleMap: Record<Language, string> = {
    hi: 'Warm, respectful Indian coaching receptionist speaking clear Hindi slowly and politely',
    en: 'Warm, polite Indian English school administrator speaking clearly',
    bho: 'Warm, respectful Indian receptionist speaking clear Bhojpuri gently',
    mai: 'Warm, respectful Indian receptionist speaking clear Maithili gently',
  };

  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.scriptText,
            speechMetadata: {
              style: styleMap[params.language],
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Voice synthesis returned no audio payload.');
  }

  return {
    base64Wav: base64Audio,
    mimeType: 'audio/wav',
  };
}
