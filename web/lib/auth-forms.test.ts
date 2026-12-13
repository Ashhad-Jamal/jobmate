import { describe, expect, it } from "vitest";

import { authErrorMessage, checkEmail, checkNewPassword, normalizeEmail, safeNextPath } from "./auth-forms";

describe("normalizeEmail", () => {
  it("trims and lowercases, so Ali@Gmail.com and ali@gmail.com are one account", () => {
    expect(normalizeEmail("  Ali@Gmail.COM ")).toBe("ali@gmail.com");
    expect(normalizeEmail(null)).toBe("");
  });
});

describe("checkEmail", () => {
  it("accepts a normal address", () => {
    expect(checkEmail("ali@gmail.com")).toBeNull();
  });
  it.each(["", "ali", "ali@gmail", "ali @gmail.com", `${"a".repeat(250)}@x.com`])("rejects %j", (email) => {
    expect(checkEmail(email)).toEqual(expect.any(String));
  });
});

describe("checkNewPassword", () => {
  it("accepts a password with 8+ characters, a letter and a number", () => {
    expect(checkNewPassword("lahore2026")).toBeNull();
    expect(checkNewPassword("lahore2026", "lahore2026")).toBeNull();
  });
  it("rejects short, too long, letters-only and numbers-only passwords", () => {
    expect(checkNewPassword("abc12")).toMatch(/at least 8/);
    expect(checkNewPassword(`a1${"x".repeat(80)}`)).toMatch(/longer than 72/);
    expect(checkNewPassword("password")).toMatch(/letter and one number/);
    expect(checkNewPassword("12345678")).toMatch(/letter and one number/);
  });
  it("checks that both passwords match", () => {
    expect(checkNewPassword("lahore2026", "lahore2027")).toMatch(/don't match/);
  });
});

describe("authErrorMessage", () => {
  it("explains common Supabase errors in plain words", () => {
    expect(authErrorMessage("invalid_credentials")).toBe("Wrong email or password.");
    expect(authErrorMessage("email_not_confirmed")).toMatch(/confirm your email/);
    expect(authErrorMessage("user_already_exists")).toMatch(/already exists/);
    expect(authErrorMessage("over_email_send_rate_limit")).toMatch(/Too many/);
  });
  it("never shows raw technical errors", () => {
    expect(authErrorMessage("unexpected_failure")).toBe("Something went wrong. Please try again.");
    expect(authErrorMessage(undefined)).toBe("Something went wrong. Please try again.");
  });
});

describe("safeNextPath", () => {
  it("only allows our own pages after an email link", () => {
    expect(safeNextPath("/reset-password")).toBe("/reset-password");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});
