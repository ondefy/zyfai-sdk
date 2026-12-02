import { expect, it } from "vitest";
import {
  createPublicClient,
  decodeEventLog,
  getAddress,
  http,
  parseAbiItem,
  type Hex,
} from "viem";
import { base } from "viem/chains";
import { ERC20_ABI } from "../config/abis";
import { getDefaultTokenAddress } from "../config/chains";
import { ZyfaiSDK } from "../core/ZyfaiSDK";
import {
  createNestedSafeDepositProvider,
  describeIntegrationSuite,
  integrationSdkConfig,
  logIntegrationEvidence,
  skipNestedSafeAddressReason,
} from "./utils";

const CHAIN_ID = 8453;
const ASSET = "USDC";
/** ~0.1 USDC. Vary raw units so repeat runs do not resume an executed Safe transfer. */
const DEPOSIT_AMOUNT = 100_000n + (BigInt(Date.now()) % 1000n);

const TRANSFER_EVENT = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);

/**
 * This file exercises a **threshold-1** parent Safe via {@link createNestedSafeDepositProvider}
 * (`NESTED_SAFE_ADDRESS` + `PRIVATE_KEY`). One owner can propose and execute every parent-Safe
 * action in-process.
 *
 * Intended nested flow (wallet pool stays off): connect as the parent Safe, `deploySafe` the
 * child Zyfai Safe and enable its session, then `sendDeposit` and `withdrawFunds` back to the
 * parent. A child that is already on chain still runs `deploySafe` (idempotent session path).
 *
 * A **2-of-4** (or any threshold > 1) parent is not automated here: one `PRIVATE_KEY` cannot
 * satisfy the Safe. Integrators connect **as the parent Safe** (WalletConnect or Safe App) and
 * co-owners supply the missing signatures outside the SDK runtime. See the skipped case below.
 */

describeIntegrationSuite(
  "nested-safe-deposit",
  {
    spendProfile: "spends_funds",
    timeout: 1_500_000,
    additionalSkipReason: skipNestedSafeAddressReason,
  },
  () => {
    /**
     * Manual / partner QA checklist for a multisig parent (e.g. 2-of-4 on Ethereum). Not
     * runnable with a single key; listed so `vitest` output surfaces the co-signing story next
     * to the threshold-1 smoke.
     */
    it.skip("2-of-4 parent Safe: where the second signature is collected", () => {
      /*
       * Setup (not createSafeOwnerProvider — it throws when threshold !== 1):
       *   const provider = await safeWalletConnector(); // WC or Safe App, eth_requestAccounts → parent Safe
       *   const sdk = new ZyfaiSDK({ ... });
       *   const parent = await sdk.connectAccount(provider, chainId);
       *   expect(parent).toBe(parentSafeAddress);
       *
       * 1) Session key (once per user) — MultiChainSession EIP-712
       *    - SDK: createSessionKey / first sendDeposit may prompt signing through the connected provider.
       *    - Signature 1: Owner A confirms in Safe App / WC (appears as a Safe transaction or typed-data sign).
       *    - Signature 2: Owner B opens the same pending item in Safe and confirms.
       *    - When threshold is met, the parent Safe produces the wrapped signature the child accepts;
       *      backend session-keys/add stores the key. No second private key in your Node process.
       *
       * 2) Each USDC deposit — ERC-20 transfer parent → child Zyfai Safe
       *    - SDK: sendDeposit(parent, chainId, amount, "USDC") proposes the transfer (safeTxHash).
       *    - Signature 1: proposer signs in the app that called sendDeposit.
       *    - Signature 2: another owner signs the pending Safe tx in Safe App.
       *    - SDK polls Safe Transaction Service until the transfer executes, then registers the deposit.
       *    - A timed-out sendDeposit can be resumed with another sendDeposit (same amount, 24h window).
       *
       * 3) Withdraw — session key on child; no extra parent-Safe multisig unless your custody flow adds it.
       *
       * Contrast with the runnable case below: threshold 1 folds (1) and (2) into createSafeOwnerProvider
       * (owner EOA signs; parent Safe execTransaction with one owner signature).
       */
    });

    it("deploys the child Safe, deposits from a threshold-1 parent, and withdraws back", async () => {
      const parent = getAddress(process.env.NESTED_SAFE_ADDRESS!);
      const { provider, ownerAddress } = await createNestedSafeDepositProvider(
        base,
      );
      const sdk = new ZyfaiSDK(integrationSdkConfig());
      const connected = await sdk.connectAccount(provider, CHAIN_ID);

      expect(getAddress(connected)).toBe(parent);
      expect(getAddress(connected)).not.toBe(ownerAddress);

      const publicClient = createPublicClient({ chain: base, transport: http() });

      const deployed = await sdk.deploySafe(parent, CHAIN_ID, undefined, true);
      expect(deployed.success).toBe(true);
      expect(deployed.status).toBe("deployed");
      expect(deployed.sessionKeyCreated).toBe(true);
      const child = getAddress(deployed.safeAddress);
      expect(child).not.toBe(parent);

      const freshDeploy = deployed.txHash !== "0x0" && deployed.txHash !== "0x";
      if (freshDeploy) {
        const deployReceipt = await publicClient.waitForTransactionReceipt({
          hash: deployed.txHash as Hex,
        });
        expect(deployReceipt.status).toBe("success");
      }

      const wallet = await sdk.getSmartWalletAddress(parent, CHAIN_ID);
      expect(getAddress(wallet.address)).toBe(child);
      expect(wallet.isDeployed).toBe(true);
      expect(wallet.isOwner).toBe(true);

      const token = getAddress(getDefaultTokenAddress(CHAIN_ID));
      const sendStart = Date.now();
      const sent = await sdk.sendDeposit(
        parent,
        CHAIN_ID,
        DEPOSIT_AMOUNT.toString(),
        ASSET,
      );
      const acceptanceMs = Date.now() - sendStart;

      expect(sent.success).toBe(true);
      expect(sent.route).toBe("direct");
      expect(sent.txHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
      expect(getAddress(sent.smartWallet)).toBe(child);
      expect(sent.registration.id.length).toBeGreaterThan(0);

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: sent.txHash as Hex,
      });
      expect(receipt.status).toBe("success");

      const transferred = receipt.logs.some((log) => {
        if (getAddress(log.address) !== token) return false;
        try {
          const decoded = decodeEventLog({
            abi: [TRANSFER_EVENT],
            data: log.data,
            topics: log.topics,
          });
          return (
            getAddress(decoded.args.from) === parent &&
            getAddress(decoded.args.to) === child &&
            decoded.args.value === DEPOSIT_AMOUNT
          );
        } catch {
          return false;
        }
      });
      expect(transferred).toBe(true);

      const creditStart = Date.now();
      const credited = await sdk.waitForDepositCredit(
        sent.registration.id,
        CHAIN_ID,
      );
      const creditMs = Date.now() - creditStart;
      expect(credited.balanceCredited).toBe(true);
      expect(credited.status).not.toBe("recovered_to_eoa");

      const positionStart = Date.now();
      const positioned = await sdk.waitForDepositPosition(
        sent.registration.id,
        CHAIN_ID,
      );
      const positionMs = Date.now() - positionStart;
      expect(
        positioned.status === "positioned" ||
          positioned.positionOutcome === "skipped",
      ).toBe(true);

      const parentBefore = await publicClient.readContract({
        address: token,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [parent],
      });
      const ownerBefore = await publicClient.readContract({
        address: token,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [ownerAddress],
      });

      const withdrawStart = Date.now();
      const withdrawn = await sdk.withdrawFunds(
        parent,
        CHAIN_ID,
        DEPOSIT_AMOUNT.toString(),
        ASSET,
      );
      expect(withdrawn.success).toBe(true);
      expect(withdrawn.lifecycle?.id).toBeTruthy();

      const settled = await sdk.waitForWithdrawSettlement(
        withdrawn.lifecycle!.id,
        CHAIN_ID,
      );
      const withdrawMs = Date.now() - withdrawStart;
      expect(settled.status).toBe("completed");
      expect(settled.syncTxHash).toMatch(/^0x[0-9a-fA-F]{64}$/);

      const withdrawReceipt = await publicClient.waitForTransactionReceipt({
        hash: settled.syncTxHash as Hex,
      });
      expect(withdrawReceipt.status).toBe("success");
      const returnedAmount = withdrawReceipt.logs.reduce((sum, log) => {
        if (getAddress(log.address) !== token) return sum;
        try {
          const decoded = decodeEventLog({
            abi: [TRANSFER_EVENT],
            data: log.data,
            topics: log.topics,
          });
          if (getAddress(decoded.args.to) !== parent) return sum;
          expect(getAddress(decoded.args.from)).toBe(child);
          expect(getAddress(decoded.args.to)).not.toBe(ownerAddress);
          return sum + decoded.args.value;
        } catch {
          return sum;
        }
      }, 0n);
      expect(returnedAmount).toBeGreaterThan(0n);

      const parentAfter = await publicClient.readContract({
        address: token,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [parent],
      });
      const parentDelta = parentAfter - parentBefore;
      expect(parentDelta).toBeGreaterThanOrEqual(returnedAmount);
      expect(parentDelta - returnedAmount).toBeLessThanOrEqual(100n);
      expect(returnedAmount).toBeLessThanOrEqual(DEPOSIT_AMOUNT);
      expect(
        await publicClient.readContract({
          address: token,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [ownerAddress],
        }),
      ).toBe(ownerBefore);

      logIntegrationEvidence("nested-safe-deposit", {
        chainId: CHAIN_ID,
        userAddress: parent,
        ownerAddress,
        smartWallet: child,
        deployTxHash: deployed.txHash,
        freshDeploy,
        txHash: sent.txHash,
        depositId: sent.registration.id,
        depositAmount: DEPOSIT_AMOUNT.toString(),
        acceptanceMs,
        creditMs,
        positionMs,
        withdrawMs,
        withdrawTxHash: settled.syncTxHash,
        withdrawAmount: returnedAmount.toString(),
        statusTransitions: {
          acceptance: sent.registration.status,
          terminal: credited.status,
          withdraw: settled.status,
        },
      });
    });
  },
);
