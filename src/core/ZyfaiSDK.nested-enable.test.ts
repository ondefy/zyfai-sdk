import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { ENDPOINTS } from "../config/endpoints";
import * as safeAccount from "../utils/safe-account";
import { ZyfaiSDK } from "./ZyfaiSDK";

const chainId = 8453;
const { parent, child, chain } = vi.hoisted(() => ({
  parent: "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f",
  child: "0xFdd317D34d974777Ef7E47F4465171C384dc2e93",
  chain: { childDeployed: true },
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
        readContract: async () => 1n,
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
    deploySafeAccount.mockResolvedValue({
      safeAddress: child as Address,
      txHash: "0x0",
      isDeployed: true,
    });
    get.mockImplementation(async (path: string) => {
      if (path === ENDPOINTS.DATA_BY_EOA(parent)) {
        return { agent: child, chains: [chainId] };
      }
      if (path === ENDPOINTS.USER_ME) {
        return { predeployed: false, smartWallet: null };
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
      ) => Promise<void>;
    };
    internal.hasActiveSessionKey = hasActiveSessionKey;
    await internal.ensureNestedOwnerReadyForDeposit(parent, chainId);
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

  it("checks the requested chain before reusing an active account session", async () => {
    const sdk = makeSdk();
    Object.assign(sdk, { hasActiveSessionKey: true });
    const result = await sdk.createSessionKey(parent, chainId);
    expect(result.alreadyActive).toBe(true);
    expect(deploySafeAccount).toHaveBeenCalledOnce();
    expect(deploySafeAccount.mock.calls[0]?.[0].chainId).toBe(chainId);
    expect(get).not.toHaveBeenCalledWith(ENDPOINTS.SESSION_KEYS_CONFIG);
  });

  it("onboards a previously unregistered parent before proceeding with the transfer", async () => {
    const sdk = makeSdk();
    Object.assign(sdk, {
      walletClient: { account: { address: parent }, chain: { id: chainId } },
    });
    const internal = sdk as unknown as {
      getSafeAddressFor: () => Promise<Address | null>;
      ensureNestedOwnerReadyForDeposit: () => Promise<void>;
      prepareFirstDeposit: () => Promise<void>;
      walletClient: { account: { address: string }; writeContract: () => Promise<never> };
    };
    vi.spyOn(internal, "getSafeAddressFor").mockResolvedValueOnce(null).mockResolvedValue(child as Address);
    const ready = vi.spyOn(internal, "ensureNestedOwnerReadyForDeposit").mockResolvedValue(undefined);
    vi.spyOn(internal, "prepareFirstDeposit").mockRejectedValue(new Error("reached post-onboarding setup"));
    await expect(sdk.sendDeposit(parent, chainId, "1000000000", "USDC"))
      .rejects.toThrow("reached post-onboarding setup");
    expect(ready).toHaveBeenCalledWith(parent, chainId, undefined);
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

    const createSessionKey = vi.spyOn(sdk, "createSessionKey")
      .mockResolvedValue({ success: true, userId: "user" });
    await ready(sdk, true);

    expect(deploySafe).toHaveBeenCalledWith(parent, chainId, undefined, false);
    expect(createSessionKey).toHaveBeenCalledWith(parent, chainId);
  });
});
