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
/** 0.1 USDC. Same cap as the other Base smokes. */
const DEPOSIT_AMOUNT = 100_000n;

const TRANSFER_EVENT = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);

describeIntegrationSuite(
  "nested-safe-deposit",
  {
    spendProfile: "spends_funds",
    timeout: 1_500_000,
    additionalSkipReason: skipNestedSafeAddressReason,
  },
  () => {
    it("deposits from a threshold-1 parent Safe and withdraws back to that Safe", async () => {
      const parent = getAddress(process.env.NESTED_SAFE_ADDRESS!);
      const { provider, ownerAddress } = await createNestedSafeDepositProvider(
        base,
      );
      const sdk = new ZyfaiSDK(integrationSdkConfig());
      const connected = await sdk.connectAccount(provider, CHAIN_ID);

      expect(getAddress(connected)).toBe(parent);
      expect(getAddress(connected)).not.toBe(ownerAddress);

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
      expect(getAddress(sent.smartWallet)).not.toBe(parent);
      expect(sent.registration.id.length).toBeGreaterThan(0);

      const publicClient = createPublicClient({ chain: base, transport: http() });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: sent.txHash as Hex,
      });
      expect(receipt.status).toBe("success");

      const child = getAddress(sent.smartWallet);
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

      expect(
        await publicClient.readContract({
          address: token,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [parent],
        }),
      ).toBe(parentBefore + returnedAmount);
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
        txHash: sent.txHash,
        depositId: sent.registration.id,
        depositAmount: DEPOSIT_AMOUNT.toString(),
        acceptanceMs,
        creditMs,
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
