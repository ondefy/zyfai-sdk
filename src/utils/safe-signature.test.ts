import { describe, expect, it } from "vitest";
import {
  SMART_SESSIONS_ADDRESS,
  getSmartSessionsValidator,
} from "@rhinestone/module-sdk";
import { hashTypedData, type Address, type Hex, type WalletClient } from "viem";
import {
  buildMultiChainSessionTypedData,
  buildSafeSignatureBytes,
  signMultiChainSessionTypedData,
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
  const ECDSA =
    "0x81d4b4981670cb18f99f0b4a66446df1bf5b204d24cfcb659bf38ba27a4359b5711649ec2423c5e1247245eba2964679b6a1dbb85c992ae40b9b00c6935b02ff1b" as Hex;

  it("does not duplicate a validator the wallet already prefixed", () => {
    const raw = `${VALIDATOR}${ECDSA.slice(2)}` as Hex;
    const wrapped = wrapNestedSafeOwnerSignature(PARENT, raw, VALIDATOR);
    expect(wrapped.toLowerCase().startsWith(VALIDATOR.toLowerCase())).toBe(
      true,
    );
    expect(wrapped.toLowerCase()).toBe(
      wrapNestedSafeOwnerSignature(PARENT, ECDSA, VALIDATOR).toLowerCase(),
    );
  });

  it("prepends the session validator to a plain ECDSA blob", () => {
    const wrapped = wrapNestedSafeOwnerSignature(PARENT, ECDSA, VALIDATOR);
    expect(wrapped.toLowerCase().startsWith(VALIDATOR.toLowerCase())).toBe(
      true,
    );
  });

  it("never routes the signature to the parent Safe instead of a validator", () => {
    const longSignature = `0x${"ab".repeat(100)}` as Hex;
    const wrapped = wrapNestedSafeOwnerSignature(
      PARENT,
      longSignature,
      VALIDATOR,
    );
    expect(wrapped.toLowerCase().startsWith(VALIDATOR.toLowerCase())).toBe(
      true,
    );
    expect(wrapped.toLowerCase().startsWith(PARENT.toLowerCase())).toBe(false);
  });
});

describe("buildMultiChainSessionTypedData", () => {
  const session = () =>
    ({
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
    }) as never;

  it("signs the SmartSessions this module-sdk addresses, not the pool's", () => {
    const typedData = buildMultiChainSessionTypedData({
      childSafeAddress: CHILD,
      sessions: [session()],
      sessionNonces: [2n],
      permitGenericPolicy: true,
    });
    // getSessionNonce reads the nonce on this instance and the execution API
    // rebuilds the digest with the same one. POOL_SMART_SESSIONS is the 0.4.0
    // deployment; signing it produces a hash session-keys/add rejects.
    const POOL_SMART_SESSIONS = "0x00000000008bDABA73cD9815d79069c247Eb4bDA";
    const signed = typedData.message.sessionsAndChainIds[0].session.smartSession;
    expect(signed).toBe(SMART_SESSIONS_ADDRESS);
    expect(signed).toBe(getSmartSessionsValidator({}).address);
    expect(signed).not.toBe(POOL_SMART_SESSIONS);
  });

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
describe("signMultiChainSessionTypedData", () => {
  it("signs the EIP-191 prefix of the typed-data digest, not the digest", async () => {
    const typedData = buildMultiChainSessionTypedData({
      childSafeAddress: CHILD,
      sessions: [],
      sessionNonces: [],
      permitGenericPolicy: true,
    });
    let signedRaw: Hex | undefined;
    const walletClient = {
      account: { address: PARENT },
      signMessage: async ({ message }: { message: { raw: Hex } }) => {
        signedRaw = message.raw;
        return "0xdead" as Hex;
      },
      signTypedData: async () => {
        throw new Error("must not sign the bare typed-data digest");
      },
    } as unknown as WalletClient;

    await signMultiChainSessionTypedData(walletClient, typedData);

    expect(signedRaw).toBe(hashTypedData(typedData));
  });
});
