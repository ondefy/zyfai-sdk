import { describe, expect, it } from "vitest";

import { isMainnetMinPortfolioExempt } from "./min-portfolio-exempt";

describe("isMainnetMinPortfolioExempt", () => {
  it("waives mainnet minimum for Owney nested Safe test treasury", () => {
    const parent = "0x7EE3f9fEc0308F83f0f4319ea1515e80ABc3F05c";
    const child = "0x29Ed9c1D69406dDB0f6D65084A9167FeDc471839";

    expect(isMainnetMinPortfolioExempt(1, parent)).toBe(true);
    expect(isMainnetMinPortfolioExempt(1, parent, child)).toBe(true);
    expect(isMainnetMinPortfolioExempt(1, child)).toBe(true);
  });

  it("does not waive on L2 or for unrelated addresses", () => {
    expect(
      isMainnetMinPortfolioExempt(
        8453,
        "0x7EE3f9fEc0308F83f0f4319ea1515e80ABc3F05c",
      ),
    ).toBe(false);
    expect(
      isMainnetMinPortfolioExempt(1, "0x0000000000000000000000000000000000000001"),
    ).toBe(false);
  });
});