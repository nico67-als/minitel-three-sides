export type FunctionKey = "ENVOI" | "SUITE" | "RETOUR" | "SOMMAIRE" | "GUIDE" | "CONNEXION" | "CORRECTION" | "ANNULATION";

/** Labels with their English hint, as shown on the key bar. */
export const KEY_LABELS: Record<FunctionKey, string> = {
  SOMMAIRE: "SOMMAIRE ▸ index",
  RETOUR: "RETOUR ▸ prev",
  SUITE: "SUITE ▸ next",
  GUIDE: "GUIDE ▸ help",
  ENVOI: "ENVOI ▸ send",
  CORRECTION: "CORRECTION ▸ del",
  ANNULATION: "ANNULATION ▸ cancel",
  CONNEXION: "CONNEXION/FIN ▸ connect",
};

const KEY_MAP: Record<string, FunctionKey> = {
  Enter: "ENVOI",
  ArrowRight: "SUITE",
  ArrowLeft: "RETOUR",
  Escape: "SOMMAIRE",
  F1: "GUIDE",
  "?": "GUIDE",
  F9: "CONNEXION",
  Backspace: "CORRECTION",
  Delete: "ANNULATION",
};

/** Map a KeyboardEvent.key value to a Minitel function key, or null. */
export function mapKey(key: string): FunctionKey | null {
  return Object.hasOwn(KEY_MAP, key) ? (KEY_MAP[key] ?? null) : null;
}
