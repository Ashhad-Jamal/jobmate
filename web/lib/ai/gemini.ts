import { AiError, type AiProvider, type JsonRequest } from "./provider";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 45_000;

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async generateJson({ system, prompt }: JsonRequest): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}/${encodeURIComponent(this.model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AiError("The AI service didn't respond. Please try again.");
    }

    if (response.status === 429) {
      throw new AiError("The AI is busy right now (free tier limit). Please try again in a minute.");
    }
    if (!response.ok) {
      // Log details for us; show the user a short message.
      console.error("Gemini error", response.status, (await response.text()).slice(0, 500));
      throw new AiError("The AI service returned an error. Please try again.");
    }

    const data = (await response.json()) as GeminiResponse;
    const candidate = data.candidates?.[0];
    const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    if (!text) {
      const reason = data.promptFeedback?.blockReason ?? candidate?.finishReason ?? "empty";
      throw new AiError(`The AI couldn't answer this request (${reason}).`);
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new AiError("The AI returned an unexpected answer. Please try again.");
    }
  }
}
