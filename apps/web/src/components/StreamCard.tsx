import { fundersOf, type StreamListing } from "@/lib/service";
import { PotTicket } from "./PotTicket";

const PLATFORM = { youtube: "YouTube", kick: "Kick", twitch: "Twitch" } as const;

type Listing = StreamListing & { reason?: string };

/**
 * Live streams in a directory, each printed as its fullest pot. The ticket
 * opens the climber's page; its foot says why it was picked and what else
 * is live there.
 */
export function StreamGrid({ listings, empty, ranked = false }: { listings: Listing[]; empty: string; /** Number the tickets, for Trending. */ ranked?: boolean }) {
  if (listings.length === 0) return empty ? <p className="empty">{empty}</p> : null;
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

/** A browse row: the same grid, named for screen readers by its heading. */
export function StreamRow({ listings, empty, ranked = false }: { listings: Listing[]; empty: string; label: string; ranked?: boolean }) {
  return <StreamGrid listings={listings} empty={empty} ranked={ranked} />;
}
