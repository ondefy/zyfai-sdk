import { describe, expect, it } from "vitest";
import { base } from "viem/chains";
import { hashMessage } from "viem";
import type { Address, Hex, PublicClient, WalletClient } from "viem";
import { deploySafeAccount } from "./safe-account";

const PARENT_SAFE = "0x42f686C6F8E1827b578f27e4b7b279D1E0FbB3bB" as Address;
const OWNER_EOA = "0xa8Cbc8243E4E3162A810f54D9F7E98A4D5c4f0b1" as Address;
const USER_OP_HASH = `0x${"11".repeat(32)}` as Hex;
const OWNER_SIGNATURE = `0x${"22".repeat(65)}` as Hex;

function harness(
  ownerCode: Hex,
  readContract: () => Promise<unknown> = async () => "0x1626ba7e",
) {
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
    readContract,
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

  it("stops before the bundler when the parent Safe rejects the signature", async () => {
    // A Safe connected as the account signs the hash as text, so the parent's
    // checkSignatures recovers a non-owner and reverts GS026.
    const { posted, httpClient, publicClient, owner } = harness(
      "0x6080" as Hex,
      async () => {
        throw new Error(
          'The contract function "isValidSignature" reverted with the following reason:\nGS026',
        );
      },
    );

    await expect(
      deploySafeAccount({
        owner,
        safeOwnerAddress: PARENT_SAFE,
        chain: base,
        publicClient,
        chainId: base.id,
        httpClient,
      }),
    ).rejects.toThrow(/GS026/);

    // Only the prepare call happened; no signature reached the API.
    expect(posted).toHaveLength(1);
  });

  it("stops when the owner contract answers something other than the magic value", async () => {
    const { posted, httpClient, publicClient, owner } = harness(
      "0x6080" as Hex,
      async () => "0xffffffff",
    );

    await expect(
      deploySafeAccount({
        owner,
        safeOwnerAddress: PARENT_SAFE,
        chain: base,
        publicClient,
        chainId: base.id,
        httpClient,
      }),
    ).rejects.toThrow(/did not accept the deploy signature/);

    expect(posted).toHaveLength(1);
  });
});

describe("deploy digest", () => {
  it("hashes the raw 32 bytes, not the hex text", () => {
    // The Safe App hashes the payload as a 66-character string. The child
    // validator checks the raw bytes. Pin the difference so it cannot regress.
    expect(hashMessage({ raw: USER_OP_HASH })).not.toBe(
      hashMessage(USER_OP_HASH),
    );
  });
});
