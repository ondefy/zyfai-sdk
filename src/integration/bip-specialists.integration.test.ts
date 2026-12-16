import { expect, it } from "vitest";
import { ZyfaiSDK } from "../core/ZyfaiSDK";
import { describeIntegrationSuite, integrationSdkConfig } from "./utils";

describeIntegrationSuite("bip-specialists", {
  spendProfile: "readonly",
  additionalSkipReason: () => process.env.BIP_SPECIALISTS_INTEGRATION === "1"
    ? undefined : "Set BIP_SPECIALISTS_INTEGRATION=1 with an approved local Bip wallet and model credentials",
  timeout: 180_000,
}, () => {
  it("discovers and invokes the real read-only specialist capability API", async () => {
    const sdk = new ZyfaiSDK(integrationSdkConfig());
    await sdk.connectAccount(process.env.PRIVATE_KEY!, 8453);
    const { agents } = await sdk.bip.listAgents();
    expect(agents.map((agent) => agent.id)).toContain("anchor");
    const input = { proposal: "Review the current vault exposure", horizon: "30 days" };
    const single = await sdk.bip.consultSpecialist({ agent: "anchor", ...input });
    expect(single.reviews).toHaveLength(1);
    expect(single.reviews[0].agent).toBe("anchor");
    const committee = await sdk.bip.reviewThesis(input);
    expect(committee.reviews.map((review) => review.agent)).toEqual(agents.map((agent) => agent.id));
    expect(committee.completed + committee.unavailable).toBe(agents.length);
    for (const review of committee.reviews) {
      expect(review.thesisId).toBe(committee.thesis.id);
      if (review.status === "completed") {
        expect(review.confidence).toBeGreaterThanOrEqual(0);
        expect(review.confidence).toBeLessThanOrEqual(100);
        expect(review.comments).toHaveLength(3);
      } else {
        expect(review).not.toHaveProperty("confidence");
      }
    }
  });
});
