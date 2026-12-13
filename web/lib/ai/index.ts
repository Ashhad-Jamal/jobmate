import { GeminiProvider } from "./gemini";
import { AiError, type AiProvider } from "./provider";

export { AiError, type AiProvider } from "./provider";

// To add OpenAI later: write an OpenAiProvider implementing AiProvider and
// return it here when AI_PROVIDER=openai. Nothing else in the app changes.
export function getAiProvider(): AiProvider {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiError("AI is not configured on the server (missing GEMINI_API_KEY).");
  }
  return new GeminiProvider(apiKey, process.env.GEMINI_MODEL || "gemini-flash-latest");
}
