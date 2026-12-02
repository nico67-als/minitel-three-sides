import { describe, expect, it } from "vitest";
import { handshakeScript, totalSeconds } from "./modem";

describe("handshakeScript", () => {
  it("lasts a few seconds and only uses the two V.23 tones (or silence)", () => {
    const s = handshakeScript();
    expect(totalSeconds(s)).toBeGreaterThan(2);
    expect(totalSeconds(s)).toBeLessThan(6);
    expect(s.every((x) => [0, 1300, 2100].includes(x.freq) && x.seconds > 0)).toBe(true);
  });

  it("is the same every time", () => {
    expect(handshakeScript()).toEqual(handshakeScript());
  });
});
