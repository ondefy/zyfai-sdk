import { describe, expect, it } from "vitest";
import {
  buildNestedSafeOnboardingStatus,
  deriveNestedSafeOnboardingStep,
  portfolioHasWithdrawableBalance,
} from "./nested-safe-onboarding";

describe("deriveNestedSafeOnboardingStep", () => {
  const nestedBase = {
    isNestedOwner: true,
    childRegistered: true,
    childDeployed: true,
    sessionActive: true,
    hasPortfolioBalance: false,
  };

  it("suggests deploy when child is missing or not on chain", () => {
    expect(
      deriveNestedSafeOnboardingStep({
        ...nestedBase,
        childRegistered: false,
        childDeployed: false,
      }),
    ).toBe("deploy");
    expect(
      deriveNestedSafeOnboardingStep({
        ...nestedBase,
        childDeployed: false,
      }),
    ).toBe("deploy");
  });

  it("suggests register when session is inactive", () => {
    expect(
      deriveNestedSafeOnboardingStep({
        ...nestedBase,
        sessionActive: false,
      }),
    ).toBe("register");
  });

  it("suggests deposit then withdraw when funded", () => {
    expect(deriveNestedSafeOnboardingStep(nestedBase)).toBe("deposit");
    expect(
      deriveNestedSafeOnboardingStep({
        ...nestedBase,
        hasPortfolioBalance: true,
      }),
    ).toBe("withdraw");
  });
});

describe("portfolioHasWithdrawableBalance", () => {
  it("reads hasBalance and hex positions", () => {
    expect(portfolioHasWithdrawableBalance({ hasBalance: true })).toBe(true);
    expect(
      portfolioHasWithdrawableBalance({
        positions: [{ underlyingAmount: "0x98967f" }],
      }),
    ).toBe(true);
    expect(portfolioHasWithdrawableBalance({ positions: [] })).toBe(false);
  });
});

describe("buildNestedSafeOnboardingStatus", () => {
  it("attaches child wallet and suggested step", () => {
    const child = {
      address: "0x00000000000000000000000000000000000000c1",
      isDeployed: true,
      isOwner: true,
    } as const;
    const status = buildNestedSafeOnboardingStatus(
      {
        isNestedOwner: true,
        childRegistered: true,
        childDeployed: true,
        sessionActive: true,
        hasPortfolioBalance: true,
      },
      child,
    );
    expect(status.suggestedStep).toBe("withdraw");
    expect(status.child).toBe(child);
  });
});