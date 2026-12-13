import { AiError, type AiProvider, type JsonRequest } from "./provider";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 20_000; // per model, so trying a backup model still finishes in time

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

type Attempt = { response: Response } | { failure: "timeout" };

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";

  /** `models` are tried in order: if one is overloaded, the next one is used. */
  constructor(
    private readonly apiKey: string,
    private readonly models: string[],
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async generateJson(request: JsonRequest): Promise<unknown> {
    let lastFailure: "timeout" | "overloaded" | "quota" = "overloaded";

    for (const model of this.models) {
      const attempt = await this.send(model, request);
      if ("failure" in attempt) {
        lastFailure = "timeout";
        continue;
      }
      const { response } = attempt;
      // 503 = "model is experiencing high demand", 429 = this model's free quota is used up.
      // Both are per model, so a different model can usually still answer.
      if (response.status === 503 || response.status === 429) {
        lastFailure = response.status === 503 ? "overloaded" : "quota";
        console.warn(`Gemini ${model} returned ${response.status}, trying the next model`);
        continue;
      }
      return this.readJson(response);
    }

    throw new AiError(
      {
        timeout: "The AI took too long to respond. Please try again.",
        overloaded: "The AI is overloaded right now. Please try again in a minute.",
        quota: "The AI is busy right now (free tier limit). Please try again in a minute.",
      }[lastFailure],
    );
  }

  private async readJson(response: Response): Promise<unknown> {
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

  private async send(model: string, { system, prompt }: JsonRequest): Promise<Attempt> {
    try {
      const response = await this.fetchImpl(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { response };
    } catch {
      return { failure: "timeout" };
    }
  }
}
