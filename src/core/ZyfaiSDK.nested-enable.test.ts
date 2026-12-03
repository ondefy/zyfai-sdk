import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { ENDPOINTS } from "../config/endpoints";
import * as safeAccount from "../utils/safe-account";
import { ZyfaiSDK } from "./ZyfaiSDK";

const chainId = 8453;
const { parent, child, chain } = vi.hoisted(() => ({
  parent: "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f",
  child: "0xFdd317D34d974777Ef7E47F4465171C384dc2e93",
  chain: { childDeployed: true, childOwners: [] as string[] },
}));

vi.mock("../config/chains", async (importOriginal) => {
  const config = await importOriginal<typeof import("../config/chains")>();
  return {
    ...config,
    getChainConfig: (...args: Parameters<typeof config.getChainConfig>) => ({
      ...config.getChainConfig(...args),
      publicClient: {
        getCode: async ({ address }: { address: string }) => {
          const normalized = address.toLowerCase();
          if (normalized === parent.toLowerCase()) return "0x60806040";
          if (normalized === child.toLowerCase() && chain.childDeployed) {
            return "0x60806040";
          }
          return "0x";
        },
        readContract: async ({ functionName }: { functionName: string }) =>
          functionName === "getOwners" ? chain.childOwners : 1n,
      },
    }),
  };
});

describe("nested Safe deposit enable", () => {
  const get = vi.fn();
  const deploySafeAccount = vi.spyOn(safeAccount, "deploySafeAccount");

  const makeSdk = () => {
    const sdk = ZyfaiSDK.forUser(
      { apiKey: "test-key" },
      { accessToken: "test-jwt", eoa: parent, userId: "user" },
    );
    Object.assign(sdk, {
      httpClient: { get, post: vi.fn(), hasAuthToken: () => true },
      walletClient: { account: { address: parent } },
    });
    return sdk;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    chain.childDeployed = true;
    chain.childOwners = [parent];
    deploySafeAccount.mockResolvedValue({
      safeAddress: child as Address,
      txHash: "0x0",
      isDeployed: true,
    });
    get.mockImplementation(async (path: string) => {
      if (path === ENDPOINTS.DATA_BY_EOA(parent)) {
        return { agent: child, chains: [chainId] };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
  });

  async function ready(sdk: ZyfaiSDK, hasActiveSessionKey: boolean) {
    const internal = sdk as unknown as {
      hasActiveSessionKey: boolean;
      ensureNestedOwnerReadyForDeposit: (
        userAddress: string,
        chainId: number,
      ) => Promise<Address | null>;
    };
    internal.hasActiveSessionKey = hasActiveSessionKey;
    return internal.ensureNestedOwnerReadyForDeposit(parent, chainId);
  }

  it("signs the remaining v1 enable without rewriting protocols when the session is already active", async () => {
    const sdk = makeSdk();
    const deploySafe = vi.spyOn(sdk, "deploySafe");
    const createSessionKey = vi.spyOn(sdk, "createSessionKey");
    const updateUserProtocols = vi.spyOn(
      sdk as unknown as { updateUserProtocols: () => Promise<void> },
      "updateUserProtocols",
    );

    await ready(sdk, true);

    expect(deploySafe).not.toHaveBeenCalled();
    expect(createSessionKey).not.toHaveBeenCalled();
    expect(updateUserProtocols).not.toHaveBeenCalled();
    expect(deploySafeAccount).toHaveBeenCalledOnce();
    expect(deploySafeAccount.mock.calls[0]?.[0]).not.toHaveProperty("strategy");
  });

  it("creates a session without rewriting protocols when the child is deployed and the session is inactive", async () => {
    const sdk = makeSdk();
    const deploySafe = vi.spyOn(sdk, "deploySafe");
    const createSessionKey = vi
      .spyOn(sdk, "createSessionKey")
      .mockResolvedValue({ success: true, userId: "user" });
    const updateUserProtocols = vi.spyOn(
      sdk as unknown as { updateUserProtocols: () => Promise<void> },
      "updateUserProtocols",
    );

    await ready(sdk, false);

    expect(deploySafe).not.toHaveBeenCalled();
    expect(updateUserProtocols).not.toHaveBeenCalled();
    expect(deploySafeAccount).toHaveBeenCalledOnce();
    expect(createSessionKey).toHaveBeenCalledWith(parent, chainId);
  });

  it("still deploys and creates a session when the child is not on chain", async () => {
    chain.childDeployed = false;
    const sdk = makeSdk();
    const deploySafe = vi.spyOn(sdk, "deploySafe").mockResolvedValue({
      success: true,
      safeAddress: child as Address,
      txHash: "0x0",
      status: "deployed",
      sessionKeyCreated: true,
    });

    await expect(ready(sdk, true)).resolves.toBe(child);

    expect(deploySafe).toHaveBeenCalledWith(parent, chainId, undefined, true);
  });

  it("deposits into the child the typed-data deploy returned, not the derived address", async () => {
    chain.childDeployed = false;
    const deployedChild = "0xBd569e08Aeac0B02359307260D8FD5E3Fc233081" as Address;
    const sdk = makeSdk();
    vi.spyOn(sdk, "deploySafe").mockResolvedValue({
      success: true,
      safeAddress: deployedChild,
      txHash: "0xabc",
      status: "deployed",
      sessionKeyCreated: true,
    });

    await expect(ready(sdk, false)).resolves.toBe(deployedChild);
  });

  it("refuses to deposit into a deployed child the parent does not own on-chain", async () => {
    vi.useFakeTimers();
    chain.childDeployed = false;
    chain.childOwners = [];
    const sdk = makeSdk();
    vi.spyOn(sdk, "deploySafe").mockResolvedValue({
      success: true,
      safeAddress: child as Address,
      txHash: "0xabc",
      status: "deployed",
      sessionKeyCreated: true,
    });

    const outcome = expect(ready(sdk, false)).rejects.toThrow("no deposit sent");
    await vi.advanceTimersByTimeAsync(31_000);
    await outcome;
    vi.useRealTimers();
  });

  it("refuses a deployed child that differs from the one safe-deploy reports", async () => {
    deploySafeAccount.mockResolvedValue({
      safeAddress: "0xBd569e08Aeac0B02359307260D8FD5E3Fc233081" as Address,
      txHash: "0x0",
      isDeployed: true,
      sessionKeyCreated: true,
    });

    await expect(ready(makeSdk(), true)).rejects.toThrow("No deposit was sent");
  });

  it("does not sign a session when the typed-data enable registered it", async () => {
    deploySafeAccount.mockResolvedValue({
      safeAddress: child as Address,
      txHash: "0xabc",
      isDeployed: true,
      sessionKeyCreated: true,
    });
    const sdk = makeSdk();
    const createSessionKey = vi.spyOn(sdk, "createSessionKey");

    await ready(sdk, false);

    expect(createSessionKey).not.toHaveBeenCalled();
    expect(
      (sdk as unknown as { httpClient: { post: ReturnType<typeof vi.fn> } })
        .httpClient.post,
    ).not.toHaveBeenCalled();
  });

  it("registers the intent session without a signature when the API could not", async () => {
    deploySafeAccount.mockResolvedValue({
      safeAddress: child as Address,
      txHash: "0xabc",
      isDeployed: true,
      sessionKeyCreated: false,
    });
    const sdk = makeSdk();
    const createSessionKey = vi.spyOn(sdk, "createSessionKey");

    await ready(sdk, false);

    expect(createSessionKey).not.toHaveBeenCalled();
    expect(
      (sdk as unknown as { httpClient: { post: ReturnType<typeof vi.fn> } })
        .httpClient.post,
    ).toHaveBeenCalledWith(ENDPOINTS.SESSION_KEYS_ADD, { chainId });
  });

  it("deploySafe skips the second userOp after a typed-data deploy", async () => {
    chain.childDeployed = false;
    const deployedChild = "0xBd569e08Aeac0B02359307260D8FD5E3Fc233081" as Address;
    deploySafeAccount.mockResolvedValue({
      safeAddress: deployedChild,
      txHash: "0xabc",
      isDeployed: true,
      sessionKeyCreated: true,
    });
    const sdk = makeSdk();
    const internal = sdk as unknown as Record<string, unknown>;
    for (const name of ["authenticateUser", "initializeUser", "updateUserProtocols"]) {
      vi.spyOn(internal as never, name as never).mockResolvedValue(undefined as never);
    }
    vi.spyOn(internal as never, "getWalletClient" as never).mockReturnValue(
      { account: { address: parent } } as never,
    );
    const createSessionKey = vi.spyOn(sdk, "createSessionKey");

    await expect(sdk.deploySafe(parent, chainId, undefined, true)).resolves.toEqual({
      success: true,
      safeAddress: deployedChild,
      txHash: "0xabc",
      status: "deployed",
      sessionKeyCreated: true,
    });
    expect(deploySafeAccount).toHaveBeenCalledOnce();
    expect(createSessionKey).not.toHaveBeenCalled();
  });
});
