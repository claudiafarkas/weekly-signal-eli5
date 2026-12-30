"use client";

import { useMemo, useState } from "react";

type GraphNode = {
  id: string;
  kind: string;
  label: string;
};

type GraphEdge = {
  id: string;
  relation: string;
  from: string;
  to: string;
};

const KIND_ORDER = ["pipeline_run", "newsletter_edition", "article", "brief", "concept", "draft"];
const KIND_LABEL: Record<string, string> = {
  pipeline_run: "Run",
  newsletter_edition: "Edition",
  article: "Article",
  brief: "Brief",
  concept: "Concept",
  draft: "Draft",
};

export function GraphView({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const [active, setActive] = useState<string | null>(null);
  const columns = KIND_ORDER.map((kind) => nodes.filter((node) => node.kind === kind)).filter(
    (column) => column.length > 0,
  );
  const leftPad = 230;
  const rightPad = 250;
  const width = Math.max(1180, columns.length * 380);
  const rowGap = 78;
  const height = Math.max(420, Math.max(...columns.map((column) => column.length), 1) * rowGap + 88);
  const positions = new Map<string, { x: number; y: number; column: number }>();

  columns.forEach((column, columnIndex) => {
    const x = leftPad + columnIndex * ((width - leftPad - rightPad) / Math.max(columns.length - 1, 1));
    column.forEach((node, rowIndex) => {
      positions.set(node.id, { x, y: 56 + rowIndex * rowGap, column: columnIndex });
    });
  });

  const connected = useMemo(() => {
    if (!active) {
      return new Set<string>();
    }
    const neighbors = new Map<string, string[]>();
    for (const edge of edges) {
      neighbors.set(edge.from, [...(neighbors.get(edge.from) ?? []), edge.to]);
      neighbors.set(edge.to, [...(neighbors.get(edge.to) ?? []), edge.from]);
    }
    const ids = new Set<string>([active]);
    const firstHop = neighbors.get(active) ?? [];
    for (const next of firstHop) {
      ids.add(next);
      for (const second of neighbors.get(next) ?? []) {
        ids.add(second);
      }
    }
    return ids;
  }, [active, edges]);

  const kinds = KIND_ORDER.filter((kind) => nodes.some((node) => node.kind === kind));
  const lastColumn = Math.max(columns.length - 1, 0);

  return (
    <div className="graph-frame">
      <ul className="graph-legend">
        {kinds.map((kind) => (
          <li key={kind}>
            <span className={`graph-swatch graph-swatch-${kind}`} /> {KIND_LABEL[kind] ?? kind}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Stored relationship graph">
        {edges.map((edge) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) {
            return null;
          }
          const lit = !active || (connected.has(edge.from) && connected.has(edge.to));
          return (
            <line
              key={edge.id}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={lit ? "rgba(17,17,20,0.45)" : "rgba(17,17,20,0.12)"}
              strokeWidth={lit && active ? 2.2 : 1.5}
            />
          );
        })}
        {nodes.map((node) => {
          const point = positions.get(node.id);
          if (!point) {
            return null;
          }
          const lit = !active || connected.has(node.id);
          const leftSide = point.column === 0;
          const rightSide = point.column === lastColumn && lastColumn > 0;
          const labelX = leftSide ? -16 : rightSide ? 16 : 0;
          const labelY = leftSide || rightSide ? 4 : 28;
          const anchor = leftSide ? "end" : rightSide ? "start" : "middle";
          return (
            <g
              key={node.id}
              transform={`translate(${point.x} ${point.y})`}
              tabIndex={0}
              role="button"
              aria-label={node.label}
              onClick={() => setActive((current) => (current === node.id ? null : node.id))}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setActive((current) => (current === node.id ? null : node.id));
                }
              }}
            >
              <title>{node.label}</title>
              <circle
                r="9"
                fill={node.kind === "newsletter_edition" ? "#111114" : "#ffffff"}
                stroke="#111114"
                opacity={lit ? 1 : 0.28}
              />
              <text
                x={labelX}
                y={labelY}
                textAnchor={anchor}
                fontSize="11"
                fill="#111114"
                opacity={lit ? 1 : 0.35}
              >
                {truncate(node.label, leftSide || rightSide ? 34 : 28)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function truncate(value: string, size: number): string {
  return value.length > size ? `${value.slice(0, size - 1)}…` : value;
}
