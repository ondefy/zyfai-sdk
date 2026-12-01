import { getUserOperationHash } from "viem/account-abstraction";
import { describe, expect, it } from "vitest";
import deployFixture from "./__fixtures__/partner-deploy.userop.json";
import enableSessionsFixture from "./__fixtures__/partner-enable-sessions.userop.json";
import {
  decodeUserOperationCalls,
  ENTRY_POINT_V07_ADDRESS,
  hashUserOperationV07,
  parseUserOperationJson,
  type DecodedUserOperationCall,
} from "./userop-verification";

// Owner-signed operations of a partner smart account on Base, with the hashes the EntryPoint
// emitted in UserOperationEvent (txs 0x7f1405d4…8c96 and 0x234c2536…6269).
const DEPLOY_HASH = "0x7d7bfcc8385438ec9b0d036f4351c6905fbedff6f76a5ec4aaf6dce289a01f9c";
const ENABLE_SESSIONS_HASH = "0xf467309b41ae314d42e2a9fbb12c70b6638622dc5119f276d09252b0ff498c2e";
const PARTNER_MODULE = "0xA0491fab27D5Ea704C681d848fA2bc65D01Ca690";
const SMART_SESSIONS_V1 = "0x00000000008bDABA73cD9815d79069c247Eb4bDA";

const deploy = parseUserOperationJson(JSON.stringify(deployFixture));
const enableSessions = parseUserOperationJson(JSON.stringify(enableSessionsFixture));

const summarize = (call: DecodedUserOperationCall): unknown => ({
  fn: call.functionName ?? call.selector,
  ...(call.calls ? { calls: call.calls.map(summarize) } : {}),
});

describe("user operation verification", () => {
  it("reproduces the on-chain hash of a deploy operation and decodes its batch", () => {
    expect(hashUserOperationV07(deploy, 8453)).toBe(DEPLOY_HASH);

    const call = decodeUserOperationCalls(deploy);
    expect(summarize(call)).toEqual({
      fn: "setupSafe",
      calls: [{ fn: "execute", calls: [{ fn: "setRegistry" }, { fn: "installModule" }, { fn: "installModule" }, { fn: "0xf2c298be" }] }],
    });
    const installed = call.calls![0].calls!.filter((c) => c.functionName === "installModule").map((c) => c.args![1]);
    expect(installed).toEqual([SMART_SESSIONS_V1, PARTNER_MODULE]);
  });

  it("reproduces the on-chain hash of a session enable and exposes its only action", () => {
    expect(hashUserOperationV07(enableSessions, 8453n)).toBe(ENABLE_SESSIONS_HASH);

    const [enable] = decodeUserOperationCalls(enableSessions).calls!;
    expect(enable.target.toLowerCase()).toBe(SMART_SESSIONS_V1.toLowerCase());
    expect(enable.functionName).toBe("enableSessions");
    const [sessions] = enable.args as [{ actions: { actionTarget: string; actionTargetSelector: string }[] }[]];
    expect(sessions.flatMap((s) => s.actions)).toEqual([
      expect.objectContaining({ actionTarget: PARTNER_MODULE, actionTargetSelector: "0x2fc52d90" }),
    ]);
  });

  it("matches viem's hash and changes with any signed field", () => {
    for (const op of [deploy, enableSessions]) {
      expect(hashUserOperationV07(op, 8453)).toBe(
        getUserOperationHash({ chainId: 8453, entryPointAddress: ENTRY_POINT_V07_ADDRESS, entryPointVersion: "0.7", userOperation: { ...op, signature: "0x" } }),
      );
    }
    expect(hashUserOperationV07({ ...enableSessions, maxFeePerGas: enableSessions.maxFeePerGas + 1n }, 8453)).not.toBe(ENABLE_SESSIONS_HASH);
    expect(hashUserOperationV07(enableSessions, 1)).not.toBe(ENABLE_SESSIONS_HASH);
  });

  it("accepts hex integers and rejects numbers that lose precision", () => {
    const hexNonce = { ...enableSessionsFixture, nonce: `0x${enableSessions.nonce.toString(16)}` };
    expect(hashUserOperationV07(parseUserOperationJson(JSON.stringify(hexNonce)), 8453)).toBe(ENABLE_SESSIONS_HASH);
    expect(() => parseUserOperationJson(JSON.stringify({ ...enableSessionsFixture, callGasLimit: 759166 }))).toThrow("Invalid user operation JSON");
    expect(() => parseUserOperationJson(JSON.stringify({ ...enableSessionsFixture, callData: undefined }))).toThrow("Invalid user operation JSON");
  });
});
