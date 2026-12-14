import { formatUsd } from "@potted/core";
import { ArtLayers } from "@/components/GameArt";
import { gameOf } from "@/lib/format";
import { liveStreams } from "@/lib/service";
import { svgString } from "@/lib/svg-string";

/**
 * A live stream's card as an SVG image: the game's illustration, the live
 * badge, and what is riding on the stream. Browse uses it as the card
 * image on the live ring (StreamRow in components/StreamCard.tsx), and links
 * from outside the site to /api/stream-card/<handle> keep working.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const listing = liveStreams().find((l) => l.streamer.handle === handle);
  if (!listing) return new Response("Not live", { status: 404 });
  const { streamer, headline } = listing;
  const W = 600;
  const H = 400;
  const font = "Geist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  const pot = `${formatUsd(listing.potMicro)} in the pot · ${listing.planters} ${listing.planters === 1 ? "planter" : "planters"}`;
  const status = headline.status === "locked" ? "ATTEMPT IN PROGRESS" : "OPEN FOR PLEDGES";
  const svg = svgString(
    <svg xmlns="http://www.w3.org/2000/svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <defs>
        <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.45" stopColor="#110d0a" stopOpacity="0" />
          <stop offset="1" stopColor="#110d0a" stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <svg x="0" y="0" width={W} height={H} viewBox="0 0 420 180" preserveAspectRatio="xMidYMid slice">
        <ArtLayers id={headline.gameId} />
      </svg>
      <rect width={W} height={H} fill="url(#shade)" />
      <rect x="22" y="22" width="70" height="34" rx="6" fill="#e5484d" />
      <text x="57" y="45" textAnchor="middle" fontFamily={font} fontSize="18" fontWeight="700" fill="#fff">
        LIVE
      </text>
      <circle cx="50" cy={H - 72} r="22" fill="#2a221b" stroke="#c39466" strokeWidth="2" />
      <text x="50" y={H - 65} textAnchor="middle" fontFamily={font} fontSize="20" fontWeight="700" fill="#dcb994">
        {streamer.name.charAt(0).toUpperCase()}
      </text>
      <text x="84" y={H - 76} fontFamily={font} fontSize="24" fontWeight="700" fill="#ece5da">
        {streamer.name}
      </text>
      <text x="84" y={H - 50} fontFamily={font} fontSize="17" fill="#a69c8f">
        {gameOf(headline).name}
      </text>
      <text x="28" y={H - 18} fontFamily={font} fontSize="17" fill="#ece5da">
        {pot}
      </text>
      <text x={W - 28} y={H - 18} textAnchor="end" fontFamily={font} fontSize="13" letterSpacing="1.5" fill="#8fc488">
        {status}
      </text>
    </svg>,
  );
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=30" },
  });
}
