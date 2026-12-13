import { describe, expect, it, vi } from "vitest";

import { GeminiProvider } from "./gemini";
import { AiError } from "./provider";

const geminiReply = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("GeminiProvider", () => {
  it("calls the Gemini API with the key in a header and asks for JSON", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => geminiReply('{"ok":true}'));
    const ai = new GeminiProvider("test-key", "gemini-flash-latest", fetchImpl);

    const result = await ai.generateJson({ system: "rules", prompt: "question" });

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent");
    expect(String(url)).not.toContain("test-key"); // key never in the URL, so it can't leak into logs
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-key");
    const body = JSON.parse(String(init?.body));
    expect(body.systemInstruction.parts[0].text).toBe("rules");
    expect(body.contents[0].parts[0].text).toBe("question");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("explains the free-tier limit on HTTP 429", async () => {
    const ai = new GeminiProvider("k", "m", async () => new Response("quota", { status: 429 }));
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("free tier limit");
  });

  it("turns other API errors into a friendly AiError", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ai = new GeminiProvider("k", "m", async () => new Response("bad", { status: 500 }));
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow(AiError);
  });

  it("handles a blocked or empty answer", async () => {
    const blocked = new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 });
    const ai = new GeminiProvider("k", "m", async () => blocked);
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("SAFETY");
  });

  it("rejects an answer that isn't JSON", async () => {
    const ai = new GeminiProvider("k", "m", async () => geminiReply("Sure! Here is your answer"));
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("unexpected answer");
  });

  it("reports a network failure", async () => {
    const ai = new GeminiProvider("k", "m", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("didn't respond");
  });
});
