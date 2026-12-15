import { auth } from "@clerk/nextjs/server";

/**
 * A project's live events from Org Brain (web-api.md §5), on this app's own address.
 *
 * The browser's EventSource can't send an `Authorization` header, so this route adds the
 * signed-in person's Clerk token and passes Org Brain's stream through unchanged. The
 * browser reconnects on its own when Org Brain ends the stream (every few minutes), and
 * sends `Last-Event-ID`, which goes on to Org Brain so nothing is lost or sent twice.
 */
const ORG_BRAIN_API = (process.env.WEWEBPLUS_API_ORIGIN ?? "https://wewebplus-software-factory.vercel.app/eve/specification/v1").replace(/\/+$/, "");

/** Org Brain ends its stream after about 4½ minutes; this route may run a little longer. */
export const maxDuration = 300;

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { getToken } = await auth();
  const token = await getToken();
  if (!token)
    return Response.json(
      {
        error: {
          code: "unauthenticated",
          message: "Sign in to use Org Brain.",
        },
      },
      { status: 401 },
    );

  const params = new URL(request.url).searchParams;
  // `after`: the last message the page has read, so Org Brain sends only newer ones (#148).
  const query = new URLSearchParams();
  for (const key of ["org", "after"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const target = `${ORG_BRAIN_API}/web/projects/${encodeURIComponent(id)}/events${query.size ? `?${query}` : ""}`;
  const lastEventId = request.headers.get("last-event-id");
  const upstream = await fetch(target, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "text/event-stream",
      ...(lastEventId && { "Last-Event-ID": lastEventId }),
    },
    signal: request.signal,
    cache: "no-store",
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      },
    });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
