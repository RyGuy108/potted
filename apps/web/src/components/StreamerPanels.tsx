import { formatUsd } from "@potted/core";
import Link from "next/link";
import { endCampaignAction } from "@/app/actions";
import { explorerTxUrl, isSimTx } from "@/lib/ledger";
import { type PayoutRow, activeCampaign, campaignStats, campaignsOf, payoutsFor } from "@/lib/service";
import type { User } from "@/lib/store";
import { ActionButton } from "./ActionButton";
import { CampaignForm } from "./CampaignForm";
import { Figures } from "./Figures";

/** Everything waiting on the climber, as one ruled line with a link to each. */
export function ApprovalQueue({ items }: { items: { label: [one: string, many: string]; count: number; href: string }[] }) {
  const waiting = items.filter((i) => i.count > 0);
  const total = waiting.reduce((sum, i) => sum + i.count, 0);
  return (
    <section className="approvals" aria-label="Waiting on you">
      <p className="label">Waiting on you</p>
      {waiting.length === 0 ? (
        <p className="approvals-clear">Nothing right now. Fan ideas, funded requests, collab invites, reward redemptions and scout pitches show up here.</p>
      ) : (
        <>
          <p className="approvals-total">
            <span className="amt">{total}</span> {total === 1 ? "thing" : "things"} to answer
          </p>
          <ul className="approvals-list">
            {waiting.map((i) => (
              <li key={i.href}>
                <a href={i.href}>
                  {i.count} {i.count === 1 ? i.label[0] : i.label[1]}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The running campaign, or a form to start one, with the last few that ended. */
export function CampaignPanel({ user }: { user: User }) {
  const active = activeCampaign(user.id);
  const past = campaignsOf(user.id).filter((c) => c.endedAt).slice(0, 4);
  const stats = active ? campaignStats(active) : undefined;
  const pct = active && stats && active.goalMicro > 0 ? Math.min(100, (stats.raisedMicro / active.goalMicro) * 100) : 0;
  return (
    <section className="desk-section campaign" id="campaign" aria-labelledby="campaign-title">
      <div className="section-head">
        <h2 id="campaign-title">{active ? active.name : "Campaign"}</h2>
        {active && (
          <ActionButton action={endCampaignAction.bind(null, active.id)} variant="ghost" confirm="End this campaign? Open challenges stay open; new ones won't join it.">
            End campaign
          </ActionButton>
        )}
      </div>
      {active && stats ? (
        <>
          <p className="section-note">
            Every challenge you open joins it until you end it. {stats.challenges} {stats.challenges === 1 ? "challenge" : "challenges"} so far, {stats.completed} completed,{" "}
            {stats.live} live, {stats.planters} {stats.planters === 1 ? "planter" : "planters"}.
          </p>
          <Figures
            label="Campaign figures"
            items={[
              { label: "Raised", value: formatUsd(stats.raisedMicro), note: active.goalMicro > 0 ? `of ${formatUsd(active.goalMicro)}` : undefined },
              { label: "Paid to you", value: formatUsd(stats.earnedMicro) },
            ]}
          />
          {active.goalMicro > 0 && (
            <div className="bar campaign-bar" role="img" aria-label={`${Math.round(pct)}% of the campaign target`}>
              <span style={{ width: `${pct}%` }} />
            </div>
          )}
        </>
      ) : (
        <>
          <p className="section-note">Group a run of challenges under one name and target, like a week-long climb or a charity drive. Planters see it on your page.</p>
          <CampaignForm />
        </>
      )}
      {past.length > 0 && (
        <ul className="queue campaign-past">
          {past.map((c) => {
            const s = campaignStats(c);
            return (
              <li key={c.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{c.name}</p>
                  <p className="queue-meta">
                    {s.completed} of {s.challenges} completed
                  </p>
                </div>
                <span className="amt">{formatUsd(s.raisedMicro)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const KIND: Record<PayoutRow["kind"], string> = { completed: "Completed", upfront: "Up front", gift: "Tip", guest: "Collab", request: "Request" };

/** What the climber has been paid, each with its receipt. */
export function PayoutsPanel({ user }: { user: User }) {
  const { rows, totalMicro } = payoutsFor(user);
  return (
    <section className="desk-section payouts" id="payouts" aria-labelledby="payouts-title">
      <div className="section-head">
        <h2 id="payouts-title">Payouts</h2>
        <span className="section-note">
          <span className="amt">{formatUsd(totalMicro)}</span> paid to you in all
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="section-note">Nothing paid yet. Completed pots, up-front shares, collab shares and gifts land here with their receipts.</p>
      ) : (
        <div className="desk-table-wrap" role="region" aria-labelledby="payouts-title" tabIndex={0}>
          <table className="desk-table desk-table-roomy">
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
                <th>Type</th>
                <th className="num">Amount</th>
                <th className="num">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.kind}-${r.at}-${i}`}>
                  <td className="muted">{new Date(r.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                  <td>{r.href ? <Link href={r.href}>{r.label}</Link> : r.label}</td>
                  <td className="muted">{KIND[r.kind]}</td>
                  <td className="num amt">{formatUsd(r.amountMicro)}</td>
                  <td className="num">
                    {r.tx && !isSimTx(r.tx) ? (
                      <a href={explorerTxUrl(r.tx)} target="_blank" rel="noreferrer">
                        Explorer
                      </a>
                    ) : (
                      <span className="muted small">{r.tx ? "Rehearsal" : "None"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
