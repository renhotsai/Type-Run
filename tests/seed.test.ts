import { describe, expect, it } from "vitest";
import { seedFromUrl, urlWithSeed, urlWithoutSeed } from "../src/seed";

const page = "https://example.com/play?lang=zh";

describe("seed links", () => {
  it("round-trips every size of seed and keeps the rest of the URL", () => {
    for (const seed of [0, 1, 35, 123456789, 0xffffffff]) {
      const link = urlWithSeed(page, seed);
      expect(seedFromUrl(link)).toBe(seed);
      expect(urlWithoutSeed(link)).toBe(page);
    }
  });

  it("treats missing, malformed and too large seeds as no seed", () => {
    for (const query of ["", "?seed=", "?seed=-1", "?seed=1.5", "?seed=zzzzzzz", "?seed=12345678", "?seed=%3Cb%3E"]) {
      expect(seedFromUrl(`https://example.com/${query}`), query).toBeNull();
    }
  });
});
