import { describe, expect, it, vi } from "vitest";

import {
  buildMimeMessage,
  emailFromIdToken,
  exchangeCode,
  getAccessToken,
  GMAIL_SEND_SCOPE,
  gmailConsentUrl,
  GmailError,
  googleOAuthConfig,
  safeFileName,
  safeReturnPath,
  sendGmail,
  validateDraft,
} from "./gmail-send";

const CONFIG = { clientId: "client-id", clientSecret: "client-secret" };
const BODY = "Dear Hiring Manager,\nI would like to apply for the React Developer role.\nAli";

function idToken(payload: object): string {
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
}

function jsonResponse(status: number, data: object) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function catchError(promise: Promise<unknown>): Promise<GmailError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GmailError);
  return error as GmailError;
}

/** Reads a built email back: headers, text part and attachment bytes. */
function parseMime(mime: string) {
  const boundary = /boundary="([^"]+)"/.exec(mime)![1];
  const [head, ...rest] = mime.split(`--${boundary}`);
  const parts = rest.slice(0, -1).map((part) => {
    const [headers, ...content] = part.trim().split("\r\n\r\n");
    return { headers, data: Buffer.from(content.join("").replace(/\r\n/g, ""), "base64") };
  });
  return { head, parts };
}

describe("googleOAuthConfig", () => {
  it("needs the client id, secret and encryption key", () => {
    expect(() => googleOAuthConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toThrow(GmailError);
    expect(googleOAuthConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", GMAIL_TOKEN_KEY: "k" })).toEqual({
      clientId: "a",
      clientSecret: "b",
    });
  });
});

describe("gmailConsentUrl", () => {
  it("asks only for send permission, with a refresh token", () => {
    const url = new URL(
      gmailConsentUrl(CONFIG, { redirectUri: "http://localhost:3000/auth/gmail/callback", state: "xyz", loginHint: "ali@gmail.com" }),
    );
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("scope")).toBe(`openid email ${GMAIL_SEND_SCOPE}`);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("login_hint")).toBe("ali@gmail.com");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/auth/gmail/callback");
  });
});

describe("exchangeCode", () => {
  const args = { code: "abc", redirectUri: "http://localhost:3000/auth/gmail/callback" };

  it("returns the refresh token and Gmail address", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, {
        refresh_token: "1//refresh",
        scope: `openid ${GMAIL_SEND_SCOPE} https://www.googleapis.com/auth/userinfo.email`,
        id_token: idToken({ email: "ali@gmail.com", email_verified: true }),
      }),
    );
    await expect(exchangeCode(CONFIG, args, fetchImpl)).resolves.toEqual({
      refreshToken: "1//refresh",
      email: "ali@gmail.com",
    });
    const body = new URLSearchParams(String(fetchImpl.mock.calls[0][1]?.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("abc");
  });

  it("refuses when the user unticked 'send email'", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, { refresh_token: "r", scope: "openid email", id_token: idToken({ email: "a@b.com" }) }),
    );
    expect((await catchError(exchangeCode(CONFIG, args, fetchImpl))).code).toBe("scope");
  });

  it("refuses without a refresh token", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, { scope: GMAIL_SEND_SCOPE, id_token: idToken({ email: "a@b.com" }) }),
    );
    await catchError(exchangeCode(CONFIG, args, fetchImpl));
  });

  it("reports a rejected code", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(400, { error: "invalid_grant" }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await catchError(exchangeCode(CONFIG, args, fetchImpl));
  });
});

describe("emailFromIdToken", () => {
  it("reads a verified email", () => {
    expect(emailFromIdToken(idToken({ email: "a@b.com", email_verified: true }))).toBe("a@b.com");
  });
  it("ignores unverified emails and junk", () => {
    expect(emailFromIdToken(idToken({ email: "a@b.com", email_verified: false }))).toBeNull();
    expect(emailFromIdToken("not-a-token")).toBeNull();
    expect(emailFromIdToken(undefined)).toBeNull();
  });
});

describe("getAccessToken", () => {
  it("returns a fresh access token", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { access_token: "ya29.token" }));
    await expect(getAccessToken(CONFIG, "1//refresh", fetchImpl)).resolves.toBe("ya29.token");
  });

  it("asks to reconnect when Google access was removed", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(400, { error: "invalid_grant" }));
    expect((await catchError(getAccessToken(CONFIG, "1//refresh", fetchImpl))).code).toBe("reconnect");
  });
});

describe("sendGmail", () => {
  it("uploads the raw email and returns the message id", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { id: "msg-1" }));
    await expect(sendGmail("ya29.token", "To: a@b.com\r\n\r\nhi", fetchImpl)).resolves.toBe("msg-1");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toContain("/upload/gmail/v1/users/me/messages/send?uploadType=media");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer ya29.token");
    expect(headers.get("Content-Type")).toBe("message/rfc822");
  });

  it.each([
    [401, "reconnect"],
    [403, "reconnect"],
    [429, "limit"],
    [400, "input"],
    [500, "other"],
  ])("maps HTTP %i to '%s'", async (status, code) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(status, { error: { message: "x" } }));
    expect((await catchError(sendGmail("t", "mime", fetchImpl))).code).toBe(code);
  });
});

describe("validateDraft", () => {
  it("cleans up the fields", () => {
    expect(validateDraft({ to: " hr@company.pk ", subject: "Application\r\nBcc: evil@x.com", body: ` ${BODY} ` })).toEqual({
      to: "hr@company.pk",
      subject: "Application Bcc: evil@x.com",
      body: BODY,
    });
  });

  it.each([
    ["", "enter the email"],
    ["not-an-email", "valid email"],
    ["a@b.com, c@d.com", "valid email"],
    ["a@b.com\r\nBcc: x@y.com", "valid email"],
  ])("rejects the address %j", (to, message) => {
    expect(() => validateDraft({ to, subject: "Hi", body: BODY })).toThrow(message);
  });

  it("rejects an empty subject or a too short / too long body", () => {
    expect(() => validateDraft({ to: "a@b.com", subject: "  ", body: BODY })).toThrow(/subject/);
    expect(() => validateDraft({ to: "a@b.com", subject: "Hi", body: "short" })).toThrow(/too short/);
    expect(() => validateDraft({ to: "a@b.com", subject: "Hi", body: "x".repeat(10_001) })).toThrow(/too long/);
  });
});

describe("safeFileName", () => {
  it("keeps normal names and always ends in .pdf", () => {
    expect(safeFileName("Ali Khan CV.pdf")).toBe("Ali Khan CV.pdf");
    expect(safeFileName("resume")).toBe("resume.pdf");
  });
  it("removes characters that could break the email header", () => {
    expect(safeFileName('cv".pdf\r\nX-Evil: 1')).not.toMatch(/["\r\n:]/);
    expect(safeFileName("علی.pdf")).toBe("___.pdf");
    expect(safeFileName(null)).toBe("CV.pdf");
  });
});

describe("buildMimeMessage", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...Array.from({ length: 300 }, (_, i) => i % 256)]);
  const mime = buildMimeMessage(
    { to: "hr@company.pk", subject: "Application: React Developer – Ali", body: BODY, attachment: { fileName: "Ali CV.pdf", content: pdf } },
    "BOUNDARY",
  );
  const { head, parts } = parseMime(mime);

  it("has the right headers, with the subject safely encoded", () => {
    expect(head).toContain("To: hr@company.pk\r\n");
    const subject = /Subject: =\?UTF-8\?B\?([^?]+)\?=/.exec(head)![1];
    expect(Buffer.from(subject, "base64").toString("utf8")).toBe("Application: React Developer – Ali");
    expect(head).toContain('Content-Type: multipart/mixed; boundary="BOUNDARY"');
  });

  it("contains the email text", () => {
    expect(parts[0].headers).toContain("text/plain");
    expect(parts[0].data.toString("utf8")).toBe(BODY.replace(/\n/g, "\r\n"));
  });

  it("attaches the CV byte for byte", () => {
    expect(parts[1].headers).toContain('Content-Disposition: attachment; filename="Ali CV.pdf"');
    expect(parts[1].headers).toContain("application/pdf");
    expect(new Uint8Array(parts[1].data)).toEqual(pdf);
  });

  it("keeps lines short, as email requires", () => {
    expect(Math.max(...mime.split("\r\n").map((line) => line.length))).toBeLessThanOrEqual(998);
  });

  it("refuses an invalid address", () => {
    expect(() => buildMimeMessage({ to: "x", subject: "s", body: BODY, attachment: { fileName: "a", content: pdf } })).toThrow(
      GmailError,
    );
  });
});

describe("safeReturnPath", () => {
  it("allows only our own pages", () => {
    expect(safeReturnPath("/applications/42")).toBe("/applications/42");
    expect(safeReturnPath("/dashboard")).toBe("/dashboard");
    expect(safeReturnPath("https://evil.com")).toBe("/dashboard");
    expect(safeReturnPath("//evil.com")).toBe("/dashboard");
    expect(safeReturnPath("/applications/42?x=1")).toBe("/dashboard");
    expect(safeReturnPath(null)).toBe("/dashboard");
  });
});
