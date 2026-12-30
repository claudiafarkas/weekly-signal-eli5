export type StatusTone = "outline" | "filled" | "error";

export function StatusPill({
  label,
  tone = "outline",
}: {
  label: string;
  tone?: StatusTone;
}) {
  return <span className={`status-pill status-pill-${tone}`}>{label}</span>;
}

export function articleStatusLabel(article: {
  importance: number | null;
  relevance: number | null;
  learning: number | null;
  verdict: string | null;
  inStudio?: boolean;
  sent?: boolean;
}): { label: string; tone: StatusTone } {
  if (article.sent) {
    return { label: "Sent", tone: "filled" };
  }
  if (article.inStudio) {
    return { label: "In studio", tone: "filled" };
  }
  if (article.verdict === "keep") {
    return { label: "Kept", tone: "filled" };
  }
  if (article.importance !== null || article.relevance !== null || article.learning !== null) {
    return { label: "Scored", tone: "outline" };
  }
  return { label: "Unscored", tone: "outline" };
}
