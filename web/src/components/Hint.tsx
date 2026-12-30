export function Hint({
  label,
  hint,
}: {
  label: string;
  hint: string;
}) {
  return (
    <span className="hint" tabIndex={0}>
      {label}
      <span className="hint-bubble" role="tooltip">
        {hint}
      </span>
    </span>
  );
}
