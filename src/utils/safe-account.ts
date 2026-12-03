/**
 * Safe Account Utilities
 * Safe wallet deployment using Permissionless and Rhinestone Module SDK
 */

import {
  RHINESTONE_ATTESTER_ADDRESS,
  OWNABLE_VALIDATOR_ADDRESS,
  getOwnableValidator,
  getAccount,
  getEnableSessionDetails,
  getPermissionId,
  getSessionNonce,
  type Session,
} from "@rhinestone/module-sdk";
import { toSafeSmartAccount } from "permissionless/accounts";
import {
  getAddress,
  isAddressEqual,
  type Address,
  type Hash,
  type Hex,
  type PublicClient,
  type WalletClient,
  fromHex,
  toHex,
} from "viem";
import type { Chain } from "viem/chains";
import {
  type SmartAccount,
  entryPoint07Address,
} from "viem/account-abstraction";
import type { SupportedChainId } from "../config/chains";
import { ENDPOINTS } from "../config/endpoints";
import { OWNABLE_VALIDATOR_ABI } from "../config/abis";
import {
  OWNABLE_VALIDATOR,
  OWNABLE_VALIDATOR_DEPLOYMENTS,
} from "../config/modules";
import type { InternalStrategy } from "./strategy";
import {
  buildMultiChainSessionTypedData,
  buildSafeSignatureBytes,
  signMultiChainSessionTypedData,
  wrapNestedSafeOwnerSignature,
} from "./safe-signature";

export interface SafeAccountReadConfig {
  safeOwnerAddress: Address;
  chain: Chain;
  publicClient: PublicClient;
}

export interface SafeAccountWriteConfig extends SafeAccountReadConfig {
  owner: WalletClient;
  /** Deployed child Zyfai Safe from the execution API (required for nested owners). */
  childSafeAddress?: Address;
}

export interface SafeDeploymentResult {
  safeAddress: Address;
  txHash?: Hash;
  isDeployed: boolean;
  /**
   * Set when the API deployed through a typed-data intent (Safe owner): whether it also
   * registered the intent session key.
   */
  sessionKeyCreated?: boolean;
}

type TypedDataFields = Record<string, { name: string; type: string }[]>;

/** The API serialises uint fields as hex strings; the wallet signs them as integers. */
export const decodeTypedDataIntegers = (
  types: TypedDataFields,
  type: string,
  value: unknown,
): unknown => {
  if (type.endsWith("]")) {
    const inner = type.slice(0, type.lastIndexOf("["));
    return (value as unknown[]).map((item) =>
      decodeTypedDataIntegers(types, inner, item),
    );
  }
  if (types[type]) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      types[type].map((field) => [
        field.name,
        decodeTypedDataIntegers(types, field.type, record[field.name]),
      ]),
    );
  }
  if (/^u?int\d*$/.test(type)) return BigInt(value as string | number);
  return value;
};

/** The submit call waits for the intent to execute on-chain. */
const TYPED_DATA_DEPLOY_TIMEOUT_MS = 180_000;

// Constants
const SAFE_7579_ADDRESS = "0x7579EE8307284F293B1927136486880611F20002";
const ERC7579_LAUNCHPAD_ADDRESS = "0x7579011aB74c46090561ea277Ba79D510c6C00ff";
const ACCOUNT_SALT = "zyfai";

/**
 * Gets the Safe smart account configuration
 */
export const getSafeAccount = async (
  config: SafeAccountReadConfig
): Promise<SmartAccount> => {
  const { safeOwnerAddress, publicClient } = config;

  if (!safeOwnerAddress) {
    throw new Error("Safe owner address is required");
  }

  // Ensure address is properly formatted (checksummed)
  const formattedOwnerAddress = getAddress(safeOwnerAddress);

  const ownableValidator = getOwnableValidator({
    owners: [formattedOwnerAddress],
    threshold: 1,
  });

  // Convert string salt to hex if needed
  const saltHex = fromHex(toHex(ACCOUNT_SALT), "bigint");

  const tempOwner = {
    address: formattedOwnerAddress,
    type: "json-rpc" as const,
  };

  const safeAccount = await toSafeSmartAccount({
    client: publicClient,
    owners: [tempOwner],
    version: "1.4.1",
    entryPoint: {
      address: entryPoint07Address,
      version: "0.7",
    },
    safe4337ModuleAddress: SAFE_7579_ADDRESS,
    erc7579LaunchpadAddress: ERC7579_LAUNCHPAD_ADDRESS,
    attesters: [RHINESTONE_ATTESTER_ADDRESS],
    attestersThreshold: 1,
    validators: [
      {
        address: ownableValidator.address,
        context: ownableValidator.initData,
      },
    ],
    saltNonce: saltHex,
  });

  return safeAccount;
};

/**
 * Gets the deterministic Safe address for an owner
 */
export const getDeterministicSafeAddress = async (
  config: SafeAccountReadConfig
): Promise<Address> => {
  try {
    const safeAccount = await getSafeAccount(config);
    return await safeAccount.getAddress();
  } catch (error) {
    throw new Error(
      `Failed to get deterministic Safe address: ${(error as Error).message}`
    );
  }
};

/**
 * Checks if a Safe account is deployed
 */
export const isSafeDeployed = async (
  address: Address,
  publicClient: PublicClient
): Promise<boolean> => {
  try {
    const code = await publicClient.getCode({ address });
    return !!code && code !== "0x";
  } catch (error) {
    console.error("Error checking if Safe is deployed:", error);
    return false;
  }
};

/**
 * Checks on-chain whether userAddress is an OwnableValidator owner of the Safe.
 *
 * Predeployed (pool) wallets use OWNABLE_VALIDATOR from modules.ts; legacy
 * wallets deployed via this SDK use OWNABLE_VALIDATOR_ADDRESS from
 * @rhinestone/module-sdk. Both are queried so either wallet type works.
 * Returns false if the Safe is not initialized on a validator or on RPC errors.
 */
export const isOwnableValidatorOwner = async (
  safeAddress: Address,
  userAddress: Address,
  publicClient: PublicClient
): Promise<boolean> => {
  const normalizedUser = getAddress(userAddress);
  const normalizedSafe = getAddress(safeAddress);

  const validatorAddresses = Array.from(
    new Set([
      getAddress(OWNABLE_VALIDATOR),
      getAddress(OWNABLE_VALIDATOR_ADDRESS as Address),
    ])
  );

  for (const validatorAddress of validatorAddresses) {
    try {
      const owners = await publicClient.readContract({
        address: validatorAddress,
        abi: OWNABLE_VALIDATOR_ABI,
        functionName: "getOwners",
        args: [normalizedSafe],
      });

      if (
        owners.some((owner) => getAddress(owner) === normalizedUser)
      ) {
        return true;
      }
    } catch {
      // Not initialized on this validator, or RPC failure — try the next one.
    }
  }

  return false;
};

/**
 * EIP-7702 delegation designator (`0xef0100` plus the delegated address).
 * `eth_getCode` is non-empty, but the account is still an EOA.
 */
export const isEip7702Delegation = (
  code: string | undefined | null,
): boolean => !!code && code.toLowerCase().startsWith("0xef0100");

/**
 * True when the address has contract code that is not an EIP-7702 delegation.
 * Used to decide a Safe contract-signature envelope. A delegated EOA stays raw.
 */
export const hasPersistentContractCode = (
  code: string | undefined | null,
): boolean => !!code && code !== "0x" && !isEip7702Delegation(code);

/**
 * Gets the account type (EOA or Safe)
 */
export const getAccountType = async (
  address: Address,
  publicClient: PublicClient
): Promise<"EOA" | "Safe" | "Unknown"> => {
  try {
    const code = await publicClient.getCode({ address });

    if (!code || code === "0x" || code.length === 2 || isEip7702Delegation(code)) {
      return "EOA";
    }


    // Check if it's a Safe by attempting to read the threshold
    try {
      const threshold = await publicClient.readContract({
        address,
        abi: [
          {
            inputs: [],
            name: "getThreshold",
            outputs: [{ internalType: "uint256", name: "", type: "uint256" }],
            stateMutability: "view",
            type: "function",
          },
        ],
        functionName: "getThreshold",
      });

      if (threshold !== undefined) {
        return "Safe";
      }
    } catch {
      // Not a Safe contract
    }

    return "Unknown";
  } catch (error) {
    console.error("Error checking account type:", error);
    return "Unknown";
  }
};

export interface DeploySafeAccountConfig extends SafeAccountWriteConfig {
  httpClient: any; // HttpClient instance from SDK
  chainId: SupportedChainId;
  strategy?: InternalStrategy;
}

export const deploySafeAccount = async (
  config: DeploySafeAccountConfig
): Promise<SafeDeploymentResult> => {
  try {
    const {
      owner,
      httpClient,
      chainId,
      publicClient,
      safeOwnerAddress,
      strategy,
    } = config;

    if (!owner || !owner.account) {
      throw new Error(
        "Wallet not connected. Please connect your wallet first."
      );
    }

    console.log("strategy", strategy);
    // Only send a strategy the caller set. The API stores one whenever it is
    // present, including when the Safe is already deployed and nothing is left
    // to sign. Callers that want the conservative default pass it explicitly.
    const strategyBody = strategy ? { strategy } : {};
    // Step 1: Call backend to get userOpHashToSign
    const prepareResponse = (await httpClient.post(
      `${ENDPOINTS.SAFE_DEPLOY}?chainId=${chainId}`,
      strategyBody
    )) as {
      success: boolean;
      userOpHashToSign?: Hex;
      safeAddress?: Address;
      status: string;
      signingMode?: string;
      threshold?: number;
      expiresAt?: number;
      sessionKeyCreated?: boolean;
      typedData?: {
        domain: Record<string, unknown>;
        types: TypedDataFields;
        primaryType: string;
        message: Record<string, unknown>;
      };
    };

    console.log("prepareResponse", prepareResponse);

    if (prepareResponse.success && !prepareResponse.userOpHashToSign) {
      return {
        safeAddress: prepareResponse.safeAddress || "0x",
        txHash: "0x0",
        isDeployed: true,
        sessionKeyCreated: prepareResponse.sessionKeyCreated,
      };
    }

    // A Safe owner signs EIP-712 only: the API deploys the child through an intent and
    // returns its typed data. The API wraps the owner signature; send it as the wallet returns it.
    if (prepareResponse.signingMode === "typed-data") {
      if (!prepareResponse.typedData) {
        throw new Error(
          "Backend answered typed-data without typedData. Response: " +
            JSON.stringify(prepareResponse),
        );
      }
      const { domain, types, primaryType, message } = prepareResponse.typedData;
      const fields = Object.fromEntries(
        Object.entries(types).filter(([name]) => name !== "EIP712Domain"),
      );
      console.info(
        `[ZyfaiSDK] safe-deploy typed-data chainId=${chainId} owner=${safeOwnerAddress} ` +
          `safe=${prepareResponse.safeAddress} threshold=${prepareResponse.threshold} ` +
          `expiresAt=${prepareResponse.expiresAt}`,
      );
      const typedDataSignature = await owner.signTypedData({
        account: owner.account,
        domain,
        types: fields,
        primaryType,
        message: decodeTypedDataIntegers(fields, primaryType, message) as Record<
          string,
          unknown
        >,
      });
      const deployed = (await httpClient.post(
        `${ENDPOINTS.SAFE_DEPLOY}?chainId=${chainId}`,
        { typedDataSignature, ...strategyBody },
        { timeout: TYPED_DATA_DEPLOY_TIMEOUT_MS },
      )) as {
        success: boolean;
        safeAddress?: Address;
        txHash?: string;
        status: string;
        sessionKeyCreated?: boolean;
      };
      if (!deployed.success || !deployed.safeAddress) {
        throw new Error(`Safe deployment failed: ${JSON.stringify(deployed)}`);
      }
      if (
        prepareResponse.safeAddress &&
        !isAddressEqual(deployed.safeAddress, prepareResponse.safeAddress)
      ) {
        throw new Error(
          `safe-deploy deployed ${deployed.safeAddress}, not the prepared ${prepareResponse.safeAddress}`,
        );
      }
      return {
        safeAddress: deployed.safeAddress,
        txHash: deployed.txHash as Hash | undefined,
        isDeployed: true,
        sessionKeyCreated: deployed.sessionKeyCreated ?? false,
      };
    }

    if (!prepareResponse.userOpHashToSign) {
      throw new Error(
        "Backend did not return userOpHashToSign. Response: " +
          JSON.stringify(prepareResponse)
      );
    }

    const userOpHashToSign = prepareResponse.userOpHashToSign;

    // Step 2: Sign the userOpHashToSign with the user's wallet
    const userOpSignature = await owner.signMessage({
      account: owner.account,
      message: { raw: userOpHashToSign },
    });

    // The execution API registers `safeOwnerAddress` as the OwnableValidator owner. When that
    // owner is a contract, `CheckSignatures.recoverNSignatures` only reaches it through the Safe
    // `v == 0` sentinel; a bare 65-byte signature is ecrecovered to an EOA and the userOp fails
    // with AA24. `owner.signMessage` already signed the EIP-191 digest the validator checks, so
    // only the contract-signature envelope is missing.
    const ownerAddress = getAddress(safeOwnerAddress);
    // An unreachable RPC must not break the EOA deploy path, which needs no envelope. A contract
    // owner then reaches the bundler unwrapped and fails with AA24, exactly as before this check.
    const ownerCode = await publicClient
      .getCode({ address: ownerAddress })
      .catch((error: unknown) => {
        console.warn(
          `[ZyfaiSDK] Could not read code at owner ${ownerAddress}: ` +
            `${(error as Error).message}. Submitting the owner signature unwrapped; ` +
            "a contract owner will be rejected with AA24.",
        );
        return undefined;
      });
    const delegatedEoa = isEip7702Delegation(ownerCode);
    const wrapContractSignature = hasPersistentContractCode(ownerCode);
    const ownerKind = delegatedEoa
      ? "eip7702"
      : wrapContractSignature
        ? "contract"
        : "eoa";
    console.info(
      `[ZyfaiSDK] safe-deploy signature chainId=${chainId} owner=${ownerAddress} ` +
        `ownerKind=${ownerKind} wrapped=${wrapContractSignature}`,
    );
    const signatureToSubmit = wrapContractSignature
      ? buildSafeSignatureBytes([
          {
            signer: ownerAddress,
            data: userOpSignature,
            isContractSignature: true,
          },
        ])
      : userOpSignature;

    // Step 3: Call backend again with the signature to complete deployment
    const deployResponse = (await httpClient.post(
      `${ENDPOINTS.SAFE_DEPLOY}?chainId=${chainId}`,
      { userOpSignature: signatureToSubmit, ...strategyBody }
    )) as {
      success: boolean;
      safeAddress?: Address;
      txHash?: string;
      status: string;
    };

    if (!deployResponse.success) {
      throw new Error(
        `Safe deployment failed: ${JSON.stringify(deployResponse)}`
      );
    }

    return {
      safeAddress: deployResponse.safeAddress || "0x",
      txHash: deployResponse.txHash as Hash | undefined,
      isDeployed: true,
    };
  } catch (error) {
    throw new Error(
      `Failed to deploy Safe account: ${(error as Error).message}`
    );
  }
};

export interface SigningParams {
  permitGenericPolicy: boolean;
  ignoreSecurityAttestations: boolean;
}

/**
 * Sign session key for delegated transactions
 * Creates a signature that allows the session key to execute transactions on behalf of the Safe
 */
export const signSessionKey = async (
  config: SafeAccountWriteConfig,
  sessions: Session[],
  allPublicClients?: PublicClient[],
  signingParams?: SigningParams
): Promise<{ signature: Hex; sessionNonces: bigint[] }> => {
  const { owner, publicClient, safeOwnerAddress } = config;

  if (!owner || !owner.account) {
    throw new Error("Wallet not connected. Please connect your wallet first.");
  }

  const ownerAccountType = await getAccountType(
    safeOwnerAddress,
    publicClient,
  );

  if (ownerAccountType === "Safe") {
    return signNestedOwnerSessionKey(
      config,
      sessions,
      allPublicClients,
      signingParams,
    );
  }

  // Get the Safe account
  const safeAccount = await getSafeAccount(config);

  // Create account object for Rhinestone
  const account = getAccount({
    address: safeAccount.address,
    type: "safe",
  });

  // Use provided public clients or default to the config's public client
  // Sessions may target multiple chains, so we need clients for all of them
  const clients = allPublicClients || [publicClient];

  // Get session nonces for each session using the appropriate client
  const sessionNonces = await Promise.all(
    sessions.map((session) => {
      // Find the client for this session's chain
      const sessionChainId = Number(session.chainId);
      const client =
        clients.find((c) => c.chain?.id === sessionChainId) || publicClient;

      return getSessionNonce({
        client,
        account,
        permissionId: getPermissionId({
          session,
        }),
      });
    })
  );

  // Get session details to sign
  const sessionDetails = await getEnableSessionDetails({
    sessions,
    account,
    clients,
    permitGenericPolicy: signingParams?.permitGenericPolicy ?? true,
    sessionNonces,
    ignoreSecurityAttestations:
      signingParams?.ignoreSecurityAttestations ?? false,
  });

  // Sign the permission enable hash with the owner
  const signature = await owner.signMessage({
    account: owner.account,
    message: {
      raw: sessionDetails.permissionEnableHash,
    },
  });

  return {
    signature,
    sessionNonces,
  };
};

const IS_MODULE_INSTALLED_ABI = [
  {
    type: "function",
    name: "isModuleInstalled",
    stateMutability: "view",
    inputs: [
      { name: "moduleTypeId", type: "uint256" },
      { name: "module", type: "address" },
      { name: "additionalContext", type: "bytes" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;

/** Find which OwnableValidator deployment the child Safe routes owner signatures to. */
async function resolveOwnerValidator(
  publicClient: PublicClient,
  childSafeAddress: Address,
): Promise<Address> {
  for (const candidate of OWNABLE_VALIDATOR_DEPLOYMENTS) {
    const installed = await publicClient
      .readContract({
        address: childSafeAddress,
        abi: IS_MODULE_INSTALLED_ABI,
        functionName: "isModuleInstalled",
        args: [1n, candidate, "0x"],
      })
      .catch(() => false);
    if (installed) return candidate;
  }
  throw new Error(
    `No known OwnableValidator is installed on Safe ${childSafeAddress}. ` +
      "A nested Safe owner signature cannot be routed to a validator.",
  );
}

async function signNestedOwnerSessionKey(
  config: SafeAccountWriteConfig,
  sessions: Session[],
  allPublicClients?: PublicClient[],
  signingParams?: SigningParams,
): Promise<{ signature: Hex; sessionNonces: bigint[] }> {
  const { owner, publicClient, safeOwnerAddress } = config;

  const derivedChild = (await getSafeAccount(config)).address;
  const childSafeAddress = getAddress(
    config.childSafeAddress ?? derivedChild,
  );
  const account = getAccount({
    address: childSafeAddress,
    type: "safe",
  });

  const clients = allPublicClients || [publicClient];
  const sessionNonces = await Promise.all(
    sessions.map((session) => {
      const sessionChainId = Number(session.chainId);
      const client =
        clients.find((c) => c.chain?.id === sessionChainId) || publicClient;

      return getSessionNonce({
        client,
        account,
        permissionId: getPermissionId({
          session,
        }),
      });
    }),
  );

  const permitGenericPolicy = signingParams?.permitGenericPolicy ?? true;

  const typedData = buildMultiChainSessionTypedData({
    childSafeAddress,
    sessions,
    sessionNonces,
    permitGenericPolicy,
  });

  // `session.sessionValidator` validates the session key itself, not the parent Safe. The child
  // Safe routes `isValidSignature` to the validator named in the first 20 bytes, so this must be
  // the OwnableValidator that holds the parent Safe as owner — the one the execution API installed
  // at deployment. Both known deployments are in use, so resolve the installed one.
  const ownerValidator = await resolveOwnerValidator(
    publicClient,
    childSafeAddress,
  );

  const rawSignature = await signMultiChainSessionTypedData(owner, typedData);
  const signature = wrapNestedSafeOwnerSignature(
    safeOwnerAddress,
    rawSignature,
    ownerValidator,
  );

  return {
    signature,
    sessionNonces,
  };
};
