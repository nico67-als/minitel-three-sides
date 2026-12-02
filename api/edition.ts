import { buildEdition, secondsUntilNextUtcMidnight } from "./_lib/edition.js";
import { fetchAllFeeds } from "./_lib/feeds.js";
import { claudeGrouper } from "./_lib/llm.js";

export async function GET(): Promise<Response> {
  const { articles, errors } = await fetchAllFeeds();
  try {
    const edition = await buildEdition(articles, claudeGrouper);
    // One edition per UTC day: cached until the next midnight UTC, with no stale serving after it.
    // A degraded edition (a feed failed) is cached briefly so it can recover.
    const cache = errors.length
      ? "public, s-maxage=300, stale-while-revalidate=600"
      : `public, s-maxage=${secondsUntilNextUtcMidnight(new Date())}`;
    return Response.json({ ...edition, feedErrors: errors }, { headers: { "Cache-Control": cache } });
  } catch (e) {
    console.error("edition failed:", e instanceof Error ? e.message : "unknown error");
    return Response.json({ error: "Edition unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
