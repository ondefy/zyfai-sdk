import { describe, expect, it } from "vitest";
import {
  assessmentLevel,
  assessPool,
  stripRiskMetricSeries,
  type CollateralTier,
} from "./pool-assessment";

const empty: Record<string, CollateralTier> = {};

const healthy = {
  tvlStability: true as const,
  tvlApyCombinedRisk: true as const,
  tvlUsd: 2_000_000,
  strategyType: "safe" as const,
  collateralSymbols: ["USDC"],
};

describe("assessmentLevel", () => {
  it("follows the dashboard bands", () => {
    expect(assessmentLevel(0)).toBe("Excellent");
    expect(assessmentLevel(2)).toBe("Good");
    expect(assessmentLevel(4)).toBe("Fair");
    expect(assessmentLevel(5)).toBe("Review");
  });
});

describe("assessPool", () => {
  it("scores a stable conservative pool as Excellent", () => {
    const score = assessPool(healthy, { USDC: "conservative" });
    expect(score.failedChecks).toBe(0);
    expect(score.assessmentLevel).toBe("Excellent");
  });

  it("scores two failed base checks as Good", () => {
    const score = assessPool(
      {
        ...healthy,
        tvlStability: false,
        tvlUsd: 0,
        collateralSymbols: [],
        tvlApyCombinedRisk: null,
      },
      empty,
    );
    expect(score.failedChecks).toBe(2);
    expect(score.totalChecks).toBe(2);
    expect(score.assessmentLevel).toBe("Good");
  });

  it("fails risky and unreviewed collateral, and yield maxxing outside async", () => {
    expect(
      assessPool(
        { ...healthy, collateralSymbols: ["PT-sUSDai-18JUN2026"] },
        { SUSDAI: "risky" },
      ).failedChecks,
    ).toBe(1);
    expect(
      assessPool(
        { ...healthy, strategyType: "degen", collateralSymbols: ["XYZ"] },
        { XYZ: "yieldMaxing" },
      ).assessmentLevel,
    ).toBe("Good");
    expect(
      assessPool(
        { ...healthy, strategyType: "async", collateralSymbols: ["XYZ"] },
        { XYZ: "yieldMaxing" },
      ).failedChecks,
    ).toBe(0);
  });

  it("scores every applicable check failing as Fair", () => {
    const score = assessPool(
      {
        tvlStability: false,
        tvlApyCombinedRisk: false,
        tvlUsd: 0,
        strategyType: "safe",
        collateralSymbols: ["UNKNOWN"],
      },
      empty,
    );
    expect(score.failedChecks).toBe(4);
    expect(score.assessmentLevel).toBe("Fair");
  });
});

describe("stripRiskMetricSeries", () => {
  it("removes dailyReturns and apyData from the data object", () => {
    const stripped = stripRiskMetricSeries({
      success: true,
      data: {
        volatility: 0.2,
        dailyReturns: [1, 2],
        apyData: [{ date: "2026-01-01" }],
        dataPoints: 2,
      },
    });
    expect(stripped.data).toEqual({ volatility: 0.2, dataPoints: 2 });
  });
});
