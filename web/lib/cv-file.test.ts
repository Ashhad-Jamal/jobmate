import { describe, expect, it } from "vitest";

import { cvDownloadName } from "./cv-file";

describe("cvDownloadName", () => {
  it("keeps normal names and always ends in .pdf", () => {
    expect(cvDownloadName("Ashhad Jamal CV.pdf")).toBe("Ashhad Jamal CV.pdf");
    expect(cvDownloadName("resume")).toBe("resume.pdf");
    expect(cvDownloadName(null)).toBe("CV.pdf");
  });

  it("removes characters that could break the download header", () => {
    expect(cvDownloadName('cv".pdf\r\nSet-Cookie: x')).not.toMatch(/["\r\n:]/);
  });
});
