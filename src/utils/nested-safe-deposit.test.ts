import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { Address, PublicClient } from "viem";
import {
  assertParentSafeDeployedOnChain,
  safeTxServiceNetworkName,
} from "./nested-safe-deposit";

const PARENT = "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f" as Address;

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