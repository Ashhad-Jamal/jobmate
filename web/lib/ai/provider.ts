// Any AI provider (Gemini today, OpenAI later) only has to do one thing:
// take instructions + a prompt and return a JSON value.

export type JsonRequest = {
  system: string;
  prompt: string;
};

export interface AiProvider {
  readonly name: string;
  generateJson(request: JsonRequest): Promise<unknown>;
}

/** An AI failure with a message that is safe to show to the user. */
export class AiError extends Error {}
