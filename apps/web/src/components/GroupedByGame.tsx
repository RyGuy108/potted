"use client";

import { Fragment, type ReactNode, useState } from "react";

export interface LedgerRow {
  key: string;
  /** The game it belongs to, for the filter. */
  game: string;
  /** The row itself, rendered on the server. */
  node: ReactNode;
}

export interface GameGroup {
  /** The chip's name, shown with its count. */
  label: string;
  count: number;
  /** The cards for this group, rendered on the server. */
  node: ReactNode;
}

/** Rows shown before "Show all". */
const FIRST = 8;

/**
 * A long list split by game, picked with a row of chips. Given `rows`, it is
 * a ledger: the latest few, then "Show all". Given `all` and `groups`, each
 * chip shows that group's own block of cards.
 */
export function GroupedByGame(props: { rows: LedgerRow[] } | { all: ReactNode; groups: GameGroup[] }) {
  return "rows" in props ? <Ledger rows={props.rows} /> : <Groups all={props.all} groups={props.groups} />;
}

function Groups({ all, groups }: { all: ReactNode; groups: GameGroup[] }) {
  const [active, setActive] = useState(0);
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  const labels = [`All · ${total}`, ...groups.map((g) => `${g.label} · ${g.count}`)];
  return (
    <div className="grouped">
      {groups.length > 1 && (
        <div className="ledger-filter" role="group" aria-label="Show one game">
          {labels.map((label, i) => (
            <button key={label} type="button" className={`tab${active === i ? " tab-on" : ""}`} aria-pressed={active === i} onClick={() => setActive(i)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite">{active === 0 ? all : groups[active - 1]?.node}</div>
    </div>
  );
}

function Ledger({ rows }: { rows: LedgerRow[] }) {
  const [game, setGame] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const games = [...new Set(rows.map((r) => r.game))];
  const shown = game ? rows.filter((r) => r.game === game) : rows;
  const visible = all ? shown : shown.slice(0, FIRST);
  return (
    <div className="grouped">
      {games.length > 1 && (
        <div className="ledger-filter" role="group" aria-label="Show one game">
          <button type="button" className={`tab${game === null ? " tab-on" : ""}`} aria-pressed={game === null} onClick={() => setGame(null)}>
            All · {rows.length}
          </button>
          {games.map((g) => (
            <button key={g} type="button" className={`tab${game === g ? " tab-on" : ""}`} aria-pressed={game === g} onClick={() => setGame(g)}>
              {g} · {rows.filter((r) => r.game === g).length}
            </button>
          ))}
        </div>
      )}
      <div className="ledger" aria-live="polite">
        {visible.map((r) => (
          <Fragment key={r.key}>{r.node}</Fragment>
        ))}
      </div>
      {shown.length > visible.length && (
        <button type="button" className="btn btn-ghost ledger-more" onClick={() => setAll(true)}>
          Show all {shown.length}
        </button>
      )}
    </div>
  );
}
