import { describe, expect, it } from "vitest";

import { CvError, extractCvText, MAX_CV_BYTES } from "./pdf";

/** Build a small, valid one-page PDF containing the given lines of text. */
function makePdf(lines: string[]): Uint8Array {
  const escape = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = `BT /F1 11 Tf 50 750 Td 14 TL ${lines.map((l) => `(${escape(l)}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const CV_LINES = [
  "Ali Khan - Frontend Developer",
  "Lahore, Pakistan | ali.khan@email.com | 0300-1234567",
  "Experience: Systems Ltd (2023-2025), built React dashboards for banking clients.",
  "Skills: React, TypeScript, Next.js, Git, REST APIs, Tailwind CSS.",
  "Education: BS Computer Science, University of the Punjab, 2023.",
];

describe("extractCvText", () => {
  it("reads the text of a CV PDF", async () => {
    const text = await extractCvText(makePdf(CV_LINES));
    expect(text).toContain("Ali Khan - Frontend Developer");
    expect(text).toContain("Skills: React, TypeScript");
  });

  it("leaves the original bytes usable, so the file can still be uploaded", async () => {
    const bytes = makePdf(CV_LINES);
    const size = bytes.byteLength;
    await extractCvText(bytes);
    expect(bytes.byteLength).toBe(size);
    expect(() => bytes.slice(0, 5)).not.toThrow();
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("rejects files that aren't PDFs", async () => {
    await expect(extractCvText(new TextEncoder().encode("Hello, I am a Word file"))).rejects.toThrow("as a PDF");
  });

  it("rejects a PDF with almost no text (e.g. a scanned image)", async () => {
    await expect(extractCvText(makePdf(["Ali"]))).rejects.toThrow("scanned image");
  });

  it("rejects files over 4 MB", async () => {
    await expect(extractCvText(new Uint8Array(MAX_CV_BYTES + 1))).rejects.toThrow(CvError);
  });

  it("rejects a broken PDF with a friendly message", async () => {
    await expect(extractCvText(new TextEncoder().encode("%PDF-1.4 garbage"))).rejects.toThrow(CvError);
  });
});
