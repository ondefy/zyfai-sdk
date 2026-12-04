import { describe, expect, it, vi } from "vitest";
import { getAddress, type Address } from "viem";
import { ZyfaiSDK } from "./ZyfaiSDK";

const OWNER = getAddress("0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f");

describe("connectAccount wallet client", () => {
  it("rebinds a new client for the same authenticated address", async () => {
    const sdk = new ZyfaiSDK({ apiKey: "test-key" });
    const first = { account: { address: OWNER }, chain: { id: 8453 }, transport: { type: "http" }, request: vi.fn(), signMessage: vi.fn() };
    const next = { ...first, request: vi.fn() };
    const internal = sdk as unknown as {
      authenticateUser: () => Promise<void>;
      walletClient: unknown;
      sessionEoa: Address | null;
      authenticatedUserId: string | null;
      httpClient: { hasAuthToken: () => boolean };
    };
    internal.authenticateUser = vi.fn(async () => undefined);
    await sdk.connectAccount(first, 8453);
    internal.sessionEoa = OWNER;
    internal.authenticatedUserId = "user";
    vi.spyOn(internal.httpClient, "hasAuthToken").mockReturnValue(true);
    await sdk.connectAccount(next, 8453);
    expect(internal.walletClient).toBe(next);
  });

  it("rejects a provider on a different chain", async () => {
    const sdk = new ZyfaiSDK({ apiKey: "test-key" });
    const provider = {
      request: vi.fn(async ({ method }: { method: string }) =>
        method === "eth_chainId" ? "0x1" : [OWNER]),
    };
    await expect(sdk.connectAccount(provider, 8453)).rejects.toThrow("switch to chain");
  });

  it("does not call eth_requestAccounts on a viem WalletClient", async () => {
    const sdk = new ZyfaiSDK({ apiKey: "test-key" });
    const request = vi.fn(async () => {
      throw new Error("eth_requestAccounts is unsupported");
    });
    const walletClient = {
      account: { address: OWNER as Address },
      transport: { type: "http" },
      request,
      signMessage: vi.fn(),
    };

    const internal = sdk as unknown as {
      authenticateUser: () => Promise<void>;
    };
    internal.authenticateUser = vi.fn(async () => undefined);

    const connected = await sdk.connectAccount(walletClient, 8453);

    expect(connected).toBe(OWNER);
    expect(request).not.toHaveBeenCalled();
  });
});
