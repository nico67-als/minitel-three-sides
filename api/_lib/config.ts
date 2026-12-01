// Fixed feed list. Never built from user input.
export type Outlet = "nyt" | "hill" | "fox";

export const FEEDS: Record<Outlet, readonly string[]> = {
  nyt: [
    "https://rss.nytimes.com/services/xml/rss/nyt/US.xml",
    "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml",
    "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
  ],
  hill: ["https://thehill.com/feed/"],
  fox: [
    "https://moxie.foxnews.com/google-publisher/politics.xml",
    "https://moxie.foxnews.com/google-publisher/us.xml",
    "https://moxie.foxnews.com/google-publisher/world.xml",
  ],
};

export const FEED_TIMEOUT_MS = 5000;
export const WINDOW_MS = 24 * 60 * 60 * 1000;
