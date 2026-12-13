import { resolveRedemptionAction } from "@/app/actions";
import { MAX_REWARDS } from "@/lib/points";
import type { PointsConfig, Redemption } from "@/lib/store";
import { ActionButton } from "./ActionButton";
import { PointsSettings } from "./PointsSettings";

const ago = (at: number) => {
  const mins = Math.round((Date.now() - at) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
};

/** The climber's redemption queue and points setup, on the Channel page. */
export function PointsPanel({ config, redemptions }: { config: PointsConfig; redemptions: (Redemption & { fanName: string })[] }) {
  const pending = redemptions.filter((r) => r.status === "pending");
  const done = redemptions.filter((r) => r.status !== "pending").slice(0, 5);
  return (
    <section className="desk-section" id="points" aria-labelledby="points-title">
      <h2 id="points-title">{pending.length ? `${pending.length} channel point ${pending.length === 1 ? "redemption" : "redemptions"} waiting` : "Channel point redemptions"}</h2>
      {pending.length === 0 ? (
        <p className="section-note">Nothing waiting. When a planter redeems a reward it shows up here and on your overlay.</p>
      ) : (
        <ul className="queue">
          {pending.map((r) => (
            <li key={r.id} className="queue-row">
              <div className="queue-what">
                <p className="queue-title">
                  {r.fanName} redeemed {r.title}
                </p>
                <p className="queue-meta">
                  {r.cost.toLocaleString()} points · {ago(r.at)}
                </p>
                {r.input && <p className="redeem-input">&ldquo;{r.input}&rdquo;</p>}
              </div>
              <span className="row">
                <ActionButton action={resolveRedemptionAction.bind(null, r.id, "fulfilled")}>Done</ActionButton>
                <ActionButton action={resolveRedemptionAction.bind(null, r.id, "refunded")} variant="ghost">
                  Refund points
                </ActionButton>
              </span>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <p className="section-note">
          Earlier: {done.map((r) => `${r.fanName} · ${r.title} (${r.status === "fulfilled" ? "done" : "refunded"})`).join(" · ")}
        </p>
      )}
      <h3 className="points-setup-head">Points and rewards</h3>
      <PointsSettings initial={config} max={MAX_REWARDS} />
    </section>
  );
}
