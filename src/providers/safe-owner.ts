/**
 * Test-only EIP-1193 provider for a threshold-1 parent Safe.
 *
 * Integration tests sign with `PRIVATE_KEY` through
 * `createNestedSafeDepositProvider`. Partners connect the Safe itself with
 * WalletConnect or the Safe App. This module is not exported from `@zyfai/sdk`.
 */

import {
  type Account,
  type Address,
  type Chain,
  type Hex,
  type WalletClient,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  hashMessage,
  hashTypedData,
  hexToSignature,
  http,
  isAddress,
  parseAbi,
  signatureToHex,
  stringToHex,
} from "viem";

const EIP1271_MAGIC_VALUE = "0x1626ba7e";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

/**
 * EIP-1193 wallet, such as an injected provider or WalletConnect.
 */
export interface SafeOwnerEip1193 {
  /**
   * JSON-RPC request on the owner wallet.
   *
   * @param args - Method and optional params.
   * @returns The wallet's RPC result.
   */
  request: (args: {
    method: string;
    params?: readonly unknown[] | undefined;
  }) => Promise<unknown>;
}

/**
 * Owner wallet used to sign Safe hashes and pay gas for `execTransaction`.
 * Pass the wallet the integrator already connected. A raw private key is not required.
 */
export type SafeOwnerWallet = Account | WalletClient | SafeOwnerEip1193;

const SAFE_ABI = parseAbi([
  "function getThreshold() view returns (uint256)",
  "function getOwners() view returns (address[])",
  "function nonce() view returns (uint256)",
  "function getMessageHash(bytes message) view returns (bytes32)",
  "function getTransactionHash(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, uint256 _nonce) view returns (bytes32)",
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool)",
  "function isValidSignature(bytes32 _dataHash, bytes _signature) view returns (bytes4)",
]);

type Eip712Field = { name: string; type: string };
type Eip712Types = Record<string, readonly Eip712Field[]>;

/**
 * Arguments for {@link createSafeOwnerProvider}.
 *
 * @remarks
 * The Safe must be deployed on `chain` and its threshold must be 1. `owner` is
 * that owner's existing wallet. For a 2-of-4 treasury, connect the Safe itself
 * with WalletConnect or the Safe App and pass that provider to
 * {@link ZyfaiSDK.connectAccount}. One signer cannot execute a 2-of-4.
 */
export interface SafeOwnerProviderConfig {
  /**
   * Parent Safe that becomes the connected account and the `userAddress` on
   * `sendDeposit` and `withdrawFunds`.
   */
  safeAddress: Address;
  /**
   * Wallet of an owner of `safeAddress`. A viem wallet client, a local account,
   * or an EIP-1193 provider. This wallet pays gas when the threshold is 1.
   */
  owner: SafeOwnerWallet;
  /** Chain where `safeAddress` has contract code. A Safe on Ethereum is not usable on Base. */
  chain: Chain;
}

/**
 * EIP-1193 provider whose accounts are the parent Safe, not the owner EOA.
 *
 * @remarks
 * `eth_requestAccounts` returns the Safe. `personal_sign` and
 * `eth_signTypedData_v4` produce signatures the Safe accepts via `isValidSignature`.
 * `eth_sendTransaction` calls `execTransaction` and waits for the receipt.
 * Used by integration tests. Not part of the published package entry.
 */
export interface SafeOwnerProvider {
  /**
   * JSON-RPC entry used by viem when the SDK signs or sends.
   *
   * @param args - Method name (`eth_requestAccounts`, `personal_sign`, `eth_signTypedData_v4`, `eth_sendTransaction`) and optional params.
   * @returns Accounts, a signature, or the executed transaction hash.
   */
  request: (args: {
    method: string;
    params?: readonly unknown[] | undefined;
  }) => Promise<unknown>;
}

/**
 * Create an EIP-1193 provider that signs as a threshold-1 Safe.
 *
 * @remarks
 * Integration tests only, via `createNestedSafeDepositProvider`. The published
 * SDK does not export this. A partner connects the Safe with WalletConnect or
 * the Safe App.
 *
 * @param config - Safe address, the owner key or wallet, and the chain where the Safe is deployed.
 * @returns A provider whose account is `config.safeAddress`.
 *
 * @throws If `safeAddress` is not an address, or `owner` cannot sign.
 * @throws If the Safe has no code on `config.chain`.
 * @throws If the threshold is above 1.
 * @throws If the wallet address is not an owner of the Safe.
 *
 * @internal
 */
export async function createSafeOwnerProvider(
  config: SafeOwnerProviderConfig,
): Promise<SafeOwnerProvider> {
  if (!isAddress(config.safeAddress)) {
    throw new Error("safeAddress must be an Ethereum address");
  }

  const safeAddress = getAddress(config.safeAddress);
  const publicClient = createPublicClient({
    chain: config.chain,
    transport: http(),
  });
  const ownerWallet = await resolveOwnerWallet(config.owner, config.chain);

  const code = await publicClient.getCode({ address: safeAddress });
  if (!code || code === "0x") {
    throw new Error(
      `Safe ${safeAddress} has no code on chain ${config.chain.id}`,
    );
  }

  const [threshold, owners] = await Promise.all([
    publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: "getThreshold",
    }),
    publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: "getOwners",
    }),
  ]);
  // One signer cannot satisfy execTransaction when the threshold is 2 or
  // more. A 2-of-4 connects its Safe wallet; sendDeposit waits for the other
  // owners to execute the proposal.
  if (threshold !== 1n) {
    throw new Error(
      `Safe ${safeAddress} threshold is ${threshold.toString()}. ` +
        "createSafeOwnerProvider can execute only a threshold-1 Safe. " +
        "For a multisig such as 2-of-4, connect the Safe with WalletConnect or the Safe App " +
        "and pass that provider to connectAccount. sendDeposit waits while the other owners confirm.",
    );
  }
  const ownerAddress = ownerWallet.address;
  if (!owners.some((owner) => getAddress(owner) === ownerAddress)) {
    throw new Error(`${ownerAddress} is not an owner of Safe ${safeAddress}`);
  }

  const signSafeDigest = async (dataHash: Hex): Promise<Hex> => {
    const encoded = encodeAbiParameters([{ type: "bytes32" }], [dataHash]);
    const messageHash = await publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: "getMessageHash",
      args: [encoded],
    });
    return ownerWallet.signHash(messageHash);
  };

  const probeHash = hashMessage("zyfai safe owner");
  const probeSignature = await signSafeDigest(probeHash);
  const magic = await publicClient.readContract({
    address: safeAddress,
    abi: SAFE_ABI,
    functionName: "isValidSignature",
    args: [probeHash, probeSignature],
  });
  if (magic.toLowerCase() !== EIP1271_MAGIC_VALUE) {
    throw new Error(
      `Safe ${safeAddress} rejected the owner signature (isValidSignature returned ${magic})`,
    );
  }

  const executeFromSafe = async (tx: {
    to: Address;
    data: Hex;
    value: bigint;
  }): Promise<Hex> => {
    const nonce = await publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: "nonce",
    });
    const safeTxHash = await publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: "getTransactionHash",
      args: [
        tx.to,
        tx.value,
        tx.data,
        0,
        0n,
        0n,
        0n,
        ZERO_ADDRESS,
        ZERO_ADDRESS,
        nonce,
      ],
    });
    const signature = await ownerWallet.signHash(safeTxHash);
    const data = encodeFunctionData({
      abi: SAFE_ABI,
      functionName: "execTransaction",
      args: [
        tx.to,
        tx.value,
        tx.data,
        0,
        0n,
        0n,
        0n,
        ZERO_ADDRESS,
        ZERO_ADDRESS,
        signature,
      ],
    });
    const hash = await ownerWallet.sendTransaction({
      to: safeAddress,
      data,
      value: 0n,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      throw new Error(`Safe transaction reverted: ${hash}`);
    }
    return hash;
  };

  return {
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") {
        return [safeAddress];
      }
      if (method === "personal_sign" || method === "eth_sign") {
        return signSafeDigest(personalSignDigest(params));
      }
      if (
        method === "eth_signTypedData_v4" ||
        method === "eth_signTypedData"
      ) {
        return signSafeDigest(typedDataDigest(params));
      }
      if (
        method === "eth_sendTransaction" ||
        method === "wallet_sendTransaction"
      ) {
        return executeFromSafe(readSafeTransaction(params));
      }
      return publicClient.request({
        method: method as "eth_chainId",
        params: (params ?? []) as never,
      });
    },
  };
}

type ResolvedOwner = {
  address: Address;
  signHash: (hash: Hex) => Promise<Hex>;
  signTypedData: (params: readonly unknown[] | undefined) => Promise<Hex>;
  sendTransaction: (tx: {
    to: Address;
    data: Hex;
    value: bigint;
  }) => Promise<Hex>;
};

async function resolveOwnerWallet(
  owner: SafeOwnerWallet,
  chain: Chain,
): Promise<ResolvedOwner> {
  // LocalAccount from privateKeyToAccount has signMessage; resolve it before WalletClient.
  if (isHashSigner(owner)) {
    const address = getAddress(owner.address);
    const wallet = createWalletClient({
      account: owner,
      chain,
      transport: http(),
    });
    return {
      address,
      signHash: (hash) => owner.sign({ hash }),
      signTypedData: (params) => signAccountTypedData(owner, params),
      sendTransaction: (tx) =>
        wallet.sendTransaction({
          account: owner,
          chain,
          to: tx.to,
          data: tx.data,
          value: tx.value,
        }),
    };
  }

  if (isWalletClient(owner)) {
    const address = await walletClientAddress(owner);
    return {
      address,
      signHash: (hash) =>
        signOwnerHash(looseRequest(owner.request), owner.account, address, hash),
      signTypedData: (params) => {
        const { domain, types, primaryType, message } =
          parseTypedDataPayload(params);
        return owner.signTypedData({
          account: owner.account ?? address,
          domain,
          types,
          primaryType,
          message,
        });
      },
      sendTransaction: (tx) =>
        owner.sendTransaction({
          account: owner.account ?? address,
          chain: owner.chain ?? chain,
          to: tx.to,
          data: tx.data,
          value: tx.value,
        }),
    };
  }

  if (isEip1193(owner)) {
    const address = await eip1193Address(owner);
    return {
      address,
      signHash: (hash) =>
        signOwnerHash(looseRequest(owner.request), undefined, address, hash),
      signTypedData: async (params) => {
        const { requestPayload } = parseTypedDataPayload(params);
        const signature = await owner.request({
          method: "eth_signTypedData_v4",
          params: [address, JSON.stringify(requestPayload)],
        });
        if (typeof signature !== "string" || !signature.startsWith("0x")) {
          throw new Error("Owner wallet did not return a typed-data signature");
        }
        return signature as Hex;
      },
      sendTransaction: async (tx) => {
        const hash = await owner.request({
          method: "eth_sendTransaction",
          params: [
            {
              from: address,
              to: tx.to,
              data: tx.data,
              value: tx.value === 0n ? "0x0" : `0x${tx.value.toString(16)}`,
            },
          ],
        });
        if (typeof hash !== "string" || !hash.startsWith("0x")) {
          throw new Error("Owner wallet did not return a transaction hash");
        }
        return hash as Hex;
      },
    };
  }

  throw new Error(
    "owner must be a viem wallet client, an account that can sign hashes, or an EIP-1193 provider",
  );
}

function isWalletClient(owner: SafeOwnerWallet): owner is WalletClient {
  return (
    typeof owner === "object" &&
    owner !== null &&
    "transport" in owner &&
    "sendTransaction" in owner &&
    typeof owner.sendTransaction === "function"
  );
}

function isHashSigner(
  owner: SafeOwnerWallet,
): owner is Account & {
  address: Address;
  sign: (parameters: { hash: Hex }) => Promise<Hex>;
} {
  return (
    typeof owner === "object" &&
    owner !== null &&
    "address" in owner &&
    "sign" in owner &&
    typeof owner.sign === "function" &&
    !("transport" in owner)
  );
}

function isEip1193(owner: SafeOwnerWallet): owner is SafeOwnerEip1193 {
  return (
    typeof owner === "object" &&
    owner !== null &&
    "request" in owner &&
    typeof owner.request === "function" &&
    !("transport" in owner) &&
    !isHashSigner(owner)
  );
}

type LooseRequest = (args: {
  method: string;
  params?: readonly unknown[] | undefined;
}) => Promise<unknown>;

function looseRequest(
  request: WalletClient["request"] | SafeOwnerEip1193["request"],
): LooseRequest {
  return request as LooseRequest;
}

async function walletClientAddress(owner: WalletClient): Promise<Address> {
  if (owner.account?.address && isAddress(owner.account.address)) {
    return getAddress(owner.account.address);
  }
  return requestAccount(looseRequest(owner.request));
}

async function eip1193Address(owner: SafeOwnerEip1193): Promise<Address> {
  return requestAccount(looseRequest(owner.request));
}

async function requestAccount(request: LooseRequest): Promise<Address> {
  const accounts = await request({ method: "eth_requestAccounts" });
  const first = Array.isArray(accounts) ? accounts[0] : undefined;
  if (typeof first !== "string" || !isAddress(first)) {
    throw new Error("Owner wallet did not return an account");
  }
  return getAddress(first);
}

async function signOwnerHash(
  request: LooseRequest,
  account: { sign?: Account["sign"] } | undefined,
  address: Address,
  hash: Hex,
): Promise<Hex> {
  if (account?.sign) {
    return account.sign({ hash });
  }
  const signature = await request({
    method: "personal_sign",
    params: [hash, address],
  });
  if (typeof signature !== "string" || !signature.startsWith("0x")) {
    throw new Error("Owner wallet did not return a signature");
  }
  return asSafeEthSign(signature as Hex);
}

/** Safe treats v > 30 as an eth_sign signature of the 32-byte hash. */
function asSafeEthSign(signature: Hex): Hex {
  const sig = hexToSignature(signature);
  const current =
    sig.v === undefined ? (sig.yParity === 1 ? 28 : 27) : Number(sig.v);
  const v = current >= 27 ? current + 4 : current + 31;
  return signatureToHex({ r: sig.r, s: sig.s, v: BigInt(v) });
}

function personalSignDigest(params: readonly unknown[] | undefined): Hex {
  const [first, second] = params ?? [];
  const message = typeof first === "string" && isAddress(first) ? second : first;
  const hex =
    typeof message === "string" && message.startsWith("0x")
      ? (message as Hex)
      : stringToHex(String(message ?? ""));
  return hashMessage({ raw: hex });
}

type TypedDataPayload = {
  domain: Record<string, unknown>;
  types: Eip712Types;
  primaryType: string;
  message: Record<string, unknown>;
  requestPayload: {
    domain?: Record<string, unknown>;
    types: Eip712Types;
    primaryType: string;
    message: Record<string, unknown>;
  };
};

function parseTypedDataPayload(
  params: readonly unknown[] | undefined,
): TypedDataPayload {
  const [first, second] = params ?? [];
  const payload = typeof first === "string" && isAddress(first) ? second : first;
  const parsed =
    typeof payload === "string"
      ? (JSON.parse(payload) as {
          domain?: Record<string, unknown>;
          types: Eip712Types;
          primaryType: string;
          message: Record<string, unknown>;
        })
      : (payload as {
          domain?: Record<string, unknown>;
          types: Eip712Types;
          primaryType: string;
          message: Record<string, unknown>;
        });
  const types = { ...parsed.types };
  delete types.EIP712Domain;
  const domain = { ...(parsed.domain ?? {}) };
  if (typeof domain.chainId === "string") {
    domain.chainId = BigInt(domain.chainId);
  }
  const message = coerceEip712Value(
    parsed.primaryType,
    parsed.message,
    types,
  ) as Record<string, unknown>;
  return {
    domain,
    types,
    primaryType: parsed.primaryType,
    message,
    requestPayload: parsed,
  };
}

function typedDataDigest(params: readonly unknown[] | undefined): Hex {
  const { domain, types, primaryType, message } = parseTypedDataPayload(params);
  return hashTypedData({ domain, types, primaryType, message });
}

async function signAccountTypedData(
  account: Account,
  params: readonly unknown[] | undefined,
): Promise<Hex> {
  const { domain, types, primaryType, message } = parseTypedDataPayload(params);
  if (!account.signTypedData) {
    throw new Error("Owner account cannot sign typed data");
  }
  return account.signTypedData({
    domain,
    types,
    primaryType,
    message,
  });
}

function coerceEip712Value(
  type: string,
  value: unknown,
  types: Eip712Types,
): unknown {
  if (value == null) return value;
  const array = type.match(/^(.*)\[(\d*)\]$/);
  if (array) {
    if (!Array.isArray(value)) return value;
    return value.map((item) => coerceEip712Value(array[1], item, types));
  }
  const struct = types[type];
  if (struct) {
    if (typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const field of struct) {
      next[field.name] = coerceEip712Value(
        field.type,
        record[field.name],
        types,
      );
    }
    return next;
  }
  if (/^u?int\d*$/.test(type)) {
    if (typeof value === "bigint") return value;
    if (typeof value === "string" || typeof value === "number") {
      return BigInt(value);
    }
  }
  return value;
}

function readSafeTransaction(params: readonly unknown[] | undefined): {
  to: Address;
  data: Hex;
  value: bigint;
} {
  const tx = (Array.isArray(params) ? params[0] : undefined) as
    | { to?: string; data?: string; value?: string | bigint | number }
    | undefined;
  if (!tx?.to || !isAddress(tx.to)) {
    throw new Error("Safe transaction is missing a destination");
  }
  const data =
    typeof tx.data === "string" && tx.data.startsWith("0x")
      ? (tx.data as Hex)
      : ("0x" as Hex);
  let value = 0n;
  if (typeof tx.value === "bigint") value = tx.value;
  else if (typeof tx.value === "number" || typeof tx.value === "string") {
    value = BigInt(tx.value);
  }
  return { to: getAddress(tx.to), data, value };
}
