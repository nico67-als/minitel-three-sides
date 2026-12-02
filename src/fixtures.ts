import type { Article, Edition, Event, Outlet } from "./edition";

export const article = (outlet: Outlet, title: string, summary = "Summary of " + title): Article => ({
  outlet,
  title,
  summary,
  date: "2026-11-01T10:00:00Z",
  link: `https://www.${outlet}.example.com/news/${title.toLowerCase().replace(/\W+/g, "-")}`,
});

export function event(label: string, outlets: Outlet[]): Event {
  return { label, outlets, articles: outlets.map((o, i) => article(o, `${label}, take ${i + 1}`)) };
}

/** Two events (three outlets, two outlets) and one blind spot. */
export const EDITION: Edition = {
  events: [event("Fed holds rates", ["nyt", "hill", "fox"]), event("Storm closes airports", ["nyt", "fox"])],
  blindSpots: [event("City opens rail line", ["hill"])],
};
