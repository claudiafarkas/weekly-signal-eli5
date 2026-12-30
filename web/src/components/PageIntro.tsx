export function PageIntro({
  kicker,
  title,
  blurb,
}: {
  kicker: string;
  title: string;
  blurb: string;
}) {
  return (
    <header className="page-intro">
      <p className="kicker">{kicker}</p>
      <h1>{title}</h1>
      <p className="promise">{blurb}</p>
    </header>
  );
}
