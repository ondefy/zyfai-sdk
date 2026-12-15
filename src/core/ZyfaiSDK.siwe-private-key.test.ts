import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSiweMessage } from "viem/siwe";
import { privateKeyToAccount } from "viem/accounts";
import { verifyMessage } from "viem";
import { ENDPOINTS } from "../config/endpoints";

const CONNECTED_PRIVATE_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const;

const mockHttpClient = {
  setAuthToken: vi.fn(),
  clearAuthToken: vi.fn(),
  setExtraExecutionHeaders: vi.fn(),
  hasAuthToken: vi.fn(() => false),
  get: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
};

vi.mock("../utils/http-client", () => ({
  HttpClient: vi.fn(function HttpClientMock() {
    return mockHttpClient;
  }),
}));

import { ZyfaiSDK } from "./ZyfaiSDK";

describe("connectAccount private-key SIWE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHttpClient.hasAuthToken.mockReturnValue(false);
    mockHttpClient.post.mockImplementation(async (url: string) => {
      if (url === ENDPOINTS.AUTH_CHALLENGE) {
        return { nonce: "nonceSiwe1" };
      }
      if (url === ENDPOINTS.AUTH_LOGIN) {
        return {
          accessToken: "jwt-siwe",
          userId: "user-1",
          hasActiveSessionKey: false,
        };
      }
      throw new Error(`unexpected POST ${url}`);
    });
  });

  it("signs the SIWE message locally instead of personal_sign on the RPC", async () => {
    const sdk = new ZyfaiSDK({ apiKey: "test-key" });
    const account = privateKeyToAccount(CONNECTED_PRIVATE_KEY);

    const connected = await sdk.connectAccount(CONNECTED_PRIVATE_KEY, 8453);

    expect(connected).toBe(account.address);

    const loginCall = mockHttpClient.post.mock.calls.find(
      (call) => call[0] === ENDPOINTS.AUTH_LOGIN,
    );
    expect(loginCall).toBeTruthy();
    const body = loginCall![1] as {
      signature: string;
      message: {
        address: string;
        chainId: number;
        domain: string;
        nonce: string;
        statement: string;
        uri: string;
        version: "1";
        issuedAt: string;
      };
    };
    expect(body.signature).toMatch(/^0x[a-fA-F0-9]+$/);

    const message = createSiweMessage({
      ...body.message,
      issuedAt: new Date(body.message.issuedAt),
    });
    expect(
      await verifyMessage({
        address: account.address,
        message,
        signature: body.signature as `0x${string}`,
      }),
    ).toBe(true);
  });
});
