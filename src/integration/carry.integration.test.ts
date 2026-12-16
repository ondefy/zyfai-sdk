import { expect, it } from "vitest";
import {
  describeIntegrationSuite,
  integrationSdkConfig,
  logIntegrationEvidence,
} from "./utils";

const CHAIN_ID = 8453;
const CARRY_LTV = 0.5;
const CARRY_STRATEGY = "safe" as const;

/**
 * Carry discovery (defi-api) plus owner-authenticated position read (execution API).
 * Does not broadcast cbBTC; full deposit flow requires explicit on-chain approval.
 */
describeIntegrationSuite("carry", { spendProfile: "readonly" }, () => {
  it("discovers carry routes and reads the owner carry book", async () => {
    const { ZyfaiSDK } = await import("../core/ZyfaiSDK");

    const sdk = new ZyfaiSDK(integrationSdkConfig());

    const discoveryStart = Date.now();
    const options = await sdk.getCarryOpportunities({
      ltv: CARRY_LTV,
      strategy: CARRY_STRATEGY,
    });
    const discoveryMs = Date.now() - discoveryStart;

    expect(Array.isArray(options)).toBe(true);
    if (options.length > 0) {
      const first = options[0]!;
      expect(first.chainId).toBe(CHAIN_ID);
      expect(first.ltv).toBeCloseTo(CARRY_LTV, 5);
      expect(first.collateral.asset).toBeTruthy();
      expect(typeof first.netApy).toBe("number");
      expect(first.borrow.executable).toBeDefined();
    }

    const userAddress = await sdk.connectAccount(process.env.PRIVATE_KEY!, CHAIN_ID);

    const positionStart = Date.now();
    const settings = await sdk.getCarryPosition(userAddress);
    const positionReadMs = Date.now() - positionStart;

    expect(settings.carryStrategy).toBeTruthy();
    expect(settings.chains).toContain(CHAIN_ID);
    expect(Array.isArray(settings.protocols)).toBe(true);
    if (settings.position) {
      expect(settings.position.productType).toBe("carry");
      expect(settings.position.chainId).toBe(CHAIN_ID);
      expect(
        [
          "awaiting_funds",
          "expired",
          "opening",
          "open",
          "failed",
          "closing",
          "closed",
        ],
      ).toContain(settings.position.status);
    }

    logIntegrationEvidence("carry", {
      chainId: CHAIN_ID,
      userAddress,
      carryLtv: CARRY_LTV,
      carryStrategy: CARRY_STRATEGY,
      opportunityCount: options.length,
      sampleOptionId: options[0]?.id ?? null,
      hasCarryPosition: settings.position !== null,
      carryPositionStatus: settings.position?.status ?? null,
      carryPositionMode: settings.position?.mode ?? null,
      discoveryMs,
      positionReadMs,
    });
  });
});