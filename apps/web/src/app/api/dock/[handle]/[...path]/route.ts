import { handleDock } from "@/lib/dock";

export const dynamic = "force-dynamic";

// Called only by the dock page on this site, so there are no CORS headers.
// The dock's secret comes in a header, never a cookie.
async function respond(request: Request, handle: string, path: string[]) {
  let body: Record<string, unknown> = {};
  if (request.method === "POST") {
    try {
      const parsed: unknown = await request.json();
      if (typeof parsed === "object" && parsed !== null) body = parsed as Record<string, unknown>;
    } catch {
      // An empty body is fine for actions that take no input.
    }
  }
  const result = await handleDock(request.method, handle, path, body, request.headers.get("x-dock-key"));
  return Response.json(result.json, { status: result.status, headers: { "Cache-Control": "no-store" } });
}

type Context = { params: Promise<{ handle: string; path: string[] }> };

export async function GET(request: Request, { params }: Context) {
  const { handle, path } = await params;
  return respond(request, handle, path);
}

export async function POST(request: Request, { params }: Context) {
  const { handle, path } = await params;
  return respond(request, handle, path);
}
