import Link from "next/link";
import type { ReactNode } from "react";

export interface RankEntry {
  id: string;
  name: string;
  /** Where the name links, if anywhere. */
  href?: string;
  /** Under the name, like a level or a game. */
  sub?: string;
  /** The number the list is ranked by. */
  value: ReactNode;
  /** Detail lines, joined into one quiet line under the name. */
  lines: string[];
  me?: boolean;
}

/**
 * A ranking as a ruled list: place, name, the number it is ranked by, and
 * one quiet line of detail. Your own row is marked.
 */
export function RankList({ entries, label }: { entries: (RankEntry & { rank: number })[]; label: string }) {
  return (
    <ol className="rank-list" aria-label={label}>
      {entries.map((e) => (
        <li key={e.id} className={e.me ? "me" : undefined} value={e.rank}>
          <span className="rank-no">{e.rank}</span>
          <span className="rank-who">
            <span className="rank-name">{e.href ? <Link href={e.href}>{e.name}</Link> : e.name}</span>
            {(e.sub || e.lines.length > 0) && <span className="rank-line">{[e.sub, ...e.lines].filter(Boolean).join(" · ")}</span>}
          </span>
          <span className="amt rank-value">{e.value}</span>
        </li>
      ))}
    </ol>
  );
}
