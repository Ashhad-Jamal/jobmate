import { GeminiProvider } from "./gemini";
import { AiError, type AiProvider } from "./provider";

export { AiError, type AiProvider } from "./provider";

// Flash-Lite: in Dec 2026 tests it answered in ~2 s, while gemini-flash-latest took 35-57 s
// and often returned "high demand" errors, with nearly the same match scores.
// If the first model is overloaded, the backup (separate capacity) is tried.
const DEFAULT_MODEL = "gemini-flash-lite-latest";
const BACKUP_MODELS = ["gemini-3.1-flash-lite"];

// To add OpenAI later: write an OpenAiProvider implementing AiProvider and
// return it here when AI_PROVIDER=openai. Nothing else in the app changes.
export function getAiProvider(): AiProvider {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiError("AI is not configured on the server (missing GEMINI_API_KEY).");
  }
  const primary = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const models = [primary, ...BACKUP_MODELS.filter((model) => model !== primary)];
  return new GeminiProvider(apiKey, models);
}
