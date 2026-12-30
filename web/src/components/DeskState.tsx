export function DeskState({
  kicker,
  title,
  detail,
  nextStep,
}: {
  kicker: string;
  title: string;
  detail: string;
  nextStep: string;
}) {
  return (
    <section className="empty-panel" aria-labelledby="desk-state-heading">
      <p className="kicker">{kicker}</p>
      <h2 id="desk-state-heading">{title}</h2>
      <p className="empty-copy">{detail}</p>
      <p className="empty-copy">{nextStep}</p>
    </section>
  );
}
