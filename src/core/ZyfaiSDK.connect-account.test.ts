import { describe, expect, it, vi } from "vitest";
import { getAddress, type Address } from "viem";
import { ZyfaiSDK } from "./ZyfaiSDK";

const OWNER = getAddress("0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f");

describe("connectAccount wallet client", () => {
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
