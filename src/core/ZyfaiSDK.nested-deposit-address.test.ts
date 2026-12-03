import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { ENDPOINTS } from "../config/endpoints";
import { ZyfaiSDK } from "./ZyfaiSDK";

const chainId = 8453;
const parent = "0x9f64f43c293F91E29CDf7720A67a2f6F5bB35252";
const derived = "0x3333333333333333333333333333333333333333" as Address;
const deployedChild = "0xBd569e08Aeac0B02359307260D8FD5E3Fc233081" as Address;

vi.mock("../utils/safe-account", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/safe-account")>()),
  isSafeDeployed: vi.fn(async () => false),
  getAccountType: vi.fn(async () => "Safe"),
  getDeterministicSafeAddress: vi.fn(async () => derived),
}));

vi.mock("../utils/nested-safe-deposit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/nested-safe-deposit")>()),
  assertParentSafeDeployedOnChain: vi.fn(async () => undefined),
  findSafeTransferProposal: vi.fn(async () => null),
}));

describe("nested Safe deposit address", () => {
  const writeContract = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    writeContract.mockRejectedValue(new Error("stop after the transfer"));
  });

  it("transfers to the child the deploy returned, not the address derived before it", async () => {
    const sdk = ZyfaiSDK.forUser(
      { apiKey: "test-key", bypassMinPortfolio: true },
      { accessToken: "test-jwt", eoa: parent, userId: "user" },
    );
    Object.assign(sdk, {
      httpClient: {
        get: vi.fn(async (path: string) => {
          if (path === ENDPOINTS.USER_ME) return { predeployed: false, smartWallet: null };
          throw new Error(`Unexpected GET ${path}`);
        }),
        post: vi.fn(),
        hasAuthToken: () => true,
      },
      walletClient: { account: { address: parent }, chain: { id: chainId }, writeContract },
    });
    const internal = sdk as unknown as Record<string, unknown>;
    vi.spyOn(internal as never, "prepareFirstDeposit" as never).mockResolvedValue(
      undefined as never,
    );
    const ensure = vi
      .spyOn(internal as never, "ensureNestedOwnerReadyForDeposit" as never)
      .mockResolvedValue(deployedChild as never);

    await expect(sdk.sendDeposit(parent, chainId, "10000000", "USDC")).rejects.toThrow(
      "stop after the transfer",
    );

    expect(ensure).toHaveBeenCalledOnce();
    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "transfer",
        args: [deployedChild, 10000000n],
      }),
    );
  });
});
