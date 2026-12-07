/** A few line icons, drawn inline so there is no icon font or emoji. */
const PATHS = {
  check: "M20 6 9 17l-5-5",
  shield: "M12 3 4.5 6v5.5c0 4.4 3 8.3 7.5 9.5 4.5-1.2 7.5-5.1 7.5-9.5V6L12 3Zm-3 9 2.2 2.2L15.5 10",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6M9 16h3",
  refund: "M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5",
  data: "M4 19V9m5.3 10V5m5.4 14v-7M20 19v-11",
  clip: "M5 5h14v14H5V5Zm5 4.5v5l4.5-2.5L10 9.5Z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6v-9Z",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  wallet: "M4 7.5A1.5 1.5 0 0 1 5.5 6H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5Zm0 0L15 3.5V6M16 12.5h1",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.7-1.8L20 20",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z",
  sprout: "M12 21v-9m0 0c0-3.5-2.5-6-6.5-6 0 3.5 2.5 6 6.5 6Zm0-2c0-3.3 2.2-5.5 6.5-5.5 0 3.3-2.2 5.5-6.5 5.5Z",
  coin: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm2.5-10.5c-.4-.9-1.3-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.1-.6-2.5-1.5M12 6.5V8m0 8v1.5",
  alert: "M12 4 3 20h18L12 4Zm0 6v4m0 3v.01",
  bulb: "M9 18h6m-5 3h4m-2-18a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z",
  swap: "M7 7h12m0 0-3.5-3.5M19 7l-3.5 3.5M17 17H5m0 0 3.5-3.5M5 17l3.5 3.5",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  token: "M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Zm0 5 4 2.3v3.4L12 16l-4-2.3v-3.4L12 8Z",
  dot: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="icon"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
