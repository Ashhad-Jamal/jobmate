import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret } from "./token-crypto";

const KEY = randomBytes(32).toString("base64");
const OTHER_KEY = randomBytes(32).toString("base64");
const ALI = "11111111-1111-1111-1111-111111111111";
const SARA = "22222222-2222-2222-2222-222222222222";

describe("token encryption", () => {
  it("decrypts what it encrypted", () => {
    const sealed = encryptSecret("1//refresh-token", ALI, KEY);
    expect(decryptSecret(sealed, ALI, KEY)).toBe("1//refresh-token");
  });

  it("doesn't store the token in readable form", () => {
    const sealed = encryptSecret("1//refresh-token", ALI, KEY);
    expect(sealed).not.toContain("refresh-token");
    expect(sealed.startsWith("v1.")).toBe(true);
  });

  it("gives a different result every time (random IV)", () => {
    expect(encryptSecret("same", ALI, KEY)).not.toBe(encryptSecret("same", ALI, KEY));
  });

  it("fails with the wrong key", () => {
    const sealed = encryptSecret("secret", ALI, KEY);
    expect(() => decryptSecret(sealed, ALI, OTHER_KEY)).toThrow();
  });

  it("fails if the token is copied to another user's row", () => {
    const sealed = encryptSecret("secret", ALI, KEY);
    expect(() => decryptSecret(sealed, SARA, KEY)).toThrow();
  });

  it("detects tampering", () => {
    const [v, iv, tag, data] = encryptSecret("secret", ALI, KEY).split(".");
    const flipped = Buffer.from(data, "base64url");
    flipped[0] ^= 1;
    expect(() => decryptSecret([v, iv, tag, flipped.toString("base64url")].join("."), ALI, KEY)).toThrow();
  });

  it("rejects a missing or short key", () => {
    expect(() => encryptSecret("x", ALI, undefined)).toThrow(/not set/);
    expect(() => encryptSecret("x", ALI, randomBytes(16).toString("base64"))).toThrow(/32/);
  });
});
