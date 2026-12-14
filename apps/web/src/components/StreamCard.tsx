import { formatUsd } from "@potted/core";
import { gameOf } from "@/lib/format";
import { fundersOf, type StreamListing } from "@/lib/service";
import { type TwitchLiveStream, viewerCount } from "@/lib/twitch-live";
import { type CarouselStream, LiveCarousel } from "./LiveCarousel";
import { TwitchTile } from "./TwitchTile";
import { PotTicket } from "./PotTicket";

const PLATFORM = { youtube: "YouTube", kick: "Kick", twitch: "Twitch" } as const;

type Listing = StreamListing & { reason?: string };

/**
 * Live streams in a directory, each printed as its fullest pot. The ticket
 * opens the climber's page; its foot says why it was picked and what else
 * is live there.
 */
export function StreamGrid({
  listings,
  empty,
  ranked = false,
  twitch = [],
}: {
  listings: Listing[];
  empty: string;
  /** Number the tickets, for Trending. */
  ranked?: boolean;
  /** Live Twitch streams from channels not on Potted, after the pots. */
  twitch?: TwitchLiveStream[];
}) {
  if (listings.length === 0 && twitch.length === 0) return empty ? <p className="empty">{empty}</p> : null;
  return (
    <>
      {listings.length > 0 && <PotGrid listings={listings} ranked={ranked} />}
      {twitch.length > 0 && (
        <ul className="twitch-live">
          {twitch.map((stream) => (
            <TwitchTile key={stream.login} stream={stream} />
          ))}
        </ul>
      )}
    </>
  );
}

function PotGrid({ listings, ranked }: { listings: Listing[]; ranked: boolean }) {
  return (
    <div className="pot-grid">
      {listings.map((listing, i) => {
        const notes = [
          ranked ? `#${i + 1}` : null,
          listing.reason,
          listing.liveCount > 1 ? `${listing.liveCount} challenges live` : null,
          listing.session ? `On ${PLATFORM[listing.session.platform]}` : null,
          listing.charity ? "Charity" : null,
          listing.collab ? "Collab" : null,
        ].filter(Boolean);
        return (
          <PotTicket
            key={listing.streamer.id}
            challenge={listing.headline}
            climber={listing.streamer.name}
            planters={fundersOf(listing.headline.id).length}
            href={listing.streamer.handle ? `/s/${listing.streamer.handle}` : undefined}
            foot={notes.length > 0 ? notes.join(" · ") : undefined}
          />
        );
      })}
    </div>
  );
}

/**
 * A browse row: streams on the turning ring when there are enough to make
 * one (three or more), otherwise the tickets. Live Twitch streams from
 * channels not on Potted come after the pots, marked as such.
 */
export function StreamRow({
  listings,
  empty,
  label,
  ranked = false,
  twitch = [],
}: {
  listings: Listing[];
  empty: string;
  label: string;
  ranked?: boolean;
  twitch?: TwitchLiveStream[];
}) {
  if (listings.length + twitch.length < 3) return <StreamGrid listings={listings} empty={empty} ranked={ranked} twitch={twitch} />;
  const fromTwitch: CarouselStream[] = twitch.map((t) => ({
    handle: `twitch-${t.login}`,
    src: `/api/twitch-card?${new URLSearchParams({ name: t.displayName, game: t.gameName, viewers: String(t.viewers) })}`,
    title: t.title || `${t.displayName} is live`,
    streamer: t.displayName,
    game: t.gameName,
    pot: "",
    planters: 0,
    status: "open",
    twitch: { url: t.url, viewers: viewerCount(t.viewers) },
  }));
  const streams: CarouselStream[] = listings.map((l) => ({
    handle: l.streamer.handle!,
    src: `/api/stream-card/${l.streamer.handle}?v=${l.potMicro}-${l.planters}-${l.headline.id}-${l.headline.status}`,
    title: l.headline.title,
    streamer: l.streamer.name,
    game: gameOf(l.headline).name,
    pot: formatUsd(l.potMicro),
    planters: l.planters,
    status: l.headline.status === "locked" ? "locked" : "open",
    ...(l.reason ? { reason: l.reason } : {}),
    ...(l.session ? { platform: PLATFORM[l.session.platform] } : {}),
  }));
  return <LiveCarousel streams={[...streams, ...fromTwitch]} label={label} ranked={ranked} />;
}
