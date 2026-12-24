import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-2.5-flash";

const MODELS = [PRIMARY_MODEL, FALLBACK_MODEL].filter(
  (model, idx, arr) => Boolean(model) && arr.indexOf(model) === idx
);

const RETRYABLE_STATUS = new Set([429, 500, 503, 504]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const obj = err as { status?: unknown; code?: unknown };
  if (typeof obj.status === "number") return obj.status;
  if (typeof obj.code === "number") return obj.code;
  return undefined;
}

function isRetryableError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status !== undefined) {
    return RETRYABLE_STATUS.has(status);
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /\b(429|500|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand)\b/i.test(
    msg
  );
}

export async function generateStructuredJSON<T>(prompt: string): Promise<T> {
  let lastErr: unknown;

  for (const model of MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        const raw = (response.text || "").trim();
        if (!raw) {
          throw new Error(`Empty JSON response from model ${model}`);
        }

        const parsed = JSON.parse(raw) as T;
        console.log(
          `[aiClient] served by model=${model} (attempt=${attempt + 1})`
        );
        return parsed;
      } catch (err: unknown) {
        lastErr = err;

        if (!isRetryableError(err)) {
          // Non-transient error (e.g., 400/403/invalid JSON): fail fast
          throw err;
        }

        // Only sleep if another attempt remains for this model
        if (attempt === 0) {
          const status = getErrorStatus(err);
          const delayMs = 400 * 2 ** attempt + Math.random() * 300;
          console.warn(
            `[aiClient] model=${model} attempt=${attempt + 1} failed (${
              status ?? "transient"
            }). Retrying in ${Math.round(delayMs)}ms...`
          );
          await sleep(delayMs);
        }
      }
    }
  }

  throw lastErr ?? new Error("All AI models failed after retries.");
}