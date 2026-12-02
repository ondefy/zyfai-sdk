import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { ENDPOINTS } from "../config/endpoints";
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

  const makeSdk = () => {
    const sdk = ZyfaiSDK.forUser(
      { apiKey: "test-key" },
      { accessToken: "test-jwt", eoa: parent, userId: "user" },
    );
    Object.assign(sdk, { httpClient: { get, post: vi.fn(), hasAuthToken: () => true } });
    return sdk;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    chain.childDeployed = true;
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
      ) => Promise<void>;
    };
    internal.hasActiveSessionKey = hasActiveSessionKey;
    await internal.ensureNestedOwnerReadyForDeposit(parent, chainId);
  }

  it("signs the remaining v1 enable when the child exists and the session is already active", async () => {
    const sdk = makeSdk();
    const deploySafe = vi.spyOn(sdk, "deploySafe").mockResolvedValue({
      success: true,
      safeAddress: child as Address,
      txHash: "0x0",
      status: "deployed",
      sessionKeyCreated: false,
    });

    await ready(sdk, true);

    expect(deploySafe).toHaveBeenCalledWith(parent, chainId, undefined, false);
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

    await ready(sdk, true);

    expect(deploySafe).toHaveBeenCalledWith(parent, chainId, undefined, true);
  });
});
