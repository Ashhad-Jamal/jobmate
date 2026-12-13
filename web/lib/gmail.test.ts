import { describe, expect, it } from "vitest";

import { gmailComposeUrl, mailtoUrl } from "./gmail";

const draft = {
  to: "hr@abc.pk",
  subject: "Application for React Developer - Ali Khan",
  body: "Dear Hiring Manager,\n\nI'm applying for the role & attaching my CV.\n\nAli",
};

describe("gmailComposeUrl", () => {
  it("opens Gmail compose with to, subject and body filled in", () => {
    const url = new URL(gmailComposeUrl(draft));
    expect(url.origin + url.pathname).toBe("https://mail.google.com/mail/");
    expect(url.searchParams.get("view")).toBe("cm");
    expect(url.searchParams.get("to")).toBe(draft.to);
    expect(url.searchParams.get("su")).toBe(draft.subject);
    expect(url.searchParams.get("body")).toBe(draft.body);
  });

  it("encodes spaces as %20, not +, so Gmail shows them correctly", () => {
    expect(gmailComposeUrl(draft)).not.toContain("+");
    expect(gmailComposeUrl(draft)).toContain("Dear%20Hiring%20Manager");
  });

  it("keeps & inside the body from breaking the link", () => {
    expect(new URL(gmailComposeUrl(draft)).searchParams.get("body")).toContain("role & attaching");
  });
});

describe("mailtoUrl", () => {
  it("builds a mailto link with encoded subject and body", () => {
    const url = mailtoUrl(draft);
    expect(url.startsWith("mailto:hr%40abc.pk?subject=Application%20for")).toBe(true);
    expect(decodeURIComponent(url.split("&body=")[1])).toBe(draft.body);
  });
});
