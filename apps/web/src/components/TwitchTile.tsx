import Link from "next/link";
import { type TwitchLiveStream, viewerCount } from "@/lib/twitch-live";

/**
 * A live Twitch stream from a channel not on Potted: Twitch's preview picture,
 * the channel, title and game, all opening the stream on Twitch. Under it, a
 * quiet line saying it isn't on Potted, with a link to invite them.
 */
export function TwitchTile({ stream }: { stream: TwitchLiveStream }) {
  return (
    <li className="twitch-tile">
      <a className="twitch-tile-watch" href={stream.url} target="_blank" rel="noopener noreferrer" aria-label={`${stream.displayName} live on Twitch: ${stream.title}`}>
        <span className="twitch-tile-shot">
          {/* eslint-disable-next-line @next/next/no-img-element -- Twitch's own preview, shown as Twitch serves it */}
          <img src={stream.thumbnail} alt="" loading="lazy" decoding="async" width={640} height={360} />
          <span className="twitch-tile-badge">Live</span>
          <span className="twitch-tile-viewers">{viewerCount(stream.viewers)} watching</span>
        </span>
        <span className="twitch-tile-body">
          <strong className="twitch-tile-name">{stream.displayName}</strong>
          <span className="twitch-tile-title" title={stream.title}>
            {stream.title}
          </span>
          <span className="twitch-tile-game">{stream.gameName}</span>
        </span>
      </a>
      <span className="twitch-tile-foot">
        <span>Not on Potted yet</span>
        <Link className="twitch-tile-invite" href={`/invite/${stream.login}`} aria-label={`Invite ${stream.displayName} to Potted`}>
          Invite <span aria-hidden="true">→</span>
        </Link>
      </span>
    </li>
  );
}
