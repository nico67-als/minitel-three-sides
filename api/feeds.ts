import { fetchAllFeeds } from "./_lib/feeds.js";

export async function GET(): Promise<Response> {
  const result = await fetchAllFeeds();
  // Shorter CDN cache when a feed failed, so the next request can retry sooner.
  const cache = result.errors.length
    ? "public, s-maxage=60, stale-while-revalidate=300"
    : "public, s-maxage=600, stale-while-revalidate=3600";
  return Response.json(result, { headers: { "Cache-Control": cache } });
}
