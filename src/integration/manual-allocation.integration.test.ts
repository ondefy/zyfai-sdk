import { expect, it } from "vitest";
import { getAddress } from "viem";
import { base } from "viem/chains";
import { getDefaultTokenAddress } from "../config/chains";
import { ZyfaiSDK } from "../core/ZyfaiSDK";
import type { AssetTypeSettingsRow } from "../types";
import {
  FRESH_FUNDED_USER_USDC_AMOUNT,
  describeIntegrationSuite,
  integrationFreshUserSdkConfig,
  integrationManualUsdcTargets,
  integrationSdkConfig,
  logIntegrationEvidence,
  setupFreshFundedUser,
  waitForIntegrationManualPool,
} from "./utils";

const CHAIN_ID = 8453;
const ASSET = "USDC";
const ASSET_TYPE = "usdc";

describeIntegrationSuite(
  "manual-allocation",
  {
    spendProfile: "spends_funds",
    credentialGate: "fresh_user",
    timeout: 900_000,
  },
  () => {
    it("deposits real USDC, then moves it between two vaults with manual allocation", async () => {
      const catalog = new ZyfaiSDK({
        ...integrationSdkConfig(),
        dataApiUrl:
          process.env.ZYFAI_DATA_API_URL?.trim() ||
          "https://staging-defiapi.zyf.ai",
      });
      const [firstPool, secondPool] = await integrationManualUsdcTargets(
        catalog,
        CHAIN_ID,
      );
      const token = getAddress(getDefaultTokenAddress(CHAIN_ID));
      const user = await setupFreshFundedUser({
        chain: base,
        token,
        depositAmount: FRESH_FUNDED_USER_USDC_AMOUNT,
        fundingEthAmount: 0n,
        clientName: `manual-allocation-${Date.now()}`,
      });
      const sdk = new ZyfaiSDK(integrationFreshUserSdkConfig(user.apiKey));
      const owner = await sdk.connectAccount(user.privateKey, CHAIN_ID);

      const savedFirst = await sdk.setManualAllocation({
        assetType: ASSET_TYPE,
        targets: [firstPool],
      });
      const settingsAfterFirst = (await sdk.getAssetTypeSettings()).find(
        (row: AssetTypeSettingsRow) => row.assetType === ASSET_TYPE,
      );

      expect(savedFirst.success).toBe(true);
      expect(settingsAfterFirst?.opportunityRebalanceEnabled).toBe(false);
      expect(settingsAfterFirst?.targets).toEqual([
        expect.objectContaining({
          pool: firstPool.pool,
          protocolId: firstPool.protocolId,
          weightBps: 10_000,
          chainId: CHAIN_ID,
        }),
      ]);

      const sent = await sdk.sendDeposit(
        owner,
        CHAIN_ID,
        FRESH_FUNDED_USER_USDC_AMOUNT.toString(),
        ASSET,
      );
      expect(sent.success).toBe(true);
      const credited = await sdk.waitForDepositCredit(
        sent.registration.id,
        CHAIN_ID,
      );
      expect(credited.balanceCredited).toBe(true);

      const firstPosition = await waitForIntegrationManualPool(
        sdk,
        owner,
        CHAIN_ID,
        firstPool.pool,
      );

      const savedSecond = await sdk.setManualAllocation({
        assetType: ASSET_TYPE,
        targets: [secondPool],
      });
      const settingsAfterSecond = (await sdk.getAssetTypeSettings()).find(
        (row: AssetTypeSettingsRow) => row.assetType === ASSET_TYPE,
      );

      expect(savedSecond.success).toBe(true);
      expect(settingsAfterSecond?.opportunityRebalanceEnabled).toBe(false);
      expect(settingsAfterSecond?.targets).toEqual([
        expect.objectContaining({
          pool: secondPool.pool,
          protocolId: secondPool.protocolId,
          weightBps: 10_000,
        }),
      ]);

      const secondPosition = await waitForIntegrationManualPool(
        sdk,
        owner,
        CHAIN_ID,
        secondPool.pool,
      );

      logIntegrationEvidence("manual-allocation", {
        chainId: CHAIN_ID,
        userAddress: owner,
        smartWallet: sent.smartWallet,
        depositTxHash: sent.txHash,
        amount: FRESH_FUNDED_USER_USDC_AMOUNT.toString(),
        firstPool: firstPool.pool,
        secondPool: secondPool.pool,
        firstPositionMs: firstPosition.elapsedMs,
        secondPositionMs: secondPosition.elapsedMs,
      });
    });
  },
);
