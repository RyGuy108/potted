import { type Brief, disputeBrief } from "@potted/coordinator";
import { type Challenge, STRETCH_PROOF_WINDOW_MS, STRETCH_REVIEW_MS, formatUsd, growthOf, isOpenPot, splitPot, stretchState, toUsd } from "@potted/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { checkAction, disputeAction, flagStretchAction, ruleAction } from "@/app/actions";
import { ActionButton } from "@/components/ActionButton";
import { StatusPill } from "@/components/ChallengeCard";
import { StalkGauge } from "@/components/PotTicket";
import { AutoRefresh, CopyField, Countdown } from "@/components/Live";
import { PledgeForm } from "@/components/PledgeForm";
import { Wallet } from "@/components/Wallet";
import { SignInPanel } from "@/components/SignInPanel";
import { TechTag } from "@/components/TechTag";
import { db } from "@/lib/store";
import { clock, gameOf, splitText, tierLabel, upfrontText } from "@/lib/format";
import { explorerTxUrl, isSimTx } from "@/lib/ledger";
import * as service from "@/lib/service";
import { currentUser } from "@/lib/session";
import { ReportButton } from "@/components/ReportButton";
import { actionUrl, solanaLedger } from "@/lib/blinks";
import { unparked } from "@/lib/parked";
import { publicBase } from "@/lib/url";
import { Spot } from "@/components/Spot";
import { StretchGoals, doneAtText } from "@/components/StretchGoals";
import { StretchProofForm } from "@/components/StretchProofForm";
import { beanLine, beansFor } from "@/lib/beans";

function rulesFor(challenge: Challenge): string[] {
  const c = challenge.condition;
  switch (c.kind) {
    case "lichess":
      return [
        "Only the first rated game started after the attempt begins counts.",
        "The game must be paired by Lichess matchmaking. Direct challenges from friends are ignored.",
        `Games shorter than ${c.minPlies} half-moves and aborted games are ignored. A draw is not a win.`,
        ...(c.minOpponentRating ? [`The opponent must be rated ${c.minOpponentRating} or higher.`] : []),
      ];
    case "brawlstars":
      return [
        `The first ${c.battles} battles after the attempt begins are counted, from the official battle log.`,
        "Friendly battles are ignored. In Showdown, top 4 solo or top 2 duo counts as a win.",
      ];
    case "fortnite":
      return [
        "Totals are read from public player stats when the attempt begins and compared until the deadline.",
        "The public data has no per-match detail, so this check cannot tell which match a win came from.",
      ];
    case "steam":
      return [
        "Steam records the moment each achievement is unlocked. That timestamp must fall between the start of the attempt and the deadline.",
        "If the achievement was already unlocked when the attempt began, the challenge fails and everyone is refunded.",
      ];
    case "twitch":
      return [
        c.goal === "live_minutes"
          ? "Twitch's live data is read every few seconds. Minutes count from the start of the attempt (or the broadcast, if later); a restart begins the count again."
          : "Twitch's live data is read every few seconds. The first reading at or above the goal settles it.",
        "If the goal is not reached by the deadline, everyone is refunded.",
      ];
    case "optimistic":
      return [
        "The streamer posts a clip of the challenge being completed.",
        ...(c.proof ? [`The clip must show: ${c.proof}`] : []),
        `Anyone who funded it has ${c.disputeWindowSecs} seconds to dispute. With no dispute, the pot pays out.`,
        "A dispute holds the pot until a moderator reviews the clip.",
      ];
  }
}

/** One brief per disputed challenge, so page refreshes do not call Grok again. */
const briefs = new Map<string, Promise<Brief>>();

function briefFor(challenge: Challenge, funders: number): Promise<Brief> | undefined {
  const c = challenge.condition;
  if (c.kind !== "optimistic" || !challenge.claim) return undefined;
  let brief = briefs.get(challenge.id);
  if (!brief) {
    brief = disputeBrief({
      title: challenge.title,
      statement: c.proof ? `${c.statement} (the clip must show: ${c.proof})` : c.statement,
      game: c.game,
      disputes: challenge.claim.disputedBy.length,
      funders,
    });
    briefs.set(challenge.id, brief);
    if (briefs.size > 100) briefs.delete(briefs.keys().next().value!);
  }
  return brief;
}

/** A settled pot's receipt, printed on ticket stock with its stamp. */
function Receipt({ challenge, hostName }: { challenge: Challenge; hostName: string }) {
  const verdict = challenge.verdict;
  if (!verdict || verdict.outcome === "pending") return null;
  const evidence = verdict.evidence;
  const paid = challenge.status === "paid";
  const split = splitPot(challenge.totalMicro, challenge.splits);
  const onChain = challenge.txs.settle && !isSimTx(challenge.txs.settle);
  return (
    <article className="ticket pot-ticket receipt-ticket" aria-labelledby="receipt-title">
      <div className="ticket-body">
        <p className={`stamp ${paid ? "stamp-paid" : "stamp-refunded"}`}>{paid ? "Paid out" : "Refunded"}</p>
        <div className="pot-figure">
          <StalkGauge ratio={growthOf(challenge.totalMicro, challenge.goalMicro).ratio} />
          <p>
            <span className="amt">{formatUsd(challenge.totalMicro)}</span>
            <span>{isOpenPot(challenge) ? " in an open pot" : ` of ${formatUsd(challenge.goalMicro)}`}</span>
          </p>
        </div>
        <h2 id="receipt-title" className="receipt-head">
          {paid
            ? `${formatUsd(challenge.totalMicro)} paid out`
            : challenge.upfrontPaidMicro
              ? `${formatUsd(challenge.upfrontPaidMicro)} was paid up front; the rest went back to fans`
              : "Every pledge was refunded"}
        </h2>
        <p className="receipt-reason">{verdict.reason}.</p>
        {evidence?.simulated && <p className="warn">Rehearsal result. No game data was checked for this settlement.</p>}
        {evidence?.sample && <p className="small muted">Sample history, added for the demo. No game data was checked.</p>}
        <dl className="pot-terms">
          {paid && (
            <>
              <div>
                <dt>{hostName}</dt>
                <dd className="amt-sm">{formatUsd(split.hostMicro)}</dd>
              </div>
              {(challenge.splits ?? []).map((s, i) => (
                <div key={`${s.kind}:${s.name}`}>
                  <dt>{s.name}</dt>
                  <dd className="amt-sm">{formatUsd(split.parts[i]!)}</dd>
                </div>
              ))}
            </>
          )}
          {doneAtText(challenge) && (
            <div>
              <dt>Done at</dt>
              <dd>{doneAtText(challenge)}</dd>
            </div>
          )}
          {evidence && (
            <>
              <div>
                <dt>Evidence</dt>
                <dd>{evidence.summary}</dd>
              </div>
              <div>
                <dt>Reference</dt>
                <dd className="mono">
                  {evidence.url ? (
                    <a href={evidence.url} target="_blank" rel="noreferrer">
                      {evidence.source}:{evidence.source === "clip" ? "open clip" : evidence.ref}
                    </a>
                  ) : (
                    `${evidence.source}:${evidence.ref}`
                  )}
                </dd>
              </div>
            </>
          )}
          <div>
            <dt>Settled</dt>
            <dd>{challenge.settledAt ? clock(challenge.settledAt) : "–"}</dd>
          </div>
          <div>
            <dt>Record</dt>
            <dd className="mono">
              {onChain ? (
                <a href={explorerTxUrl(challenge.txs.settle!)} target="_blank" rel="noreferrer">
                  {challenge.txs.settle!.slice(0, 8)}…{challenge.txs.settle!.slice(-8)} on Solana Explorer
                </a>
              ) : (
                (challenge.txs.settle ?? "–")
              )}
              {isSimTx(challenge.txs.settle) && <span className="muted"> · test ledger</span>}
            </dd>
          </div>
        </dl>
        <StretchGoals challenge={challenge} />
        {onChain && (
          <p className="receipt-tech">
            <TechTag tech="solana">Settled by the escrow program on Solana</TechTag>
            {db().chain.some((e) => e.signature === challenge.txs.settle) && <TechTag tech="quicknode">Seen on chain by QuickNode Streams</TechTag>}
          </p>
        )}
      </div>
    </article>
  );
}

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let challenge: Challenge;
  try {
    challenge = service.getChallenge(id);
  } catch {
    notFound();
  }
  const user = await currentUser();
  const streamer = service.getUser(challenge.streamerId);
  const funders = service.fundersOf(challenge.id);
  const mine = funders.find((f) => f.userId === user?.id)?.amountMicro ?? 0;
  const growth = growthOf(challenge.totalMicro, challenge.goalMicro);
  const open = challenge.status === "open";
  const live = open || challenge.status === "locked";
  const claim = challenge.claim;
  const disputed = (claim?.disputedBy.length ?? 0) > 0;
  const ruling = user?.role === "mod" && disputed && !claim?.ruling;
  const brief = ruling ? await briefFor(challenge, funders.length) : undefined;
  // Each funder's latest on-chain pledge, and which pledges the QuickNode Stream delivered.
  const proofOf = new Map<string, string>();
  for (const p of db().pledges) if (p.challengeId === challenge.id && p.tx && !isSimTx(p.tx)) proofOf.set(p.userId, p.tx);
  const streamed = new Set(db().chain.map((e) => e.signature));
  const game = gameOf(challenge);
  const upfront = upfrontText(challenge, streamer?.name);
  const owner = user?.id === challenge.streamerId;
  const canBack = open && user?.role === "fan";
  const beans = challenge.status === "paid" ? beansFor(challenge.id) : [];
  const myBean = beans.some((b) => b.userId === user?.id);

  return (
    <>
      {live && <AutoRefresh pollIds={challenge.status === "locked" ? [challenge.id] : []} />}
      <p className="crumbs small">
        <Link href={`/s/${streamer?.handle ?? ""}`}>← {streamer?.name}&apos;s challenges</Link>
      </p>

      <div className="pot-page">
        <header className="pot-head">
          <h1 className="pot-h1">{challenge.title}</h1>
          <p className="pot-byline">
            {streamer?.handle ? <Link href={`/s/${streamer.handle}`}>{streamer.name}</Link> : streamer?.name} · {game.name} · {tierLabel(challenge)}
          </p>

          {challenge.requestMicro ? (
            <p className="pot-note">
              <strong>Fan request.</strong> {formatUsd(challenge.requestMicro)} from the fans who asked for this{" "}
              {challenge.requestPaidMicro
                ? "was paid when the attempt started."
                : open
                  ? "goes to the climber when they start, whatever the result."
                  : "went back to them, since the attempt never started."}
            </p>
          ) : null}
        </header>

        <aside className="pot-side" aria-label="The pot">
          {live ? (
            <article className="ticket pot-ticket">
              <div className="ticket-body">
                <p className="pot-state">
                  <StatusPill challenge={challenge} />
                  <span>
                    {open ? "Closes in " : "Ends in "}
                    <Countdown until={challenge.deadline} />
                  </span>
                </p>
                <div className="pot-figure">
                  <StalkGauge ratio={growth.ratio} />
                  <p>
                    <span className="amt">{formatUsd(challenge.totalMicro)}</span>
                    <span>{isOpenPot(challenge) ? " in an open pot" : ` of ${formatUsd(challenge.goalMicro)}`}</span>
                  </p>
                </div>
                <dl className="pot-terms">
                  <div>
                    <dt>Planters</dt>
                    <dd>{funders.length}</dd>
                  </div>
                  <div>
                    <dt>Limit</dt>
                    <dd>{isOpenPot(challenge) ? "None per planter" : `Up to ${formatUsd(challenge.pledgeCapMicro)} each`}</dd>
                  </div>
                  {upfront && (
                    <div>
                      <dt>Up front</dt>
                      <dd>{upfront}</dd>
                    </div>
                  )}
                  {(challenge.splits ?? []).length > 0 && (
                    <div>
                      <dt>Shared</dt>
                      <dd>{splitText(challenge)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>If they miss</dt>
                    <dd>{challenge.upfrontPct ? `The ${100 - challenge.upfrontPct}% not paid up front comes back` : "Every planter gets their money back"}</dd>
                  </div>
                </dl>
                <StretchGoals challenge={challenge} />
              </div>
              {((open && (canBack || !user)) || (live && owner)) && (
                <div className="ticket-stub">
                  {canBack && user && (
                    <>
                      <div className="stub-head">
                        <h2>Back this pot</h2>
                        <Wallet user={user} />
                      </div>
                      <PledgeForm challengeId={challenge.id} remainingUsd={toUsd(challenge.pledgeCapMicro - mine)} upfrontPct={challenge.upfrontPct} />
                      {mine > 0 && <p className="small muted">You have {formatUsd(mine)} in this pot.</p>}
                    </>
                  )}
                  {!user && (
                    <>
                      <a href="#signin" className="btn btn-primary btn-lg">
                        Sign up to back this pot
                      </a>
                      <p className="small muted">
                        Have an account? <Link href="/login">Log in</Link>
                      </p>
                    </>
                  )}
                  {owner && (
                    <p className="small">
                      This is your challenge. Manage it from the <Link href="/dashboard">dashboard</Link>.
                    </p>
                  )}
                </div>
              )}
            </article>
          ) : (
            <Receipt challenge={challenge} hostName={streamer?.name ?? "Streamer"} />
          )}
          <div className="pot-share">
            <CopyField label="Share" value={`/c/${challenge.id}`} />
            {open && <BlinkShare challenge={challenge} />}
            {user && !owner && <ReportButton kind="challenge" id={challenge.id} what="this challenge" />}
          </div>
        </aside>

        <div className="pot-main">
          {challenge.status === "locked" && (
            <section className="pot-section" aria-label="The attempt">
              <div className="waiting">
                <span className="dot" aria-hidden="true" />
                <span>{challenge.verdict?.reason ?? "Waiting for a result"}</span>
                <ActionButton action={checkAction.bind(null, challenge.id)} variant="ghost">
                  Check now
                </ActionButton>
              </div>
              {claim && (
                <div className="claim">
                  <p>
                    <a href={claim.clipUrl} target="_blank" rel="noreferrer">
                      Watch the streamer&apos;s clip
                    </a>
                    {disputed ? " · disputed, waiting for a keeper" : " · pays out when the dispute window ends"}
                  </p>
                  {user && mine > 0 && !claim.disputedBy.includes(user.id) && !claim.ruling && (
                    <ActionButton action={disputeAction.bind(null, challenge.id)} variant="danger">
                      Dispute this clip
                    </ActionButton>
                  )}
                  {brief && (
                    <div className="brief">
                      <h3>
                        Before you rule <span className="muted small">· {brief.source === "grok" ? "checklist by Grok" : "standard checklist"}</span>
                      </h3>
                      <ul className="rules">
                        {brief.points.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                      <p className="muted small">This is a checklist, not a verdict. The ruling is yours.</p>
                    </div>
                  )}
                  {ruling && (
                    <div className="row">
                      <ActionButton action={ruleAction.bind(null, challenge.id, true)}>Uphold: pay the streamer</ActionButton>
                      <ActionButton action={ruleAction.bind(null, challenge.id, false)} variant="danger">
                        Reject: refund fans
                      </ActionButton>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {challenge.status === "paid" && (challenge.tiersAtStart ?? 0) > 0 && (
            <StretchClip challenge={challenge} owner={owner} funder={mine > 0} userId={user?.id} />
          )}

          <section className="pot-section" aria-labelledby="rules-title">
            <h2 id="rules-title" className="with-spot">
              <Spot name="lens" size={52} />
              How the result is decided
            </h2>
            <p className="muted">{game.how}</p>
            <ul className="rules">
              {rulesFor(challenge).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
              {(challenge.tiers ?? []).length > 0 && (
                <li>
                  The pot&apos;s size when the attempt starts sets the stretch goal attempted. After a completed result the climber can post one clip of a
                  stretch goal; funders have {Math.round(STRETCH_REVIEW_MS / 60_000)} minutes to flag it, and a flagged clip does not count. No money moves on a
                  stretch goal.
                </li>
              )}
              <li>
                If no result arrives by {clock(challenge.settleBy)},{" "}
                {challenge.upfrontPct ? `the ${100 - challenge.upfrontPct}% not paid up front is` : "every pledge is"} refunded automatically.
              </li>
            </ul>
            {(challenge.draftedBy === "grok" || (challenge.txs.create && !isSimTx(challenge.txs.create))) && (
              <p className="pot-tech">
                {challenge.draftedBy === "grok" && (
                  <TechTag tech="grok" title="Grok turned the idea into exact terms the checker can verify. The climber reviewed and opened them.">
                    Terms drafted by Grok
                  </TechTag>
                )}
                {challenge.txs.create && !isSimTx(challenge.txs.create) && (
                  <a href={explorerTxUrl(challenge.txs.create)} target="_blank" rel="noreferrer" title="The escrow account for this pot, opened on Solana">
                    <TechTag tech="solana">Escrow on Solana</TechTag>
                  </a>
                )}
              </p>
            )}
          </section>

          <section className="pot-section" aria-labelledby="planters-title">
            <h2 id="planters-title" className="with-spot">
              <Spot name="seeds" size={52} />
              Planters <span className="muted">{funders.length}</span>
            </h2>
            {beans.length > 0 && (
              <p className="bean-note">
                <span className="bean-mark" aria-hidden="true" />
                <span>
                  {beanLine(beans.length)} for this one.
                  {myBean && (
                    <>
                      {" "}
                      Yours is in <Link href="/garden#beans-title">your garden</Link>.
                    </>
                  )}
                </span>
              </p>
            )}
            {funders.length === 0 ? (
              <p className="muted">Nobody has pledged yet. The first pledge plants the bean.</p>
            ) : (
              <ul className="planters">
                {funders.map((p) => {
                  const tx = proofOf.get(p.userId);
                  return (
                    <li key={p.userId}>
                      <span>
                        {p.fanName}
                        {tx && (
                          <span className="funder-proof">
                            <a className="mono" href={explorerTxUrl(tx)} target="_blank" rel="noreferrer" title="This pledge's transaction on Solana Explorer">
                              {tx.slice(0, 6)}…
                            </a>
                            {streamed.has(tx) && (
                              <TechTag tech="quicknode" title="The QuickNode Stream delivered this pledge from the chain">
                                via QuickNode
                              </TechTag>
                            )}
                          </span>
                        )}
                      </span>
                      <span className="planter-amt">
                        {p.refunded && <span className="muted small">refunded </span>}
                        <span className="amt">{formatUsd(p.amountMicro)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {open && !user && <SignInPanel title="Sign up to back this pot" />}
    </>
  );
}

/** The clip of a stretch goal after a completed result: posted by the climber, open to funders' flags for a short while. */
function StretchClip({ challenge, owner, funder, userId }: { challenge: Challenge; owner: boolean; funder: boolean; userId?: string }) {
  const proof = challenge.stretchProof;
  const tiers = (challenge.tiers ?? []).slice(0, challenge.tiersAtStart ?? 0);
  const state = stretchState(challenge, Date.now());
  if (!proof && (!owner || Date.now() - (challenge.settledAt ?? 0) > STRETCH_PROOF_WINDOW_MS)) return null;
  return (
    <section className="pot-section" aria-labelledby="stretch-title">
      <h2 id="stretch-title">Stretch goal clip</h2>
      {proof ? (
        <div className="claim">
          <p>
            <a href={proof.clipUrl} target="_blank" rel="noreferrer">
              Watch the clip for stretch goal {proof.tier}
            </a>
            {state === "reviewing" && " · funders can flag it for a few minutes"}
            {state === "flagged" && " · flagged by a funder, so it does not count"}
            {state === "verified" && " · counted"}
          </p>
          {state === "reviewing" && funder && userId && !proof.flaggedBy.includes(userId) && (
            <ActionButton action={flagStretchAction.bind(null, challenge.id)} variant="danger">
              Flag this clip
            </ActionButton>
          )}
        </div>
      ) : (
        <>
          <p className="muted">The pot reached {tiers.length === 1 ? "a stretch goal" : `${tiers.length} stretch goals`} before you started. Post one clip of the highest you did. The payout does not change.</p>
          <StretchProofForm challengeId={challenge.id} tiers={tiers.map((t) => t.text)} />
        </>
      )}
    </section>
  );
}

/**
 * A Solana Action (Blink) for this challenge: posted on X, the link
 * unfurls into a card where anyone can pledge from their own wallet.
 */
async function BlinkShare({ challenge }: { challenge: Challenge }) {
  if (!unparked("blinks") || !solanaLedger()) return null;
  const base = await publicBase();
  const page = `${base}/c/${challenge.id}`;
  const post = `https://x.com/intent/post?text=${encodeURIComponent(`Back "${challenge.title}" on Potted. It only pays if they pull it off:`)}&url=${encodeURIComponent(page)}`;
  return (
    <div className="blink-share">
      <p className="small muted">
        Post this challenge on X and the link opens as a Blink: anyone can pledge from their own Solana wallet without leaving the post.
      </p>
      <div className="row">
        <a className="btn btn-ghost" href={post} target="_blank" rel="noreferrer">
          Post on X
        </a>
        <Link className="btn btn-ghost" href={`/c/${challenge.id}/blink`}>
          Open the Blink
        </Link>
      </div>
      <CopyField label="Action link" value={actionUrl(base, challenge.id)} />
    </div>
  );
}
