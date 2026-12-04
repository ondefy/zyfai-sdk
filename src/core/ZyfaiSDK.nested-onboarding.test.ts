import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { ENDPOINTS } from "../config/endpoints";
import { ZyfaiSDK } from "./ZyfaiSDK";

const chainId = 8453;
const arbitrumChainId = 42161;
const { parent, child } = vi.hoisted(() => ({
  parent: "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f",
  child: "0xFdd317D34d974777Ef7E47F4465171C384dc2e93",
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
          if (normalized === child.toLowerCase()) return "0x60806040";
          return "0x";
        },
        readContract: async () => 1n,
      },
    }),
  };
});

describe("getNestedSafeOnboardingStatus session readiness", () => {
  const post = vi.fn();
  const get = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    get.mockImplementation(async (path: string) => {
      if (path.startsWith(ENDPOINTS.DATA_BY_EOA(parent))) {
        return { agent: child, chains: [chainId] };
      }
      if (path === ENDPOINTS.USER_ME) {
        return {
          predeployed: false,
          smartWallet: child,
          hasActiveSessionKey: true,
        };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
  });

  function makeSdk() {
    const sdk = ZyfaiSDK.forUser(
      { apiKey: "test-key" },
      { accessToken: "test-jwt", eoa: parent, userId: "user" },
    );
    Object.assign(sdk, {
      httpClient: { get, post, hasAuthToken: () => true },
      walletClient: { account: { address: parent } },
    });
    vi.spyOn(sdk, "authenticateUser").mockResolvedValue(undefined);
    vi.spyOn(sdk, "getPortfolio").mockResolvedValue({
      portfolio: { hasBalance: false, positions: [] },
    } as never);
    return sdk;
  }

  it("suggests register when the account session is active but the requested chain still needs signing", async () => {
    post.mockImplementation(async (url: string) => {
      if (url.includes(`${ENDPOINTS.SAFE_DEPLOY}?chainId=${arbitrumChainId}`)) {
        return {
          success: false,
          status: "pending",
          userOpHashToSign: `0x${"aa".repeat(32)}`,
        };
      }
      throw new Error(`Unexpected POST ${url}`);
    });

    const sdk = makeSdk();
    vi.spyOn(sdk, "getSmartWalletAddress").mockResolvedValue({
      address: child as Address,
      isDeployed: true,
      isOwner: true,
    });

    const { status } = await sdk.getNestedSafeOnboardingStatus(
      parent,
      arbitrumChainId,
    );

    expect(post).toHaveBeenCalledWith(
      `${ENDPOINTS.SAFE_DEPLOY}?chainId=${arbitrumChainId}`,
      {},
    );
    expect(status.sessionActive).toBe(false);
    expect(status.suggestedStep).toBe("register");
  });

  it("advances past register when the requested chain permissions are ready", async () => {
    post.mockImplementation(async (url: string) => {
      if (url.includes(`${ENDPOINTS.SAFE_DEPLOY}?chainId=${chainId}`)) {
        return { success: true, status: "deployed", safeAddress: child };
      }
      throw new Error(`Unexpected POST ${url}`);
    });

    const sdk = makeSdk();
    vi.spyOn(sdk, "getSmartWalletAddress").mockResolvedValue({
      address: child as Address,
      isDeployed: true,
      isOwner: true,
    });

    const { status } = await sdk.getNestedSafeOnboardingStatus(parent, chainId);

    expect(status.sessionActive).toBe(true);
    expect(status.suggestedStep).toBe("deposit");
  });
});