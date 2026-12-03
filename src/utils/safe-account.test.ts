import { describe, expect, it, vi } from "vitest";
import { base } from "viem/chains";
import type { Address, Hex, PublicClient, WalletClient } from "viem";
import { deploySafeAccount } from "./safe-account";

const PARENT_SAFE = "0x42f686C6F8E1827b578f27e4b7b279D1E0FbB3bB" as Address;
const OWNER_EOA = "0xa8Cbc8243E4E3162A810f54D9F7E98A4D5c4f0b1" as Address;
const USER_OP_HASH = `0x${"11".repeat(32)}` as Hex;
const OWNER_SIGNATURE = `0x${"22".repeat(65)}` as Hex;

function harness(ownerCode: Hex) {
  const posted: Record<string, unknown>[] = [];
  const httpClient = {
    post: async (_url: string, body: Record<string, unknown>) => {
      posted.push(body);
      return posted.length === 1
        ? { success: true, status: "prepared", userOpHashToSign: USER_OP_HASH }
        : { success: true, status: "deployed", safeAddress: PARENT_SAFE };
    },
  };
  const publicClient = {
    getCode: async () => ownerCode,
  } as unknown as PublicClient;
  const owner = {
    account: { address: OWNER_EOA },
    signMessage: async () => OWNER_SIGNATURE,
  } as unknown as WalletClient;
  return { posted, httpClient, publicClient, owner };
}

describe("deploySafeAccount signature envelope", () => {
  it("wraps the signature as a Safe contract signature when the owner is a contract", async () => {
    const { posted, httpClient, publicClient, owner } = harness("0x6080" as Hex);

    await deploySafeAccount({
      owner,
      safeOwnerAddress: PARENT_SAFE,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
    });

    const submitted = (posted[1]!.userOpSignature as Hex).toLowerCase();
    // r = parent Safe, s = offset 65, v = 0, then the length-prefixed inner signature.
    expect(submitted).toBe(
      `0x${PARENT_SAFE.slice(2).toLowerCase().padStart(64, "0")}` +
        `${(65).toString(16).padStart(64, "0")}00` +
        `${(65).toString(16).padStart(64, "0")}${OWNER_SIGNATURE.slice(2)}`,
    );
  });

  it("still deploys when the owner code read fails", async () => {
    const { posted, httpClient, owner } = harness("0x" as Hex);
    const publicClient = {
      getCode: async () => {
        throw new Error("RPC timeout");
      },
    } as unknown as PublicClient;

    await deploySafeAccount({
      owner,
      safeOwnerAddress: OWNER_EOA,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
    });

    expect(posted[1]!.userOpSignature).toBe(OWNER_SIGNATURE);
  });

  it("submits the raw signature when the owner is an EIP-7702 delegated EOA", async () => {
    const delegated = `0xef0100${"11".repeat(20)}` as Hex;
    const { posted, httpClient, publicClient, owner } = harness(delegated);

    await deploySafeAccount({
      owner,
      safeOwnerAddress: OWNER_EOA,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
    });

    expect(posted[1]!.userOpSignature).toBe(OWNER_SIGNATURE);
  });

  it("submits the raw signature when the owner is an EOA", async () => {
    const { posted, httpClient, publicClient, owner } = harness("0x" as Hex);

    await deploySafeAccount({
      owner,
      safeOwnerAddress: OWNER_EOA,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
    });

    expect(posted[1]!.userOpSignature).toBe(OWNER_SIGNATURE);
    expect(posted[0]).not.toHaveProperty("strategy");
    expect(posted[1]).not.toHaveProperty("strategy");
  });

  it("signs the typed data of a Safe owner and returns the child the API deployed", async () => {
    const CHILD = "0xBd569e08Aeac0B02359307260D8FD5E3Fc233081" as Address;
    const TYPED_SIGNATURE = `0x${"33".repeat(65)}` as Hex;
    const posted: { body: Record<string, unknown>; config?: unknown }[] = [];
    const httpClient = {
      post: async (_url: string, body: Record<string, unknown>, config?: unknown) => {
        posted.push({ body, config });
        return posted.length === 1
          ? {
              success: false,
              status: "pending",
              signingMode: "typed-data",
              safeAddress: CHILD,
              threshold: 1,
              typedData: {
                domain: { name: "IntentExecutor", version: "v0.0.1", chainId: 8453 },
                types: {
                  EIP712Domain: [{ name: "name", type: "string" }],
                  Ops: [
                    { name: "nonce", type: "uint256" },
                    { name: "calls", type: "Call[]" },
                  ],
                  Call: [
                    { name: "to", type: "address" },
                    { name: "value", type: "uint256" },
                  ],
                },
                primaryType: "Ops",
                message: {
                  nonce: "0x2a",
                  calls: [{ to: PARENT_SAFE, value: "0x0" }],
                },
              },
            }
          : {
              success: true,
              status: "deployed",
              safeAddress: CHILD,
              txHash: "0xabc",
              sessionKeyCreated: true,
            };
      },
    };
    const signTypedData = vi.fn(async () => TYPED_SIGNATURE);
    const owner = {
      account: { address: OWNER_EOA },
      signMessage: async () => {
        throw new Error("a Safe owner must not sign raw bytes");
      },
      signTypedData,
    } as unknown as WalletClient;

    const result = await deploySafeAccount({
      owner,
      safeOwnerAddress: PARENT_SAFE,
      chain: base,
      publicClient: { getCode: async () => "0x6080" } as unknown as PublicClient,
      chainId: base.id,
      httpClient,
    });

    expect(signTypedData).toHaveBeenCalledWith({
      account: owner.account,
      domain: { name: "IntentExecutor", version: "v0.0.1", chainId: 8453 },
      types: {
        Ops: [
          { name: "nonce", type: "uint256" },
          { name: "calls", type: "Call[]" },
        ],
        Call: [
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
        ],
      },
      primaryType: "Ops",
      message: { nonce: 42n, calls: [{ to: PARENT_SAFE, value: 0n }] },
    });
    expect(posted[1]!.body).toEqual({ typedDataSignature: TYPED_SIGNATURE });
    expect(posted[1]!.config).toMatchObject({ timeout: 180_000 });
    expect(result).toEqual({
      safeAddress: CHILD,
      txHash: "0xabc",
      isDeployed: true,
      sessionKeyCreated: true,
    });
  });

  it("sends a strategy only when the caller set one", async () => {
    const { posted, httpClient, publicClient, owner } = harness("0x" as Hex);

    await deploySafeAccount({
      owner,
      safeOwnerAddress: OWNER_EOA,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
      strategy: "degen_strategy",
    });

    expect(posted[0]).toEqual({ strategy: "degen_strategy" });
    expect(posted[1]).toMatchObject({ strategy: "degen_strategy" });
  });
});
