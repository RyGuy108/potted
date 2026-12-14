import { timeAgo, utcStamp } from "@/lib/format";

/** How long ago, as "3h ago", with the exact UTC moment on hover and in the markup. */
export function TimeAgo({ at }: { at: number }) {
  return (
    <time dateTime={new Date(at).toISOString()} title={utcStamp(at)}>
      {timeAgo(at)}
    </time>
  );
}
