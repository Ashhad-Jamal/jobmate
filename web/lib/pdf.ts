import { extractText, getDocumentProxy } from "unpdf";

import { cleanText } from "./job-text";

export const MAX_CV_BYTES = 4 * 1024 * 1024; // Vercel rejects request bodies over 4.5 MB
const MAX_CV_TEXT = 15_000;
const MIN_CV_TEXT = 150;

export class CvError extends Error {}

/** Read the text out of a CV PDF. Throws CvError with a message for the user. */
export async function extractCvText(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_CV_BYTES) {
    throw new CvError("Your CV is larger than 4 MB. Please upload a smaller PDF.");
  }
  if (!isPdf(bytes)) {
    throw new CvError("Please upload your CV as a PDF file.");
  }

  let text: string;
  try {
    // Give the PDF reader its own copy: it takes over (detaches) the memory it's given,
    // and the caller still needs the original bytes to upload the file.
    const pdf = await getDocumentProxy(bytes.slice());
    ({ text } = await extractText(pdf, { mergePages: true }));
  } catch {
    throw new CvError("We couldn't read this PDF. Try exporting it again from Word or Google Docs.");
  }

  const cleaned = cleanText(text, MAX_CV_TEXT);
  if (cleaned.length < MIN_CV_TEXT) {
    throw new CvError(
      "We couldn't find text in this PDF. It may be a scanned image; please upload a PDF made from Word or Google Docs.",
    );
  }
  return cleaned;
}

function isPdf(bytes: Uint8Array): boolean {
  // Every PDF file starts with "%PDF-"
  return new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
}
