import type { FunctionKey } from "./keys";

export type View = "welcome" | "index" | "help" | "page";

export interface State {
  connected: boolean;
  view: View;
  page: number;
  pageCount: number;
}

export const initialState = (pageCount: number): State => ({
  connected: false,
  view: "welcome",
  page: 0,
  pageCount,
});

/** Pure navigation: next state after a function key. */
export function reduce(s: State, key: FunctionKey): State {
  if (key === "CONNEXION") {
    return s.connected
      ? { ...s, connected: false, view: "welcome", page: 0 }
      : { ...s, connected: true, view: "welcome", page: 0 };
  }
  if (!s.connected) return s;

  const last = Math.max(0, s.pageCount - 1);
  switch (key) {
    case "SOMMAIRE":
      return { ...s, view: "index" };
    case "GUIDE":
      return { ...s, view: "help" };
    case "ENVOI":
      return s.view === "help" ? { ...s, view: "index" } : { ...s, view: "page", page: 0 };
    case "SUITE":
      return s.view === "page"
        ? { ...s, page: Math.min(last, s.page + 1) }
        : { ...s, view: "page", page: 0 };
    case "RETOUR":
      if (s.view === "page") return { ...s, page: Math.max(0, s.page - 1) };
      return s.view === "help" ? { ...s, view: "index" } : s;
  }
}
