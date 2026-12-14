import Link from "next/link";
import { type TwitchLiveStream, viewerCount } from "@/lib/twitch-live";

/** A live Twitch stream from a channel not on Potted: what Twitch's directory shows, and a link out. */
export function TwitchTile({ stream, invite = false }: { stream: TwitchLiveStream; /** Add a link to the streamer's Potted invite. */ invite?: boolean }) {
  return (
    <li className={invite ? "has-invite" : undefined}>
      <a href={stream.url} target="_blank" rel="noopener noreferrer">
        <span className="twitch-live-name">
          <strong>{stream.displayName}</strong>
          <span className="twitch-live-viewers">
            <span className="live-dot" aria-hidden="true" />
            {viewerCount(stream.viewers)} watching
          </span>
        </span>
        <span className="twitch-live-title">{stream.title}</span>
        <span className="twitch-live-foot">
          <span>{stream.gameName}</span>
          <span className="twitch-live-out">
            Not on Potted · Watch on Twitch <span aria-hidden="true">↗</span>
          </span>
        </span>
      </a>
      {invite && (
        <Link className="twitch-invite" href={`/invite/${stream.login}`}>
          Invite {stream.displayName} to Potted
        </Link>
      )}
    </li>
  );
}
