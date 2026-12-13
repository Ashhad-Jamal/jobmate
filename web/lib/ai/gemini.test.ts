import { beforeEach, describe, expect, it, vi } from "vitest";

import { GeminiProvider } from "./gemini";
import { AiError } from "./provider";

const geminiReply = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const modelOf = (url: unknown) => String(url).split("/models/")[1].split(":")[0];

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GeminiProvider", () => {
  it("calls the Gemini API with the key in a header and asks for JSON", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => geminiReply('{"ok":true}'));
    const ai = new GeminiProvider("test-key", ["gemini-flash-lite-latest"], fetchImpl);

    const result = await ai.generateJson({ system: "rules", prompt: "question" });

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
    );
    expect(String(url)).not.toContain("test-key"); // key never in the URL, so it can't leak into logs
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-key");
    const body = JSON.parse(String(init?.body));
    expect(body.systemInstruction.parts[0].text).toBe("rules");
    expect(body.contents[0].parts[0].text).toBe("question");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("only calls the first model when it answers", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => geminiReply('{"ok":true}'));
    await new GeminiProvider("k", ["main", "backup"], fetchImpl).generateJson({ system: "", prompt: "" });
    expect(fetchImpl.mock.calls.map(([url]) => modelOf(url))).toEqual(["main"]);
  });

  it("switches to the backup model when the first is overloaded (503)", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("high demand", { status: 503 }))
      .mockResolvedValueOnce(geminiReply('{"score":80}'));
    const ai = new GeminiProvider("k", ["main", "backup"], fetchImpl);

    await expect(ai.generateJson({ system: "", prompt: "" })).resolves.toEqual({ score: 80 });
    expect(fetchImpl.mock.calls.map(([url]) => modelOf(url))).toEqual(["main", "backup"]);
  });

  it("switches to the backup model when the first one's free quota is used up (429)", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("quota", { status: 429 }))
      .mockResolvedValueOnce(geminiReply('{"score":70}'));
    const ai = new GeminiProvider("k", ["main", "backup"], fetchImpl);
    await expect(ai.generateJson({ system: "", prompt: "" })).resolves.toEqual({ score: 70 });
  });

  it("switches to the backup model when the first one times out", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"))
      .mockResolvedValueOnce(geminiReply('{"score":60}'));
    const ai = new GeminiProvider("k", ["main", "backup"], fetchImpl);
    await expect(ai.generateJson({ system: "", prompt: "" })).resolves.toEqual({ score: 60 });
  });

  it("gives a friendly message when every model is overloaded", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("high demand", { status: 503 }));
    const ai = new GeminiProvider("k", ["main", "backup"], fetchImpl);
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("overloaded");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("explains the free-tier limit when every model's quota is used up", async () => {
    const ai = new GeminiProvider("k", ["m"], async () => new Response("quota", { status: 429 }));
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("free tier limit");
  });

  it("reports a timeout or network failure", async () => {
    const ai = new GeminiProvider("k", ["m"], async () => {
      throw new TypeError("fetch failed");
    });
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("took too long");
  });

  it("doesn't try the backup for other errors (e.g. a bad request)", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("bad", { status: 400 }));
    const ai = new GeminiProvider("k", ["main", "backup"], fetchImpl);
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow(AiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("handles a blocked or empty answer", async () => {
    const blocked = new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 });
    const ai = new GeminiProvider("k", ["m"], async () => blocked);
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("SAFETY");
  });

  it("rejects an answer that isn't JSON", async () => {
    const ai = new GeminiProvider("k", ["m"], async () => geminiReply("Sure! Here is your answer"));
    await expect(ai.generateJson({ system: "", prompt: "" })).rejects.toThrow("unexpected answer");
  });
});
