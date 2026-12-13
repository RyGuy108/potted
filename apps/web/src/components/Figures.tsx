import type { ReactNode } from "react";
import "./Desk.css";

export interface Figure {
  /** What the number is, printed as a field label above it. */
  label: string;
  value: ReactNode;
  /** One quiet line under the number. */
  note?: ReactNode;
}

/**
 * A page's headline numbers as one ruled strip of printed figures, read
 * left to right. Numbers are printed as they are; they don't count up.
 */
export function Figures({ items, label }: { items: Figure[]; label: string }) {
  return (
    <dl className="figures" aria-label={label}>
      {items.map((f) => (
        <div key={f.label} className="figure">
          <dt className="label">{f.label}</dt>
          <dd className="amt figure-value">{f.value}</dd>
          {f.note && <dd className="figure-note">{f.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
