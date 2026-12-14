"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import CircularCarousel from "./CircularCarousel";
import "./LiveCarousel.css";

export interface CarouselStream {
  handle: string;
  /** The card image, with a version so it refreshes when the pot changes. */
  src: string;
  title: string;
  streamer: string;
  game: string;
  pot: string;
  planters: number;
  status: "open" | "locked";
  reason?: string;
  /** Where they're streaming, when they said. */
  platform?: string;
  /** A live Twitch stream from a channel not on Potted: opens on Twitch, with no pot. */
  twitch?: { url: string; viewers: string };
}

const pageOf = (s: CarouselStream) => s.twitch?.url ?? `/s/${s.handle}`;

/**
 * Live streams on a turning ring, the one rotating display on the site. It
 * stops on keyboard focus, on touch, or with its Pause button. The card in front is named underneath,
 * with a link to it; clicking the front card opens the stream, clicking
 * another turns it to the front. A plain list of links is there for screen
 * readers and keyboards.
 */
export function LiveCarousel({ streams, label, ranked = false }: { streams: CarouselStream[]; label: string; ranked?: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState(0);
  // The ring stops while it has keyboard focus, after a touch, or when paused.
  const [held, setHeld] = useState(false);
  const [focused, setFocused] = useState(false);
  const front = streams[active] ?? streams[0]!;
  return (
    <div className="live-carousel">
      <div className="live-carousel-ring">
        <div
          className="live-carousel-stage"
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse") setHeld(true);
          }}
        >
          <CircularCarousel
            items={streams.map((s) => ({ src: s.src, alt: `${s.streamer}: ${s.title}`, title: s.title, subtitle: s.streamer }))}
            preset="cylinder"
            intro="rise"
            autoplay={held || focused ? "off" : "drift"}
            cardWidth={340}
            aspectRatio={1.5}
            gap={22}
            speed={9}
            tilt={-6}
            depthFade={0.7}
            fadeColor="#17120e"
            innerShade={0.75}
            cornerRadius={6}
            onChange={setActive}
            onItemClick={(_item, index) => {
              if (index !== active) return;
              const s = streams[index]!;
              if (s.twitch) window.open(s.twitch.url, "_blank", "noopener,noreferrer");
              else router.push(pageOf(s));
            }}
          />
        </div>
        <button type="button" className="btn btn-ghost live-carousel-pause" aria-label={`${held ? "Play" : "Pause"} ${label.toLowerCase()}`} onClick={() => setHeld((h) => !h)}>
          {held ? "Play" : "Pause"}
        </button>
      </div>
      <div className="live-carousel-caption">
        <div className="live-carousel-text">
          <p className="live-carousel-meta">
            {ranked && !front.twitch && <span className="live-carousel-rank">#{active + 1}</span>}
            <span>{front.streamer}</span>
            <span className="muted">· {front.game}</span>
            {front.twitch ? (
              <span className="muted">
                · Live on Twitch · {front.twitch.viewers} watching · Not on Potted yet
              </span>
            ) : (
              <>
                {front.platform && <span className="muted">· On {front.platform}</span>}
                <span className="muted">
                  · {front.pot} · {front.planters} {front.planters === 1 ? "planter" : "planters"}
                </span>
              </>
            )}
          </p>
          <strong key={active} className="live-carousel-title">{front.title}</strong>
          {front.reason && <span className="live-carousel-reason">{front.reason}</span>}
        </div>
        {front.twitch ? (
          <a href={front.twitch.url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            Watch on Twitch <span aria-hidden="true">↗</span>
          </a>
        ) : (
          <Link href={`/s/${front.handle}`} className="btn btn-primary">
            {front.status === "locked" ? "Watch the attempt" : "Watch and back"}
          </Link>
        )}
      </div>
      <ul className="sr-only" aria-label={label}>
        {streams.map((s, i) => (
          <li key={s.handle}>
            {s.twitch ? (
              <a href={s.twitch.url} target="_blank" rel="noopener noreferrer">
                {s.streamer}: {s.title}, live on Twitch, not on Potted
              </a>
            ) : (
              <Link href={`/s/${s.handle}`}>
                {ranked ? `#${i + 1} ` : ""}
                {s.streamer}: {s.title}, {s.pot} in the pot
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
