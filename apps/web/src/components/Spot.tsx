import type { ReactNode } from "react";
import "./Spot.css";

/**
 * Spot illustrations: small flat drawings in the counter palette, inked
 * like stickers. At most five on a page, and only where one helps a reader
 * see what a section is for. Colours come from classes in Spot.css so they
 * follow the tokens.
 */

const ART = {
  /** A sprout in a wooden pot. The garden, a planter, growth. */
  sprout: (
    <>
      <path className="li" d="M60 76 C58 62 62 52 60 40" fill="none" />
      <path className="l" d="M60 58 C48 58 40 50 38 40 C50 38 58 46 60 58 Z" />
      <path className="l" d="M60 48 C62 36 72 30 84 31 C82 43 72 50 60 48 Z" />
      <rect className="wl" x="34" y="72" width="52" height="10" rx="2" />
      <path className="w" d="M38 82 H82 L77 102 H43 Z" />
      <path className="t" d="M47 89 H73" fill="none" />
    </>
  ),
  /** A speech bubble with a coin: asking for a challenge. */
  ask: (
    <>
      <path className="c" d="M24 30 H88 a6 6 0 0 1 6 6 V70 a6 6 0 0 1 -6 6 H54 L38 90 V76 H24 a6 6 0 0 1 -6 -6 V36 a6 6 0 0 1 6 -6 Z" />
      <path className="ink" d="M34 46 H76 M34 58 H62" fill="none" />
      <circle className="a" cx="88" cy="80" r="15" />
      <path className="ink" d="M88 73 V87 M81 80 H95" fill="none" />
    </>
  ),
  /** A flag planted on a hill: the climber takes it on. */
  flag: (
    <>
      <path className="l" d="M14 100 C30 74 50 66 60 66 C72 66 92 76 106 100 Z" />
      <path className="line" d="M60 66 V22" fill="none" />
      <path className="t" d="M60 24 H92 L84 34 L92 44 H60 Z" />
      <circle className="a" cx="30" cy="34" r="7" />
    </>
  ),
  /** A jar of coins with a lock on the lid: money held in escrow. */
  jar: (
    <>
      <rect className="wl" x="36" y="24" width="48" height="12" rx="2" />
      <path className="glass" d="M38 36 H82 V94 a8 8 0 0 1 -8 8 H46 a8 8 0 0 1 -8 -8 Z" />
      <ellipse className="a" cx="52" cy="90" rx="10" ry="5" />
      <ellipse className="a" cx="68" cy="86" rx="10" ry="5" />
      <ellipse className="a" cx="58" cy="78" rx="10" ry="5" />
      <rect className="t" x="52" y="44" width="16" height="14" rx="2" />
      <path className="line" d="M55 44 V39 a5 5 0 0 1 10 0 V44" fill="none" />
    </>
  ),
  /** A trophy: a pot that paid out, the top of a ranking. */
  trophy: (
    <>
      <path className="line" d="M40 36 C24 36 24 58 44 58 M80 36 C96 36 96 58 76 58" fill="none" />
      <path className="a" d="M38 26 H82 V44 C82 60 72 68 60 68 C48 68 38 60 38 44 Z" />
      <rect className="a" x="54" y="68" width="12" height="12" />
      <rect className="w" x="42" y="80" width="36" height="16" rx="2" />
      <path className="t" d="M60 34 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1 Z" />
    </>
  ),
  /** A rubber stamp over a receipt: settling a pot. */
  stamp: (
    <>
      <path className="c" d="M22 60 H70 V102 L64 98 L58 102 L52 98 L46 102 L40 98 L34 102 L28 98 L22 102 Z" />
      <path className="ink" d="M30 72 H60 M30 82 H52" fill="none" />
      <rect className="w" x="66" y="18" width="16" height="26" rx="6" />
      <rect className="wl" x="58" y="42" width="32" height="8" rx="2" />
      <rect className="l" x="54" y="50" width="40" height="12" rx="2" />
    </>
  ),
  /** A microphone: the climber who streams. */
  mic: (
    <>
      <rect className="t" x="46" y="20" width="28" height="44" rx="14" />
      <path className="ink" d="M46 36 H56 M46 46 H56" fill="none" />
      <path className="line" d="M36 50 C36 66 46 76 60 76 C74 76 84 66 84 50 M60 76 V94" fill="none" />
      <rect className="w" x="42" y="94" width="36" height="8" rx="2" />
      <circle className="a" cx="94" cy="28" r="5" />
      <circle className="l" cx="24" cy="70" r="4" />
    </>
  ),
  /** A seed packet: the planter who backs pots. */
  seeds: (
    <>
      <path className="c" d="M34 20 H86 V100 H34 Z" />
      <path className="w" d="M34 20 H86 V36 H34 Z" />
      <path className="ink" d="M40 28 H80" fill="none" />
      <path className="l" d="M60 84 C50 80 46 70 48 60 C58 62 62 72 60 84 Z" />
      <path className="l" d="M60 78 C62 68 70 62 78 64 C76 72 70 78 60 78 Z" />
      <ellipse className="a" cx="94" cy="92" rx="6" ry="9" transform="rotate(30 94 92)" />
    </>
  ),
  /** A magnifying glass over a clip: review and search. */
  lens: (
    <>
      <rect className="c" x="18" y="26" width="64" height="44" rx="3" />
      <path className="b" d="M44 38 L58 48 L44 58 Z" />
      <circle className="glass" cx="74" cy="66" r="20" />
      <path className="line" d="M88 80 L102 94" fill="none" strokeWidth="8" />
      <path className="t" d="M66 66 L72 72 L84 58" fill="none" />
    </>
  ),
  /** A stack of coins beside a rising bar: what a climber earned. */
  coins: (
    <>
      <rect className="l" x="70" y="40" width="16" height="58" rx="2" />
      <rect className="t" x="90" y="24" width="16" height="74" rx="2" />
      <ellipse className="a" cx="40" cy="92" rx="22" ry="8" />
      <ellipse className="a" cx="40" cy="80" rx="22" ry="8" />
      <ellipse className="a" cx="40" cy="68" rx="22" ry="8" />
      <path className="ink" d="M32 68 H48" fill="none" />
    </>
  ),
  /** A long receipt: the public record. */
  receipt: (
    <>
      <path className="c" d="M36 16 H84 V104 L78 100 L72 104 L66 100 L60 104 L54 100 L48 104 L42 100 L36 104 Z" />
      <path className="ink" d="M44 32 H76 M44 44 H68 M44 56 H76 M44 68 H62" fill="none" />
      <circle className="l" cx="86" cy="84" r="14" />
      <path className="ink" d="M80 84 L85 89 L93 79" fill="none" />
    </>
  ),
  /** A screen showing a live stream. */
  screen: (
    <>
      <rect className="glass" x="14" y="24" width="92" height="60" rx="4" />
      <path className="l" d="M24 76 C40 56 52 66 62 56 C72 46 84 58 96 48 V76 Z" />
      <rect className="live" x="22" y="32" width="24" height="10" rx="2" />
      <path className="w" d="M48 84 H72 L76 98 H44 Z" />
      <circle className="t" cx="90" cy="38" r="6" />
    </>
  ),
  /** A watering can: nothing planted yet. */
  can: (
    <>
      <path className="t" d="M30 50 H72 V92 a6 6 0 0 1 -6 6 H36 a6 6 0 0 1 -6 -6 Z" />
      <path className="line" d="M72 60 L98 40 M40 50 C40 34 62 34 62 50" fill="none" />
      <rect className="w" x="92" y="32" width="14" height="10" rx="2" transform="rotate(-38 99 37)" />
      <circle className="l" cx="104" cy="58" r="3" />
      <circle className="l" cx="110" cy="68" r="3" />
      <circle className="l" cx="100" cy="72" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type SpotName = keyof typeof ART;

export function Spot({ name, size = 112, className }: { name: SpotName; size?: number; className?: string }) {
  return (
    <svg className={`spot${className ? ` ${className}` : ""}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <circle className="spot-bg" cx="60" cy="62" r="52" />
      {ART[name]}
    </svg>
  );
}

/** An empty state: a drawing over the one line that says what happens next. */
export function EmptySpot({ art, children }: { art: SpotName; children: ReactNode }) {
  return (
    <div className="empty-spot">
      <Spot name={art} size={96} />
      <p>{children}</p>
    </div>
  );
}
