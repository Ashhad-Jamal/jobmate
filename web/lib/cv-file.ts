/** The CV's download name: the original file name, made safe for an HTTP header. */
export function cvDownloadName(original: string | null | undefined): string {
  const base = (original ?? "")
    .replace(/\.pdf$/i, "")
    .replace(/[^\w\-. ()]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "CV"}.pdf`;
}
