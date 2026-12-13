// Encrypts secrets (the Google refresh token) before they go into the database.
// AES-256-GCM: the ciphertext can't be read without the key, and any change to
// it is detected. The user id is bound in as "additional data", so an encrypted
// token copied into another user's row won't decrypt.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

function readKey(rawKey: string | undefined): Buffer {
  if (!rawKey) throw new Error("GMAIL_TOKEN_KEY is not set.");
  const key = Buffer.from(rawKey, "base64");
  if (key.length !== 32) throw new Error("GMAIL_TOKEN_KEY must be 32 random bytes, base64-encoded.");
  return key;
}

export function encryptSecret(plain: string, userId: string, rawKey = process.env.GMAIL_TOKEN_KEY): string {
  const key = readKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(userId, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext].map((part) =>
    typeof part === "string" ? part : part.toString("base64url"),
  ).join(".");
}

/** Throws if the value was changed, belongs to another user, or the key is wrong. */
export function decryptSecret(sealed: string, userId: string, rawKey = process.env.GMAIL_TOKEN_KEY): string {
  const key = readKey(rawKey);
  const [version, iv, tag, ciphertext] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("Unknown encrypted value format.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(userId, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
