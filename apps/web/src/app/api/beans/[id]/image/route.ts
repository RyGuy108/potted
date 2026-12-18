import { formatUsd } from "@potted/core";
import { getBean } from "@/lib/beans";
import { utcDay } from "@/lib/format";
import { getUser } from "@/lib/service";

export const dynamic = "force-dynamic";

const escape = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

/** Cuts a title to fit the card, at a word where it can. */
function fit(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A bean's picture: a leaf-green bean on card stock, with the challenge, the climber, the day and the amount. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const bean = getBean((await params).id);
  if (!bean) return new Response("Not found", { status: 404 });
  const climber = getUser(bean.climberId)?.name ?? "A climber";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#17120e"/>
  <rect x="40" y="40" width="432" height="432" rx="6" fill="#d8d1c5"/>
  <g transform="rotate(-24 256 170)">
    <ellipse cx="256" cy="170" rx="66" ry="96" fill="#275d30"/>
    <path d="M238 104 C 222 150, 222 196, 240 238" stroke="#d8d1c5" stroke-opacity="0.55" stroke-width="7" fill="none" stroke-linecap="round"/>
  </g>
  <text x="256" y="320" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-size="28" font-weight="700" fill="#1d1712">${escape(fit(bean.title, 30))}</text>
  <text x="256" y="358" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-size="20" fill="#5a5047">${escape(fit(`${climber} · ${utcDay(bean.at)}`, 40))}</text>
  <text x="256" y="404" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-size="30" font-weight="800" fill="#1d1712">${escape(formatUsd(bean.amountMicro))} put in</text>
  <text x="256" y="446" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="16" letter-spacing="4" fill="#7a4f2c">POTTED · BEAN</text>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" } });
}
