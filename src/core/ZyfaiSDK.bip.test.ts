import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZyfaiSDK } from "./ZyfaiSDK";
import { ENDPOINTS } from "../config/endpoints";
import type { BipThesisReview } from "../types/bip";

describe("ZyfaiSDK Bip capabilities", () => {
  const http = { hasAuthToken: vi.fn(), get: vi.fn(), post: vi.fn() };
  const input = { proposal: "Review vault exposure", horizon: "30 days" };
  const result: BipThesisReview = {
    turnId: "turn-1",
    thesis: { id: "thesis-1", version: 1, ...input, entryDate: null, asOf: "2026-12-16T00:00:00Z" },
    reviews: [{ agent: "anchor", thesisId: "thesis-1", status: "unavailable" }],
    completed: 0, unavailable: 1, sources: [],
  };
  function client() {
    const sdk = ZyfaiSDK.forUser("test-api-key", { accessToken: "test-jwt", channel: "agent" });
    (sdk as unknown as { httpClient: typeof http }).httpClient = http;
    return sdk;
  }
  beforeEach(() => {
    vi.clearAllMocks();
    http.hasAuthToken.mockReturnValue(true);
    http.post.mockResolvedValue(result);
    http.get.mockResolvedValue({ agents: [{ id: "anchor", name: "Anchor", role: "Risk" }] });
  });

  it("uses the current authenticated transport for discovery and both reviews", async () => {
    const sdk = client();
    await expect(sdk.bip.listAgents()).resolves.toMatchObject({ agents: [{ id: "anchor" }] });
    await expect(sdk.bip.consultSpecialist({ agent: "anchor", ...input })).resolves.toEqual(result);
    await expect(sdk.bip.reviewThesis(input)).resolves.toEqual(result);
    expect(http.get).toHaveBeenCalledWith(ENDPOINTS.BIP_AGENTS);
    expect(http.post).toHaveBeenNthCalledWith(1, ENDPOINTS.BIP_CONSULT, { agent: "anchor", ...input }, { timeout: 70_000 });
    expect(http.post).toHaveBeenNthCalledWith(2, ENDPOINTS.BIP_REVIEW_THESIS, input, { timeout: 70_000 });
  });

  it("passes read-only chat history through the same authenticated transport", async () => {
    const chat = { message: "Review my risk", history: [{ role: "user" as const, text: "My portfolio" }] };
    const response = { turnId: "chat-1", text: "Risk reviewed", activity: ["bip:consult_specialist"], missingFields: [] };
    http.post.mockResolvedValueOnce(response);
    expect(ZyfaiSDK.BIP_CHAT_API_VERSION).toBe(1);
    await expect(client().bip.chat(chat)).resolves.toEqual(response);
    expect(http.post).toHaveBeenCalledWith(ENDPOINTS.BIP_CHAT, chat, { timeout: 70_000 });
  });

  it("fails closed without a bearer rather than asking a wallet to sign", async () => {
    http.hasAuthToken.mockReturnValue(false);
    const sdk = client();
    await expect(sdk.bip.chat({ message: "Review risk" })).rejects.toThrow("authenticated user session");
    await expect(sdk.bip.listAgents()).rejects.toThrow("authenticated user session");
    await expect(sdk.bip.consultSpecialist({ agent: "anchor", ...input })).rejects.toThrow("authenticated user session");
    await expect(sdk.bip.reviewThesis(input)).rejects.toThrow("authenticated user session");
    expect(http.get).not.toHaveBeenCalled();
    expect(http.post).not.toHaveBeenCalled();
  });
});
