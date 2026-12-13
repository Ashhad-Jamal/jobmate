export function scoreTone(score: number): { label: string; className: string } {
  if (score >= 75) return { label: "Strong match", className: "bg-emerald-100 text-emerald-800" };
  if (score >= 50) return { label: "Partial match", className: "bg-amber-100 text-amber-800" };
  return { label: "Weak match", className: "bg-red-100 text-red-700" };
}

export function ScoreBadge({ score, size = "sm" }: { score: number | null; size?: "sm" | "lg" }) {
  if (score === null) return null;
  const { label, className } = scoreTone(score);
  if (size === "lg") {
    return (
      <div className={`flex flex-col items-center justify-center rounded-2xl px-5 py-3 ${className}`}>
        <span className="text-3xl font-bold">{score}%</span>
        <span className="text-xs font-semibold">{label}</span>
      </div>
    );
  }
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${className}`}>{score}%</span>;
}

export const STATUS_LABELS: Record<string, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  rejected: "Rejected",
  offer: "Offer",
};
