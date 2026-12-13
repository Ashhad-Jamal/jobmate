import { describe, expect, it } from "vitest";

import { cleanText, extractEmail, htmlToText } from "./job-text";

describe("extractEmail", () => {
  it("finds the apply email in a local job ad", () => {
    expect(extractEmail("Send your CV to HR@Company.pk. Last date 20 Dec")).toBe("hr@company.pk");
  });

  it("skips no-reply addresses", () => {
    expect(extractEmail("From noreply@jobs.com - apply at careers@abc.com")).toBe("careers@abc.com");
  });

  it("returns null when there is no email", () => {
    expect(extractEmail("Apply on our website")).toBeNull();
  });
});

describe("cleanText", () => {
  it("collapses spaces and blank lines", () => {
    expect(cleanText("  React   Developer \r\n\r\n\r\n\r\n Lahore\t\tOffice ")).toBe("React Developer\n\nLahore Office");
  });

  it("cuts very long text", () => {
    expect(cleanText("a".repeat(50), 10)).toHaveLength(10);
  });
});

describe("htmlToText", () => {
  it("keeps readable text and line breaks", () => {
    const html = "<h1>Accountant</h1><p>Karachi&nbsp;office</p><ul><li>ACCA</li><li>Excel &amp; SAP</li></ul>";
    expect(htmlToText(html)).toBe("Accountant\nKarachi office\nACCA\nExcel & SAP");
  });

  it("drops scripts, styles and navigation", () => {
    const html = "<nav>Home | Jobs</nav><script>alert(1)</script><style>p{}</style><p>Real job</p>";
    expect(htmlToText(html)).toBe("Real job");
  });

  it("decodes numeric entities", () => {
    expect(htmlToText("<p>Caf&#233; &#x2014; Lahore</p>")).toBe("Café — Lahore");
  });
});
