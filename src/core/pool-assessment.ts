/**
 * Dashboard-style pool assessment.
 * Checks match zyfai-risk-dashboard src/lib/scoring.ts: tvlStability,
 * apyTvlStability, tvlLindy, and riskyCollateral. Bands are 0 Excellent,
 * at most 2 Good, at most 4 Fair, otherwise Review.
 */

export type CollateralTier =
  | "conservative"
  | "aggressive"
  | "yieldMaxing"
  | "risky"
  | "unreviewed";

export type PoolStrategyType = "safe" | "degen" | "async";

export type AssessmentLevel = "Excellent" | "Good" | "Fair" | "Review";

export interface PoolAssessmentInput {
  tvlStability: boolean | null;
  tvlApyCombinedRisk: boolean | null;
  tvlUsd: number;
  strategyType: PoolStrategyType;
  collateralSymbols?: string[];
}

export interface PoolAssessment {
  assessmentLevel: AssessmentLevel;
  failedChecks: number;
  totalChecks: number;
  passedChecks: number;
}

export function assessmentLevel(failedChecks: number): AssessmentLevel {
  if (failedChecks === 0) return "Excellent";
  if (failedChecks <= 2) return "Good";
  if (failedChecks <= 4) return "Fair";
  return "Review";
}

/** Pendle PT symbols are reviewed by the underlying after "PT-". */
export function reviewSymbol(symbol: string): string {
  const pt = /^PT-([^-\s]+)/i.exec(symbol);
  return (pt ? pt[1] : symbol).toUpperCase();
}

export function isRiskyCollateral(
  status: CollateralTier,
  strategyType: PoolStrategyType,
): boolean {
  if (status === "risky" || status === "unreviewed") return true;
  if (status === "yieldMaxing") return strategyType !== "async";
  return false;
}

export function assessPool(
  pool: PoolAssessmentInput,
  statuses: Record<string, CollateralTier>,
): PoolAssessment {
  let totalChecks = 2;
  let failedChecks = 0;

  if (pool.tvlStability !== true) failedChecks++;
  const tvlThreshold = pool.strategyType === "safe" ? 1_000_000 : 250_000;
  if ((pool.tvlUsd ?? 0) < tvlThreshold) failedChecks++;

  if (pool.tvlApyCombinedRisk === true || pool.tvlApyCombinedRisk === false) {
    totalChecks++;
    if (!pool.tvlApyCombinedRisk) failedChecks++;
  }

  const symbols = pool.collateralSymbols ?? [];
  if (symbols.length > 0) {
    totalChecks++;
    const risky = symbols.some((symbol) => {
      const status = statuses[reviewSymbol(symbol)] ?? "unreviewed";
      return isRiskyCollateral(status, pool.strategyType);
    });
    if (risky) failedChecks++;
  }

  return {
    assessmentLevel: assessmentLevel(failedChecks),
    failedChecks,
    totalChecks,
    passedChecks: totalChecks - failedChecks,
  };
}

const SERIES_FIELDS = ["dailyReturns", "apyData"] as const;

/** Drop per-pool time series before the value is returned to a tool caller. */
export function stripRiskMetricSeries<T>(body: T): T {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  const data = record.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return body;
  const nextData = { ...(data as Record<string, unknown>) };
  for (const field of SERIES_FIELDS) delete nextData[field];
  return { ...record, data: nextData } as T;
}
