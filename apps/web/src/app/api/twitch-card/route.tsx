import { ArtLayers } from "@/components/GameArt";
import { svgString } from "@/lib/svg-string";
import { pottedGameFor, viewerCount } from "@/lib/twitch-live";

/**
 * The card for a live Twitch stream from a channel not on Potted, on the
 * browse ring: Potted's own art for the game, the channel's name, the game,
 * and a "Not on Potted" mark. It uses no image from Twitch. Everything it
 * shows comes from the query, cut to length.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const clip = (v: string | null, n: number) => (v ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, n);
  const name = clip(q.get("name"), 40) || "Twitch stream";
  const game = clip(q.get("game"), 60);
  const viewers = Math.max(0, Math.min(Number.parseInt(q.get("viewers") ?? "0", 10) || 0, 100_000_000));
  const W = 600;
  const H = 400;
  const font = "Geist, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  const svg = svgString(
    <svg xmlns="http://www.w3.org/2000/svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      <defs>
        <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.45" stopColor="#110d0a" stopOpacity="0" />
          <stop offset="1" stopColor="#110d0a" stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <svg x="0" y="0" width={W} height={H} viewBox="0 0 420 180" preserveAspectRatio="xMidYMid slice">
        <ArtLayers id={pottedGameFor(game)} />
      </svg>
      <rect width={W} height={H} fill="url(#shade)" />
      <rect x="22" y="22" width="182" height="34" rx="6" fill="#6b45c9" />
      <text x="113" y="45" textAnchor="middle" fontFamily={font} fontSize="16" fontWeight="700" fill="#fff">
        LIVE ON TWITCH
      </text>
      <text x="28" y={H - 76} fontFamily={font} fontSize="26" fontWeight="700" fill="#ece5da">
        {name}
      </text>
      <text x="28" y={H - 50} fontFamily={font} fontSize="17" fill="#a69c8f">
        {game}
      </text>
      <text x="28" y={H - 18} fontFamily={font} fontSize="17" fill="#ece5da">
        {`${viewerCount(viewers)} watching`}
      </text>
      <text x={W - 28} y={H - 18} textAnchor="end" fontFamily={font} fontSize="13" letterSpacing="1.5" fill="#a69c8f">
        NOT ON POTTED
      </text>
    </svg>,
  );
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=120" } });
}
