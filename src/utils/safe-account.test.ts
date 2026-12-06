import { describe, expect, it } from "vitest";
import { base } from "viem/chains";
import type { Address, Hex, PublicClient, WalletClient } from "viem";
import {
  deploySafeAccount,
  isSafeDeployPermissionsReady,
} from "./safe-account";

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

describe("isSafeDeployPermissionsReady", () => {
  it("returns true only when safe-deploy needs no owner signature", () => {
    expect(
      isSafeDeployPermissionsReady({
        success: true,
        status: "deployed",
      }),
    ).toBe(true);
    expect(
      isSafeDeployPermissionsReady({
        success: false,
        status: "pending",
        userOpHashToSign: USER_OP_HASH,
      }),
    ).toBe(false);
    expect(
      isSafeDeployPermissionsReady({
        success: false,
        status: "pending",
        signingMode: "typed-data",
      }),
    ).toBe(false);
  });
});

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

  it("signs typed-data and returns typedDataSignature when the API requests it", async () => {
    const posted: Record<string, unknown>[] = [];
    const configs: unknown[] = [];
    const child = "0xc9C868cF19d7b59B9889115F5e4dE3C8ac21A6Cf" as Address;
    const typedSig = `0x${"33".repeat(65)}` as Hex;
    const httpClient = {
      post: async (_url: string, body: Record<string, unknown>, config?: unknown) => {
        posted.push(body);
        configs.push(config);
        return posted.length === 1
          ? {
              success: false,
              status: "pending",
              signingMode: "typed-data",
              safeAddress: child,
              typedData: {
                domain: { name: "Rhinestone", version: "1", chainId: 8453 },
                types: { Test: [{ name: "x", type: "uint256" }] },
                primaryType: "Test",
                message: { x: 1 },
              },
            }
          : { success: true, status: "deployed", safeAddress: child, txHash: "0xabc" };
      },
    };
    const publicClient = {
      getCode: async () => "0x6080" as Hex,
    } as unknown as PublicClient;
    const owner = {
      account: { address: PARENT_SAFE },
      signTypedData: async () => typedSig,
    } as unknown as WalletClient;

    const result = await deploySafeAccount({
      owner,
      safeOwnerAddress: PARENT_SAFE,
      chain: base,
      publicClient,
      chainId: base.id,
      httpClient,
    });

    expect(posted[1]).toEqual({ typedDataSignature: typedSig });
    expect(configs[1]).toEqual({ timeout: 180_000 });
    expect(result.safeAddress).toBe(child);
    expect(result.txHash).toBe("0xabc");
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
