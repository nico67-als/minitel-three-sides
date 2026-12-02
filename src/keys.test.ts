import { expect, it } from "vitest";
import { mapKey } from "./keys";

it("maps physical keys to function keys", () => {
  expect(mapKey("Enter")).toBe("ENVOI");
  expect(mapKey("ArrowRight")).toBe("SUITE");
  expect(mapKey("ArrowLeft")).toBe("RETOUR");
  expect(mapKey("Escape")).toBe("SOMMAIRE");
  expect(mapKey("F1")).toBe("GUIDE");
  expect(mapKey("?")).toBe("GUIDE");
  expect(mapKey("F9")).toBe("CONNEXION");
});

it("ignores other keys, including object prototype names", () => {
  expect(mapKey("a")).toBeNull();
  expect(mapKey("constructor")).toBeNull();
});

it("maps Backspace to CORRECTION and Delete to ANNULATION", () => {
  expect(mapKey("Backspace")).toBe("CORRECTION");
  expect(mapKey("Delete")).toBe("ANNULATION");
});
