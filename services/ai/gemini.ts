import { GoogleGenerativeAI } from "@google/generative-ai";
import AIUsage from "@/models/AIUsage";

const MODEL_CANDIDATES = [
  process.env.GEMINI_MODEL?.trim(),
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.5-flash-lite",
  "gemini-1.5-flash",
].filter((m): m is string => Boolean(m && m.length > 0));

let cachedClientKey = "";
let cachedClient: GoogleGenerativeAI | null = null;
let cachedWorkingModel: string | null = null;
let lastGeminiError: string | null = null;

function getRawApiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
}

function getClient(): GoogleGenerativeAI | null {
  const key = getRawApiKey();
  if (!key || key.length <= 10 || key === "your_gemini_api_key_here") {
    return null;
  }
  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }
  try {
    cachedClient = new GoogleGenerativeAI(key);
    cachedClientKey = key;
    return cachedClient;
  } catch (err) {
    console.warn("[Gemini API] Failed to initialize client:", err);
    return null;
  }
}

export function isGeminiConfigured(): boolean {
  return getClient() !== null;
}

export function getGeminiStatus() {
  return {
    configured: isGeminiConfigured(),
    activeModel: cachedWorkingModel || MODEL_CANDIDATES[0] || null,
    lastError: lastGeminiError,
  };
}

export async function callGemini(
  prompt: string,
  systemInstruction?: string,
  userId?: string,
  serviceType: "discussion" | "evaluation" | "coach" | "topic_generation" | "recording" = "discussion",
  temperature: number = 0.85
): Promise<string> {
  const genAI = getClient();
  if (!genAI) {
    return "";
  }

  const orderedModels = cachedWorkingModel
    ? [cachedWorkingModel, ...MODEL_CANDIDATES.filter((m) => m !== cachedWorkingModel)]
    : MODEL_CANDIDATES;

  for (const modelName of orderedModels) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        systemInstruction,
        generationConfig: {
          temperature,
          maxOutputTokens: 2048,
        },
      });

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      cachedWorkingModel = modelName;
      lastGeminiError = null;

      // Log AI Usage asynchronously if userId is provided
      if (userId) {
        try {
          await AIUsage.create({
            userId,
            serviceType,
            aiModel: modelName,
            tokenUsage: text.length / 4,
            requestCount: 1,
          });
        } catch {
          // Silently continue if usage logging fails
        }
      }

      return text;
    } catch (error: any) {
      const msg = error?.message || String(error);
      lastGeminiError = msg.slice(0, 140);
      console.warn(`[Gemini API Error - ${modelName}]:`, msg);

      // If API key itself is invalid/unauthorized, stop trying other models
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
        break;
      }
      // Otherwise try the next candidate model (e.g. 404 model not found / retired)
      if (cachedWorkingModel === modelName) {
        cachedWorkingModel = null;
      }
    }
  }

  return "";
}

export async function transcribeAudioWithGemini(
  base64Audio: string,
  mimeType: string = "audio/webm",
  userId?: string
): Promise<string> {
  const genAI = getClient();
  if (!genAI || !base64Audio) {
    return "";
  }

  const orderedModels = cachedWorkingModel
    ? [cachedWorkingModel, ...MODEL_CANDIDATES.filter((m) => m !== cachedWorkingModel)]
    : MODEL_CANDIDATES;

  for (const modelName of orderedModels) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent([
        {
          inlineData: {
            mimeType,
            data: base64Audio,
          },
        },
        {
          text: "Transcribe the exact spoken words from this audio clip in clean English. Return ONLY the transcript text with no commentary or quotes. If there is no speech, return an empty string.",
        },
      ]);

      const text = (await result.response).text().trim();
      cachedWorkingModel = modelName;
      lastGeminiError = null;

      if (userId) {
        try {
          await AIUsage.create({
            userId,
            serviceType: "recording",
            aiModel: modelName,
            tokenUsage: Math.max(20, text.length / 4),
            requestCount: 1,
          });
        } catch {
          // Silently continue
        }
      }

      return text;
    } catch (error: any) {
      const msg = error?.message || String(error);
      lastGeminiError = msg.slice(0, 140);
      console.warn(`[Gemini Audio STT Error - ${modelName}]:`, msg);
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
        break;
      }
      if (cachedWorkingModel === modelName) {
        cachedWorkingModel = null;
      }
    }
  }

  return "";
}

export async function callGeminiJSON<T>(
  prompt: string,
  systemInstruction?: string,
  userId?: string,
  serviceType: "discussion" | "evaluation" | "coach" | "topic_generation" | "recording" = "discussion",
  temperature: number = 0.8
): Promise<T | null> {
  const jsonPrompt = `${prompt}\n\nIMPORTANT: Respond with pure, valid JSON only. Do not wrap in markdown \`\`\`json code fences.`;
  const rawText = await callGemini(jsonPrompt, systemInstruction, userId, serviceType, temperature);

  if (!rawText) return null;

  try {
    const cleaned = rawText
      .replace(/^```json/im, "")
      .replace(/^```/im, "")
      .replace(/```$/im, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    console.warn("[Gemini JSON Parse Warning]: Failed to parse raw output:", rawText.slice(0, 200));
    return null;
  }
}
