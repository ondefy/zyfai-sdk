import { describe, expect, it, vi, beforeEach } from "vitest";
import { ZyfaiSDK } from "./ZyfaiSDK";

const SESSION_EOA = "0x5006793977cC87D267a175d14b47B9D7a48513EF";

describe("ZyfaiSDK.waitForDepositPosition", () => {
  const mockHttpClient = {
    hasAuthToken: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockHttpClient.hasAuthToken.mockReturnValue(true);
  });

  function sessionSdk() {
    const sdk = ZyfaiSDK.forUser("test-api-key", {
      accessToken: "jwt-abc",
      eoa: SESSION_EOA,
    });
    (sdk as unknown as { httpClient: typeof mockHttpClient }).httpClient =
      mockHttpClient;
    return sdk;
  }

  it("resolves a crosschain deposit once the bridge tx is recorded", async () => {
    const sdk = sessionSdk();
    mockHttpClient.get.mockResolvedValue({
      id: "dep-1",
      status: "position_pending",
      balanceCredited: true,
      statusUrl: "/api/v1/users/deposits/dep-1/v2",
      positionOutcome: "pending",
      crosschain: true,
      executionTxHash: "0xbridge",
    });

    const status = await sdk.waitForDepositPosition("dep-1", 8453, {
      intervalMs: 1,
      timeoutMs: 1_000,
    });

    expect(status.crosschain).toBe(true);
    expect(mockHttpClient.get).toHaveBeenCalledTimes(1);
  });
});

describe('gas-held lifecycle polling', () => {
  function sdk() {
    return ZyfaiSDK.forUser('test-api-key', { accessToken: 'jwt', eoa: SESSION_EOA });
  }
  it('returns a queued allocation as a non-error and can later resume', async () => {
    const client = sdk();
    const held = { id: 'd', status: 'waiting_for_gas', balanceCredited: true, positionOutcome: 'pending', statusUrl: '/d' } as const;
    vi.spyOn(client, 'getDepositStatus').mockResolvedValueOnce(held).mockResolvedValueOnce({ ...held, status: 'positioned', positionOutcome: 'positioned' });
    await expect(client.waitForDepositPosition('d', 1)).resolves.toEqual(held);
    await expect(client.waitForDepositCredit('d', 1)).resolves.toMatchObject({ balanceCredited: true });
  });
  it('returns a gas-queued withdrawal from the short poll, then resumes to completion', async () => {
    const client = sdk();
    const held = { id: 'w', status: 'waiting_for_gas', chainId: 1, syncSettled: false, asyncLegs: [], failedAsyncIds: [], statusUrl: '/w' } as const;
    vi.spyOn(client, 'getWithdrawStatus').mockResolvedValueOnce({ ...held, asyncLegs: [], failedAsyncIds: [] }).mockResolvedValueOnce({ ...held, status: 'completed', syncSettled: true, asyncLegs: [], failedAsyncIds: [] });
    await expect(client.waitForWithdrawSettlement('w', 1)).resolves.toMatchObject({ status: 'waiting_for_gas' });
    await expect(client.waitForWithdrawComplete('w', 1)).resolves.toMatchObject({ status: 'completed' });
  });
});

it('strict completion waits through a gas hold without creating another request', async () => {
  const sdk = ZyfaiSDK.forUser('test-api-key', { accessToken: 'jwt', eoa: SESSION_EOA });
  const base = { id: 'w', chainId: 1, syncSettled: false, asyncLegs: [], failedAsyncIds: [], statusUrl: '/w' };
  vi.spyOn(sdk, 'getWithdrawStatus').mockResolvedValueOnce({ ...base, status: 'waiting_for_gas' }).mockResolvedValueOnce({ ...base, status: 'completed', syncSettled: true });
  await expect(sdk.waitForWithdrawComplete('w', 1, { intervalMs: 1, timeoutMs: 1000 })).resolves.toMatchObject({ status: 'completed' });
});
