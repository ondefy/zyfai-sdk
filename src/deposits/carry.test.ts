import { describe, expect, it } from "vitest";
import { assertCarryAmount, assertCarryLtv, carryOptionsPath } from "./carry";

describe("carry input boundaries", () => {
  it("uses Base cbBTC/USDC and a fractional LTV", () => {
    expect(carryOptionsPath(0.5, "safe")).toBe("/carry-trade/safe?chainId=8453&collateralAsset=CBBTC&borrowAsset=USDC&ltv=0.5");
  });
  it("rejects invalid raw collateral and LTV", () => {
    for (const value of ["0", "-1", "1.5", "1e8", ""]) expect(() => assertCarryAmount(value)).toThrow();
    for (const value of [0, 0.81, 50, NaN, Infinity]) expect(() => assertCarryLtv(value)).toThrow();
    expect(() => assertCarryAmount("100000000")).not.toThrow();
  });
});
