import type {
  NestedSafeOnboardingStep,
  PortfolioDetailed,
  SmartWalletResponse,
} from "../types";

export type NestedSafeOnboardingFlags = {
  isNestedOwner: boolean;
  childRegistered: boolean;
  childDeployed: boolean;
  sessionActive: boolean;
  hasPortfolioBalance: boolean;
};

export type NestedSafeOnboardingStatus = NestedSafeOnboardingFlags & {
  suggestedStep: NestedSafeOnboardingStep;
  child: SmartWalletResponse | null;
};

function positiveAmount(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "0" || trimmed === "0x" || trimmed === "0x0") {
    return false;
  }
  try {
    if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) {
      return BigInt(trimmed) > 0n;
    }
    if (/^\d+$/.test(trimmed)) return BigInt(trimmed) > 0n;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric > 0;
  } catch {
    return false;
  }
}

/** True when the child Safe has positions or idle balances the agent can withdraw. */
export function portfolioHasWithdrawableBalance(
  portfolio: PortfolioDetailed | undefined,
): boolean {
  if (!portfolio) return false;
  if (portfolio.hasBalance) return true;
  const buckets = [
    ...Object.values(portfolio.portfolioByAssetType ?? {}),
    ...Object.values(portfolio.portfolioByChain ?? {}).flatMap((byAsset) =>
      Object.values(byAsset),
    ),
  ];
  if (
    buckets.some(
      (entry) =>
        positiveAmount(entry.balance) || positiveAmount(entry.balanceWithFee),
    )
  ) {
    return true;
  }
  if (
    (portfolio.positions ?? []).some(
      (slot) =>
        positiveAmount(slot.underlyingAmountWithFee) ||
        positiveAmount(slot.underlyingAmount) ||
        positiveAmount(slot.amount),
    )
  ) {
    return true;
  }
  return (portfolio.staleBalances ?? []).some((stale) =>
    positiveAmount(stale.balance),
  );
}

/**
 * Pure onboarding step from flags already fetched from chain and the execution API.
 * Wallet connect stays integrator-side (Reown, Safe App, etc.).
 */
export function deriveNestedSafeOnboardingStep(
  flags: NestedSafeOnboardingFlags,
): NestedSafeOnboardingStep {
  if (!flags.isNestedOwner) return "deploy";
  if (!flags.childRegistered || !flags.childDeployed) return "deploy";
  if (!flags.sessionActive) return "register";
  if (!flags.hasPortfolioBalance) return "deposit";
  if (flags.hasPortfolioBalance) return "withdraw";
  return "ready";
}

export function buildNestedSafeOnboardingStatus(
  flags: NestedSafeOnboardingFlags,
  child: SmartWalletResponse | null,
): NestedSafeOnboardingStatus {
  return {
    ...flags,
    child,
    suggestedStep: deriveNestedSafeOnboardingStep(flags),
  };
}