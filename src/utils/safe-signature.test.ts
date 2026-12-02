import { describe, expect, it } from "vitest";
import type { Address, Hex } from "viem";
import {
  buildMultiChainSessionTypedData,
  buildSafeSignatureBytes,
  wrapNestedSafeOwnerSignature,
} from "./safe-signature";

const PARENT = "0xd11a04fbc05b4a2029c5b8843f1763e9bc8ba01f" as Address;
const VALIDATOR = "0x000000000013fdB5234E4E3162a810F54d9f7E98" as Address;
const CHILD = "0x00000000000000000000000000000000000000c1" as Address;

describe("buildSafeSignatureBytes", () => {
  it("encodes a dynamic contract owner signature", () => {
    const ecdsa =
      "0x81d4b4981670cb18f99f0b4a66446df1bf5b204d24cfcb659bf38ba27a4359b5711649ec2423c5e1247245eba2964679b6a1dbb85c992ae40b9b00c6935b02ff1b" as Hex;
    const packed = buildSafeSignatureBytes([
      { signer: PARENT, data: ecdsa, isContractSignature: true },
    ]);
    expect(packed.startsWith("0x")).toBe(true);
    expect(packed.length).toBeGreaterThan(132);
  });
});

describe("wrapNestedSafeOwnerSignature", () => {
  it("prepends validator from Rhinestone-shaped signatures", () => {
    const inner =
      "0x81d4b4981670cb18f99f0b4a66446df1bf5b204d24cfcb659bf38ba27a4359b5711649ec2423c5e1247245eba2964679b6a1dbb85c992ae40b9b00c6935b02ff1b" as Hex;
    const raw = `${VALIDATOR}${inner.slice(2)}` as Hex;
    const wrapped = wrapNestedSafeOwnerSignature(PARENT, raw);
    expect(wrapped.toLowerCase().startsWith(VALIDATOR.toLowerCase())).toBe(true);
  });

  it("uses session validator when raw signature is a plain ECDSA blob", () => {
    const ecdsa =
      "0x81d4b4981670cb18f99f0b4a66446df1bf5b204d24cfcb659bf38ba27a4359b5711649ec2423c5e1247245eba2964679b6a1dbb85c992ae40b9b00c6935b02ff1b" as Hex;
    const wrapped = wrapNestedSafeOwnerSignature(PARENT, ecdsa, VALIDATOR);
    expect(wrapped.toLowerCase().startsWith(VALIDATOR.toLowerCase())).toBe(true);
  });
});

describe("buildMultiChainSessionTypedData", () => {
  it("targets the child Safe account address", () => {
    const session = {
      chainId: 1n,
      sessionValidator: VALIDATOR,
      sessionValidatorInitData: "0x" as const,
      salt: `0x${"11".repeat(32)}` as `0x${string}`,
      permitERC4337Paymaster: false,
      userOpPolicies: [],
      erc7739Policies: {
        allowedERC7739Content: [],
        erc1271Policies: [],
      },
      actions: [],
    };
    const typedData = buildMultiChainSessionTypedData({
      childSafeAddress: CHILD,
      sessions: [session],
      sessionNonces: [2n],
      permitGenericPolicy: true,
    });
    expect(typedData.primaryType).toBe("MultiChainSession");
    expect(typedData.message.sessionsAndChainIds[0].session.account).toBe(
      CHILD,
    );
    expect(typedData.message.sessionsAndChainIds[0].session.permissions
      .ignoreSecurityAttestations).toBe(true);
  });
});