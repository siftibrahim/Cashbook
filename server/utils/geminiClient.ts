import { GoogleGenAI } from '@google/genai';

let cachedKey = '';
let cachedClient: GoogleGenAI | null = null;

/**
 * Shared server-side Gemini SDK client.
 * Reads GEMINI_API_KEY strictly from server environment variables.
 */
export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  if (cachedClient && cachedKey === apiKey) {
    return cachedClient;
  }
  cachedKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedClient;
}

export function isGeminiApiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}
