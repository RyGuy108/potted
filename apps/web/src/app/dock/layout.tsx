import type { Metadata } from "next";

// The dock link carries its secret, so it is never indexed or sent on as a referrer.
export const metadata: Metadata = {
  title: "Potted dock",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function DockLayout({ children }: { children: React.ReactNode }) {
  return children;
}
