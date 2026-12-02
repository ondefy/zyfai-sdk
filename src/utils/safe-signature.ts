/**
 * Nested Safe (contract owner) session signatures.
 * Mirrors monorepo nested-safe.utils without @safe-global/protocol-kit.
 */

import type { Session } from "@rhinestone/module-sdk";
import {
  type Address,
  type Hex,
  type WalletClient,
  concat,
  getAddress,
} from "viem";
import { SMART_SESSIONS_VALIDATOR } from "../config/modules";

const EMPTY_DATA = "0x" as const;
const SIGNATURE_LENGTH_BYTES = 65;

type SafeSigPart = {
  signer: Address;
  data: Hex;
  isContractSignature: boolean;
};

function safeSigStaticPart(sig: SafeSigPart, dynamicOffset?: string): string {
  if (sig.isContractSignature) {
    return `${sig.signer.slice(2).padStart(64, "0")}${dynamicOffset ?? ""}00`;
  }
  return sig.data.slice(2);
}

function safeSigDynamicPart(sig: SafeSigPart): string {
  if (!sig.isContractSignature) return "";
  const dynamicPartLength = (sig.data.slice(2).length / 2)
    .toString(16)
    .padStart(64, "0");
  return `${dynamicPartLength}${sig.data.slice(2)}`;
}

/** Concatenate Safe owner signatures (protocol-kit compatible layout). */
export function buildSafeSignatureBytes(signatures: SafeSigPart[]): Hex {
  const sorted = [...signatures].sort((left, right) =>
    left.signer.toLowerCase().localeCompare(right.signer.toLowerCase()),
  );
  let signatureBytes = EMPTY_DATA.slice(2);
  let dynamicBytes = "";
  for (const signature of sorted) {
    if (signature.isContractSignature) {
      const dynamicPartPosition = (
        sorted.length * SIGNATURE_LENGTH_BYTES +
        dynamicBytes.length / 2
      )
        .toString(16)
        .padStart(64, "0");
      signatureBytes += safeSigStaticPart(signature, dynamicPartPosition);
      dynamicBytes += safeSigDynamicPart(signature);
    } else {
      signatureBytes += signature.data.slice(2);
    }
  }
  return `0x${signatureBytes}${dynamicBytes}` as Hex;
}

export function wrapNestedSafeOwnerSignature(
  parentSafe: Address,
  rawSignature: Hex,
  fallbackValidator?: Address,
): Hex {
  const normalizedParent = getAddress(parentSafe);
  const hasValidatorPrefix = rawSignature.length > 132;
  const validator = (
    hasValidatorPrefix
      ? rawSignature.slice(0, 42)
      : fallbackValidator ?? normalizedParent
  ) as Address;
  const inner = (
    hasValidatorPrefix ? (`0x${rawSignature.slice(42)}` as Hex) : rawSignature
  ) as Hex;

  const safeSignature: SafeSigPart = {
    signer: normalizedParent,
    data: inner,
    isContractSignature: true,
  };

  return concat([validator, buildSafeSignatureBytes([safeSignature])]);
}

export function buildMultiChainSessionTypedData(params: {
  childSafeAddress: Address;
  sessions: Session[];
  sessionNonces: bigint[];
  permitGenericPolicy: boolean;
  smartSessionAddress?: Address;
}) {
  const smartSession = params.smartSessionAddress ?? SMART_SESSIONS_VALIDATOR;
  return {
    domain: {
      name: "SmartSession",
      version: "1",
    },
    types: {
      PolicyData: [
        { name: "policy", type: "address" },
        { name: "initData", type: "bytes" },
      ],
      ActionData: [
        { name: "actionTargetSelector", type: "bytes4" },
        { name: "actionTarget", type: "address" },
        { name: "actionPolicies", type: "PolicyData[]" },
      ],
      ERC7739Context: [
        { name: "appDomainSeparator", type: "bytes32" },
        { name: "contentName", type: "string[]" },
      ],
      ERC7739Data: [
        { name: "allowedERC7739Content", type: "ERC7739Context[]" },
        { name: "erc1271Policies", type: "PolicyData[]" },
      ],
      SignedPermissions: [
        { name: "permitGenericPolicy", type: "bool" },
        { name: "permitAdminAccess", type: "bool" },
        { name: "ignoreSecurityAttestations", type: "bool" },
        { name: "permitERC4337Paymaster", type: "bool" },
        { name: "userOpPolicies", type: "PolicyData[]" },
        { name: "erc7739Policies", type: "ERC7739Data" },
        { name: "actions", type: "ActionData[]" },
      ],
      SignedSession: [
        { name: "account", type: "address" },
        { name: "permissions", type: "SignedPermissions" },
        { name: "sessionValidator", type: "address" },
        { name: "sessionValidatorInitData", type: "bytes" },
        { name: "salt", type: "bytes32" },
        { name: "smartSession", type: "address" },
        { name: "nonce", type: "uint256" },
      ],
      ChainSession: [
        { name: "chainId", type: "uint64" },
        { name: "session", type: "SignedSession" },
      ],
      MultiChainSession: [
        { name: "sessionsAndChainIds", type: "ChainSession[]" },
      ],
    },
    primaryType: "MultiChainSession" as const,
    message: {
      sessionsAndChainIds: params.sessions.map((session, index) => ({
        chainId: BigInt(session.chainId),
        session: {
          account: params.childSafeAddress,
          permissions: {
            permitGenericPolicy: params.permitGenericPolicy,
            permitAdminAccess: false,
            ignoreSecurityAttestations: true,
            permitERC4337Paymaster: session.permitERC4337Paymaster,
            userOpPolicies: session.userOpPolicies,
            erc7739Policies: session.erc7739Policies,
            actions: session.actions,
          },
          sessionValidator: session.sessionValidator,
          sessionValidatorInitData: session.sessionValidatorInitData,
          salt: session.salt,
          smartSession,
          nonce: params.sessionNonces[index],
        },
      })),
    },
  };
}

export async function signMultiChainSessionTypedData(
  walletClient: WalletClient,
  typedData: ReturnType<typeof buildMultiChainSessionTypedData>,
): Promise<Hex> {
  if (!walletClient.account) {
    throw new Error("Wallet not connected. Please connect your wallet first.");
  }
  return walletClient.signTypedData({
    account: walletClient.account,
    domain: typedData.domain,
    types: typedData.types,
    primaryType: typedData.primaryType,
    message: typedData.message,
  });
}