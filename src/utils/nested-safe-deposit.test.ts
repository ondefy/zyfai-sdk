import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { Address, PublicClient } from "viem";
import {
  type MultisigTransaction,
  assertParentSafeDeployedOnChain,
  findSafeTransferByHash,
  findSafeTransferProposal,
  safeTxServiceNetworkName,
  waitForSafeTransferExecution,
  waitForExactSafeDepositExecution,
} from "./nested-safe-deposit";

const PARENT = "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f" as Address;
const CHILD = "0x00000000000000000000000000000000000000c1" as Address;
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as Address;
const USDT = "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" as Address;
const AMOUNT = 1_000_000n;
const ON_CHAIN_HASH = `0x${"ab".repeat(32)}` as const;

describe("assertParentSafeDeployedOnChain", () => {
  it("throws when parent Safe has no code on the chain", async () => {
    const client = {
      getCode: vi.fn().mockResolvedValue("0x"),
    } as unknown as PublicClient;

    await expect(
      assertParentSafeDeployedOnChain(PARENT, client, 8453),
    ).rejects.toThrow(/has no code on chain 8453/);
  });

  it("passes when code is present", async () => {
    const client = {
      getCode: vi.fn().mockResolvedValue("0x1234"),
    } as unknown as PublicClient;

    await expect(
      assertParentSafeDeployedOnChain(PARENT, client, 1),
    ).resolves.toBeUndefined();
  });
});

describe("safeTxServiceNetworkName", () => {
  it("maps Ethereum mainnet", () => {
    expect(safeTxServiceNetworkName(1)).toBe("eth");
  });
});

function transfer(
  overrides: Partial<MultisigTransaction> & { to: string; recipient: string },
): MultisigTransaction {
  const { recipient, ...rest } = overrides;
  return {
    safeTxHash: `0x${"11".repeat(32)}`,
    transactionHash: ON_CHAIN_HASH,
    isExecuted: true,
    isSuccessful: true,
    executionDate: new Date().toISOString(),
    dataDecoded: {
      method: "transfer",
      parameters: [
        { name: "to", type: "address", value: recipient },
        { name: "value", type: "uint256", value: AMOUNT.toString() },
      ],
    },
    ...rest,
  };
}

function mockList(results: MultisigTransaction[]) {
  return vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ results }) });
}

describe("findSafeTransferProposal", () => {
  const scan = (results: MultisigTransaction[], since?: Date) => {
    vi.stubGlobal("fetch", mockList(results));
    return findSafeTransferProposal({
      parentSafe: PARENT,
      childSafe: CHILD,
      chainId: 8453,
      tokenAddress: USDC,
      amount: AMOUNT,
      since,
    });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("matches a transfer of the requested token", async () => {
    const found = await scan([transfer({ to: USDC, recipient: CHILD })]);
    expect(found?.transactionHash).toBe(ON_CHAIN_HASH);
    expect(found?.isExecuted).toBe(true);
  });

  it("ignores the same amount sent to the child in another token", async () => {
    expect(await scan([transfer({ to: USDT, recipient: CHILD })])).toBeNull();
  });

  it("ignores the same token and amount sent elsewhere", async () => {
    expect(await scan([transfer({ to: USDC, recipient: PARENT })])).toBeNull();
  });

  it("ignores a different amount", async () => {
    const other = transfer({ to: USDC, recipient: CHILD });
    other.dataDecoded!.parameters![1].value = "999";
    expect(await scan([other])).toBeNull();
  });

  it("ignores a transfer executed before the window", async () => {
    const old = transfer({
      to: USDC,
      recipient: CHILD,
      executionDate: "2024-01-01T00:00:00Z",
    });
    const since = new Date(Date.now() - 60_000);
    expect(await scan([old], since)).toBeNull();
    expect(await scan([old])).not.toBeNull();
  });

  it("reports a proposal still collecting signatures as not executed", async () => {
    const pending = transfer({
      to: USDC,
      recipient: CHILD,
      isExecuted: false,
      isSuccessful: null,
      transactionHash: null,
      executionDate: null,
      submissionDate: new Date().toISOString(),
    });
    const found = await scan([pending]);
    expect(found?.isExecuted).toBe(false);
    expect(found?.safeTxHash).toBe(pending.safeTxHash);
  });

  it("rejects a chain with no Safe Transaction Service", async () => {
    await expect(
      findSafeTransferProposal({
        parentSafe: PARENT,
        childSafe: CHILD,
        chainId: 999999,
        tokenAddress: USDC,
      }),
    ).rejects.toThrow(/no Safe Transaction Service/);
  });
});

describe("findSafeTransferByHash", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null when the service does not know the hash", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    const found = await findSafeTransferByHash({
      chainId: 8453,
      safeTxHash: ON_CHAIN_HASH,
    });
    expect(found).toBeNull();
  });

  it("surfaces a reverted Safe transaction instead of registering it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          safeTxHash: ON_CHAIN_HASH,
          transactionHash: ON_CHAIN_HASH,
          isExecuted: true,
          isSuccessful: false,
        }),
      }),
    );
    await expect(
      findSafeTransferByHash({ chainId: 8453, safeTxHash: ON_CHAIN_HASH }),
    ).rejects.toThrow(/reverted on-chain/);
  });
});

describe("waitForSafeTransferExecution", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fails fast on a chain with no Safe Transaction Service", async () => {
    await expect(
      waitForSafeTransferExecution({
        parentSafe: PARENT,
        childSafe: CHILD,
        chainId: 999999,
        tokenAddress: USDC,
        amount: AMOUNT,
      }),
    ).rejects.toThrow(/no Safe Transaction Service/);
  });

  it("returns the on-chain hash once the proposal is executed", async () => {
    vi.stubGlobal(
      "fetch",
      mockList([transfer({ to: USDC, recipient: CHILD })]),
    );
    await expect(
      waitForSafeTransferExecution({
        parentSafe: PARENT,
        childSafe: CHILD,
        chainId: 8453,
        tokenAddress: USDC,
        amount: AMOUNT,
        timeoutMs: 1,
        pollMs: 1,
      }),
    ).resolves.toBe(ON_CHAIN_HASH);
  });

  it("times out without adopting a pending proposal", async () => {
    vi.stubGlobal(
      "fetch",
      mockList([
        transfer({
          to: USDC,
          recipient: CHILD,
          isExecuted: false,
          transactionHash: null,
        }),
      ]),
    );
    await expect(
      waitForSafeTransferExecution({
        parentSafe: PARENT,
        childSafe: CHILD,
        chainId: 8453,
        tokenAddress: USDC,
        amount: AMOUNT,
        timeoutMs: 1,
        pollMs: 1,
      }),
    ).rejects.toThrow(/Timed out waiting for Safe transfer/);
  });
});
describe("waitForExactSafeDepositExecution", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never searches by transfer amount when the proposal is not indexed", async () => {
    const proposalHash = `0x${"22".repeat(32)}` as const;
    const fetch = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetch);
    const publicClient = {
      getTransactionReceipt: vi.fn().mockRejectedValue(new Error("not mined")),
    } as unknown as PublicClient;
    await expect(waitForExactSafeDepositExecution({
      parentSafe: PARENT, childSafe: CHILD, chainId: 8453,
      tokenAddress: USDC, amount: AMOUNT, proposalHash, publicClient,
      timeoutMs: 1, pollMs: 1,
    })).rejects.toThrow(proposalHash);
    expect(fetch).toHaveBeenCalled();
    for (const [url] of fetch.mock.calls) {
      expect(url).toContain(`/multisig-transactions/${proposalHash}/`);
    }
  });

  it("rejects a successful receipt without the specified transfer", async () => {
    const publicClient = {
      getTransactionReceipt: vi.fn().mockResolvedValue({ status: "success", logs: [] }),
    } as unknown as PublicClient;
    await expect(waitForExactSafeDepositExecution({
      parentSafe: PARENT, childSafe: CHILD, chainId: 8453, tokenAddress: USDC,
      amount: AMOUNT, proposalHash: ON_CHAIN_HASH, publicClient,
    })).rejects.toThrow("does not contain the expected parent-to-child transfer");
  });
});
