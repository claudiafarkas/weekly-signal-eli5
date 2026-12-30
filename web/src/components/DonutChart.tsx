type Slice = {
  label: string;
  value: number;
  tone: "ink" | "soft" | "muted";
};

export function DonutChart({
  title,
  percent,
  percentLabel,
  slices,
}: {
  title: string;
  percent: string;
  percentLabel: string;
  slices: Slice[];
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <section className="desk-card donut-card" aria-label={`${title}. ${percent} ${percentLabel}`}>
      <p className="kicker">{title}</p>
      <div className="donut-layout">
        <svg className="donut-svg" viewBox="0 0 120 120" role="img" aria-label={`${title}. ${percent} ${percentLabel}`}>
          <circle className="donut-track" cx="60" cy="60" r={radius} fill="none" strokeWidth="14" />
          {total > 0
            ? slices.map((slice) => {
                const length = (slice.value / total) * circumference;
                const circle = (
                  <circle
                    key={slice.label}
                    className={`donut-slice donut-slice-${slice.tone}`}
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    strokeWidth="14"
                    strokeDasharray={`${length} ${circumference - length}`}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 60 60)"
                  />
                );
                offset += length;
                return circle;
              })
            : null}
          <text className="donut-percent" x="60" y="58" textAnchor="middle" fontSize="20" fontWeight="700">
            {percent}
          </text>
          <text className="donut-percent-label" x="60" y="74" textAnchor="middle" fontSize="8">
            {percentLabel}
          </text>
        </svg>
        <ul className="donut-legend">
          {slices.map((slice) => (
            <li key={slice.label}>
              <span className={`donut-swatch donut-swatch-${slice.tone}`} />
              <span>
                {slice.label}
                <strong>
                  {slice.value}
                  {total > 0 ? ` · ${slicePercent(slice.value, total)}` : ""}
                </strong>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function slicePercent(value: number, total: number): string {
  const rate = Math.round((value / total) * 1000) / 10;
  return `${rate}%`;
}
