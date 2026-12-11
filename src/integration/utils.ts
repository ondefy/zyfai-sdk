import { describe } from "vitest";
import type { Address, Chain, Hex } from "viem";
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddress,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ERC20_ABI } from "../config/abis";
import { createSafeOwnerProvider } from "../providers/safe-owner";
import {
  type BackendEnvironment,
  getDataApiBaseUrl,
  getExecutionApiBaseUrl,
} from "../config/endpoints";
import type { SupportedChainId } from "../config/chains";
import type {
  HistoryEntry,
  Portfolio,
  PositionSlot,
  SDKConfig,
} from "../types";
import { pollUntil } from "../utils/poll";

const PRIVATE_KEY_RE = /^0x[a-fA-F0-9]{64}$/;

const INTEGRATION_ENV_PREFIX: Record<BackendEnvironment, string> = {
  local: "LOCAL",
  staging: "STAGING",
  production: "PRODUCTION",
};

function parseIntegrationEnvironment(
  raw: string | undefined,
): BackendEnvironment {
  const value = (raw ?? "local").trim().toLowerCase();
  switch (value) {
    case "local":
      return "local";
    case "staging":
    case "stage":
      return "staging";
    case "production":
    case "prod":
      return "production";
    default:
      throw new Error(
        `Invalid ZYFAI_ENV="${raw}" — use local, staging, or production`,
      );
  }
}

/** Backend stack for integration tests (`ZYFAI_ENV`, default `local`). */
export function integrationEnvironment(): BackendEnvironment {
  return parseIntegrationEnvironment(process.env.ZYFAI_ENV);
}

/** Env var prefix for the active `ZYFAI_ENV` (`LOCAL`, `STAGING`, `PRODUCTION`). */
export function integrationEnvPrefix(): string {
  return INTEGRATION_ENV_PREFIX[integrationEnvironment()];
}

/**
 * Partner API key for the active environment.
 * Set `LOCAL_ZYFAI_API_KEY`, `STAGING_ZYFAI_API_KEY`, or `PRODUCTION_ZYFAI_API_KEY`
 * in `.env.test` (same `PRIVATE_KEY` across environments).
 */
export function integrationApiKeyVarName(env?: BackendEnvironment): string {
  const target = env ?? integrationEnvironment();
  return `${INTEGRATION_ENV_PREFIX[target]}_ZYFAI_API_KEY`;
}

export function readIntegrationApiKey(
  env?: BackendEnvironment,
): string | undefined {
  const target = env ?? integrationEnvironment();
  return process.env[integrationApiKeyVarName(target)]?.trim();
}

export function integrationApiUrls(): {
  executionApiUrl: string;
  dataApiUrl: string;
} {
  const env = integrationEnvironment();
  return {
    executionApiUrl: getExecutionApiBaseUrl(env),
    dataApiUrl: getDataApiBaseUrl(env),
  };
}

/** SDK constructor overrides for the current `ZYFAI_ENV`. */
export function integrationSdkConfig(): SDKConfig {
  const apiKey = readIntegrationApiKey();
  if (!apiKey) {
    throw new Error(
      `${integrationApiKeyVarName()} is required for integration tests (ZYFAI_ENV=${integrationEnvironment()})`,
    );
  }
  const { executionApiUrl, dataApiUrl } = integrationApiUrls();
  return { apiKey, executionApiUrl, dataApiUrl };
}

/**
 * SDK config for a throwaway partner key from `createIntegrationSdkApiKey`.
 * Sets `bypassMinPortfolio` so 0.1 USDC smokes work on staging/prod (harness only).
 */
export function integrationFreshUserSdkConfig(
  partnerApiKey: string,
): SDKConfig {
  const { executionApiUrl, dataApiUrl } = integrationApiUrls();
  return {
    apiKey: partnerApiKey,
    executionApiUrl,
    dataApiUrl,
    bypassMinPortfolio: true,
  };
}

export function integrationSdkApiKeysAdminKeyVarName(
  env?: BackendEnvironment,
): string {
  const target = env ?? integrationEnvironment();
  return `${INTEGRATION_ENV_PREFIX[target]}_SDK_API_KEYS_ADMIN_API_KEY`;
}

/**
 * `x-api-key` for `POST /admin/sdk-api-keys`.
 * Must match `SDK_API_KEYS_ADMIN_API_KEY` on the target api host.
 */
export function readIntegrationSdkApiKeysAdminKey(
  env?: BackendEnvironment,
): string | undefined {
  const target = env ?? integrationEnvironment();
  return process.env[integrationSdkApiKeysAdminKeyVarName(target)]?.trim();
}

/** 0.1 USDC (6 decimals) — keep fresh-user smokes small on every stack. */
export const FRESH_FUNDED_USER_USDC_AMOUNT = 100_000n;

/**
 * USDC amount for persistent-wallet release smokes (`deposit-withdraw`).
 * Local/staging only — production skips suites with {@link IntegrationSpendProfile}
 * `spends_funds`.
 */
export function integrationSmokeUsdcAmount(
  _chainId: SupportedChainId,
  _assetSymbol: string,
  _safeUsdcBalance: bigint,
): bigint {
  return FRESH_FUNDED_USER_USDC_AMOUNT;
}

/** Whether an integration suite may spend on-chain funds (declare at top of each test file). */
export type IntegrationSpendProfile = "readonly" | "spends_funds";

const PRODUCTION_SPEND_SKIP_REASON =
  "production integration tests must be readonly — this suite spends real funds (use ZYFAI_ENV=staging)";

/**
 * Combined skip reason: credentials/env gate first, then production block for fund spend.
 */
export function skipIntegrationSuiteReason(
  profile: IntegrationSpendProfile,
  credentialsReason: string | undefined,
): string | undefined {
  if (credentialsReason) {
    return credentialsReason;
  }
  if (profile === "spends_funds" && integrationEnvironment() === "production") {
    return PRODUCTION_SPEND_SKIP_REASON;
  }
  return undefined;
}

/** Minimal native token for one deposit tx from the ephemeral EOA. */
export const FRESH_FUNDED_USER_ETH_WEI = 20_000_000_000_000n;

export type FreshFundedUser = {
  privateKey: Hex;
  address: Address;
  apiKey: string;
  funding: { usdcTxHash: Hex; ethTxHash?: Hex };
};

export async function createIntegrationSdkApiKey(
  ownerWalletAddress: Address,
  clientName: string,
): Promise<string> {
  const { executionApiUrl } = integrationApiUrls();
  const adminApiKey = readIntegrationSdkApiKeysAdminKey();
  if (!adminApiKey) {
    throw new Error(
      `Set ${integrationSdkApiKeysAdminKeyVarName()} in .env.test ` +
        `(value must match SDK_API_KEYS_ADMIN_API_KEY on the api server — see README § Fresh-user tests)`,
    );
  }
  const response = await fetch(`${executionApiUrl}/api/v1/admin/sdk-api-keys`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": adminApiKey,
    },
    body: JSON.stringify({ clientName, walletAddress: ownerWalletAddress }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(
      `Failed to create integration SDK API key: ${response.status} ${response.statusText}` +
        (detail ? ` — ${detail}` : "") +
        (response.status === 401 && detail.includes("not configured")
          ? ". Add SDK_API_KEYS_ADMIN_API_KEY to the api server .env and reload PM2."
          : ""),
    );
  }

  const payload = (await response.json()) as { data?: { apiKey?: string } };
  if (!payload.data?.apiKey) {
    throw new Error(
      "Integration SDK API key response did not include an API key",
    );
  }
  return payload.data.apiKey;
}

/**
 * Creates a throwaway EOA, registers an SDK API key, and funds it from `PRIVATE_KEY`.
 *
 * Ephemeral: the generated private key is not persisted. Any ETH or tokens sent to,
 * deposited from, or left on this address are permanently lost when the process exits.
 */
export async function setupFreshFundedUser(options: {
  chain: Chain;
  token: Address;
  depositAmount: bigint;
  fundingEthAmount: bigint;
  clientName: string;
}): Promise<FreshFundedUser> {
  const privateKey = generatePrivateKey();
  const address = privateKeyToAccount(privateKey).address;
  console.warn(
    `[integration] Ephemeral test user ${address}: funds sent to or consumed here are permanently lost.`,
  );
  const apiKey = await createIntegrationSdkApiKey(address, options.clientName);
  const master = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
  const walletClient = createWalletClient({
    account: master,
    chain: options.chain,
    transport: http(),
  });
  const publicClient = createPublicClient({
    chain: options.chain,
    transport: http(),
  });

  let ethTxHash: Hex | undefined;
  if (options.fundingEthAmount > 0n) {
    ethTxHash = await walletClient.sendTransaction({
      to: address,
      value: options.fundingEthAmount,
    });
    const ethReceipt = await publicClient.waitForTransactionReceipt({
      hash: ethTxHash,
    });
    if (ethReceipt.status !== "success") {
      throw new Error("Fresh user ETH funding transaction failed");
    }
  }

  const fundingNonce = await publicClient.getTransactionCount({
    address: master.address,
    blockTag: "pending",
  });
  let usdcTxHash: Hex;
  try {
    usdcTxHash = await walletClient.writeContract({
      address: options.token,
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [address, options.depositAmount],
      nonce: fundingNonce,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const nextNonce = message.match(/next nonce (\d+)/);
    if (!nextNonce) throw error;
    usdcTxHash = await walletClient.writeContract({
      address: options.token,
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [address, options.depositAmount],
      nonce: Number(nextNonce[1]),
    });
  }
  const usdcReceipt = await publicClient.waitForTransactionReceipt({
    hash: usdcTxHash,
    confirmations: 3,
  });
  if (usdcReceipt.status !== "success") {
    throw new Error("Fresh user token funding transaction failed");
  }

  const fundedTokenBalance = await publicClient.readContract({
    address: options.token,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [address],
  });
  if (fundedTokenBalance < options.depositAmount) {
    throw new Error(
      `Fresh user token funding balance ${fundedTokenBalance} is below expected ${options.depositAmount}`,
    );
  }

  return {
    privateKey,
    address,
    apiKey,
    funding: {
      usdcTxHash,
      ...(ethTxHash ? { ethTxHash } : {}),
    },
  };
}

export function integrationEnvReady(): boolean {
  return skipIntegrationReason() === undefined;
}

export function skipIntegrationReason(): string | undefined {
  const apiKey = readIntegrationApiKey();
  const privateKey = process.env.PRIVATE_KEY?.trim();

  if (!apiKey) {
    return `missing ${integrationApiKeyVarName()} — copy env.test.example to .env.test`;
  }
  if (!privateKey) {
    return "missing PRIVATE_KEY — copy env.test.example to .env.test";
  }
  if (!PRIVATE_KEY_RE.test(privateKey)) {
    return "PRIVATE_KEY must be a 32-byte hex string (0x...) in .env.test";
  }
  return undefined;
}

export function freshFundedUserEnvReady(): boolean {
  return skipFreshFundedUserReason() === undefined;
}

export function skipFreshFundedUserReason(): string | undefined {
  const privateKey = process.env.PRIVATE_KEY?.trim();
  const adminApiKey = readIntegrationSdkApiKeysAdminKey();

  if (!privateKey) {
    return "missing PRIVATE_KEY — copy env.test.example to .env.test";
  }
  if (!PRIVATE_KEY_RE.test(privateKey)) {
    return "PRIVATE_KEY must be a 32-byte hex string (0x...) in .env.test";
  }
  if (!adminApiKey) {
    return (
      `missing ${integrationSdkApiKeysAdminKeyVarName()} ` +
      "(must match server SDK_API_KEYS_ADMIN_API_KEY)"
    );
  }
  return undefined;
}

/** Log why a suite was skipped (Vitest skipIf is silent otherwise). */
export function warnIfIntegrationSkipped(
  reason: string | undefined,
  suiteId: string,
): void {
  if (reason) {
    console.warn(`[integration] skip ${suiteId}: ${reason}`);
  }
}

/** Credential gate paired with {@link IntegrationSpendProfile} in integration suites. */
export type IntegrationCredentialGate = "persistent_wallet" | "fresh_user";

export type IntegrationSuiteOptions = {
  spendProfile: IntegrationSpendProfile;
  /**
   * `persistent_wallet` — `PRIVATE_KEY` + env-prefixed partner API key (default).
   * `fresh_user` — master `PRIVATE_KEY` funds an ephemeral EOA + admin SDK key mint.
   */
  credentialGate?: IntegrationCredentialGate;
  /** Extra skip after credentials and the production spend guard. */
  additionalSkipReason?: () => string | undefined;
  timeout?: number;
};

function integrationCredentialSkipReason(
  gate: IntegrationCredentialGate,
): string | undefined {
  return gate === "fresh_user"
    ? skipFreshFundedUserReason()
    : skipIntegrationReason();
}

/**
 * Registers a Vitest suite with env/credential gates, production spend guard, and skip logging.
 * `suiteId` should match the file stem (e.g. `deposit-withdraw`).
 */
export function describeIntegrationSuite(
  suiteId: string,
  options: IntegrationSuiteOptions,
  defineTests: () => void,
): void {
  const gate = options.credentialGate ?? "persistent_wallet";
  const skipReason =
    skipIntegrationSuiteReason(
      options.spendProfile,
      integrationCredentialSkipReason(gate),
    ) ?? options.additionalSkipReason?.();
  warnIfIntegrationSkipped(skipReason, suiteId);

  const runner = describe.skipIf(skipReason !== undefined);
  if (options.timeout !== undefined) {
    runner(suiteId, { timeout: options.timeout }, defineTests);
  } else {
    runner(suiteId, defineTests);
  }
}

const BLOCK_EXPLORER_BASE: Record<SupportedChainId, string> = {
  1: "https://etherscan.io",
  8453: "https://basescan.org",
  42161: "https://arbiscan.io",
};

function isSupportedChainId(value: number): value is SupportedChainId {
  return value === 1 || value === 8453 || value === 42161;
}

function isIntegrationTxHash(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
}

function isIntegrationAddress(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
}

/** Block explorer origin for SDK execution chains. */
export function integrationBlockExplorerBaseUrl(
  chainId: SupportedChainId,
): string {
  return BLOCK_EXPLORER_BASE[chainId];
}

export function integrationExplorerTxUrl(
  chainId: SupportedChainId,
  txHash: string,
): string {
  return `${integrationBlockExplorerBaseUrl(chainId)}/tx/${txHash}`;
}

export function integrationExplorerAddressUrl(
  chainId: SupportedChainId,
  address: string,
): string {
  return `${integrationBlockExplorerBaseUrl(chainId)}/address/${address}`;
}

/**
 * End-of-test evidence log for integration suites.
 * Emits one JSON line (fields + `links`) and a short `[integration]` link block for humans.
 */
export function logIntegrationEvidence(
  suiteId: string,
  payload: Record<string, unknown>,
): void {
  const chainIdRaw = payload.chainId;
  const chainId =
    typeof chainIdRaw === "number" && isSupportedChainId(chainIdRaw)
      ? chainIdRaw
      : undefined;

  const links: Record<string, string> = {
    executionApi: integrationApiUrls().executionApiUrl,
  };

  if (chainId !== undefined) {
    const setTx = (label: string, hash: unknown) => {
      if (isIntegrationTxHash(hash)) {
        links[label] = integrationExplorerTxUrl(chainId, hash);
      }
    };
    const setAddr = (label: string, addr: unknown) => {
      if (isIntegrationAddress(addr)) {
        links[label] = integrationExplorerAddressUrl(chainId, addr);
      }
    };

    setTx("depositTx", payload.depositTxHash);
    setTx("withdrawTx", payload.withdrawTxHash);
    setTx("tx", payload.txHash);

    setAddr("user", payload.userAddress);
    setAddr("smartWallet", payload.smartWallet);

    const funding = payload.funding;
    if (funding && typeof funding === "object" && !Array.isArray(funding)) {
      const f = funding as Record<string, unknown>;
      setTx("fundingEthTx", f.ethTxHash);
      setTx("fundingUsdcTx", f.usdcTxHash);
    }
  }

  console.log(
    JSON.stringify({
      evidence: suiteId,
      environment: integrationEnvironment(),
      ...payload,
      links,
    }),
  );

  const linkLines = Object.entries(links)
    .map(([label, url]) => `${label}: ${url}`)
    .join("\n");
  console.log(`[integration] ${suiteId} links\n${linkLines}`);
}

const RELAY_NATIVE_CURRENCY = "0x0000000000000000000000000000000000000000";

export type RelayQuoteDestination = {
  destinationAsset: string;
  destinationChainId: number;
};

export type RelayFundingBalanceToken = {
  chainId: number;
  symbol: string;
  contractAddress: string | null;
  balance: { raw: string; decimals: number };
};

export type RelayQuoteSpend = {
  originChainId: number;
  originCurrency: string;
  originAmount: string;
  symbol: string;
  destinationAsset: string;
  destinationChainId: number;
};

/**
 * Session client after `connectAccount`.
 * Relay funding routes are dashboard calls, not public SDK methods.
 * This reuses the SIWE session and does not read the bearer token.
 */
export function integrationExecutionClient(sdk: object): {
  get<T>(
    url: string,
    config?: { params?: Record<string, string>; timeout?: number },
  ): Promise<T>;
  post<T>(
    url: string,
    data?: unknown,
    config?: { timeout?: number },
  ): Promise<T>;
} {
  const client = (
    sdk as {
      httpClient?: {
        hasAuthToken?: () => boolean;
        get<T>(
          url: string,
          config?: { params?: Record<string, string>; timeout?: number },
        ): Promise<T>;
        post<T>(
          url: string,
          data?: unknown,
          config?: { timeout?: number },
        ): Promise<T>;
      };
    }
  ).httpClient;
  if (!client?.hasAuthToken?.()) {
    throw new Error(
      "connectAccount() did not establish a user session for execution API calls",
    );
  }
  return client;
}

function cappedRelayOriginAmount(raw: string, decimals: number): string | null {
  let balance: bigint;
  try {
    balance = BigInt(raw);
  } catch {
    return null;
  }
  if (balance <= 0n || decimals < 0 || decimals > 36) {
    return null;
  }
  const unit = 10n ** BigInt(decimals);
  const target =
    decimals <= 6 ? unit : decimals <= 8 ? unit / 100_000n : unit / 1_000n;
  if (target <= 0n || balance < target) {
    return null;
  }
  return target.toString();
}

/**
 * Pick a Zerion position that is not already the buy asset on the deposit chain.
 * Prefers USDC. Spend is capped at 1 stable, 0.00001 of an 8-decimal asset, or 0.001 of an 18-decimal asset.
 */
export function selectRelayQuoteSpend(
  tokens: readonly RelayFundingBalanceToken[],
  destinations: readonly RelayQuoteDestination[],
): RelayQuoteSpend | null {
  const ranked = [...tokens].sort((a, b) => {
    const rank = (symbol: string) => (symbol.toUpperCase() === "USDC" ? 0 : 1);
    return rank(a.symbol) - rank(b.symbol);
  });

  for (const destination of destinations) {
    for (const token of ranked) {
      const sameAsset =
        token.symbol.toUpperCase() ===
        destination.destinationAsset.toUpperCase();
      if (sameAsset && token.chainId === destination.destinationChainId) {
        continue;
      }
      const originAmount = cappedRelayOriginAmount(
        token.balance.raw,
        token.balance.decimals,
      );
      if (!originAmount) {
        continue;
      }
      return {
        originChainId: token.chainId,
        originCurrency: token.contractAddress ?? RELAY_NATIVE_CURRENCY,
        originAmount,
        symbol: token.symbol,
        destinationAsset: destination.destinationAsset,
        destinationChainId: destination.destinationChainId,
      };
    }
  }
  return null;
}

export type CustomizationCatalogPool = {
  chainId: string;
  token: string;
  name: string;
  status?: string;
};

/**
 * Flattens `GET /customization/pools` (chain, then token, then pool rows).
 * A missing `status` means the response omitted it.
 */
export function flattenCustomizationCatalog(
  catalog: unknown,
): CustomizationCatalogPool[] {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
    return [];
  }
  const pools: CustomizationCatalogPool[] = [];
  for (const [chainId, tokens] of Object.entries(
    catalog as Record<string, unknown>,
  )) {
    if (!tokens || typeof tokens !== "object" || Array.isArray(tokens)) {
      continue;
    }
    for (const [token, entry] of Object.entries(
      tokens as Record<string, unknown>,
    )) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const rows = (entry as { pools?: unknown }).pools;
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || typeof row !== "object" || Array.isArray(row)) continue;
        const name = (row as { name?: unknown }).name;
        if (typeof name !== "string" || name.length === 0) continue;
        const status = (row as { info?: { status?: unknown } }).info?.status;
        pools.push({
          chainId,
          token,
          name,
          ...(typeof status === "string" ? { status } : {}),
        });
      }
    }
  }
  return pools;
}

export function customizationCatalogPoolKey(
  pool: CustomizationCatalogPool,
): string {
  return `${pool.chainId}:${pool.token}:${pool.name}`;
}

export function isAsyncWithdrawalHistory(row: HistoryEntry): boolean {
  return (
    row.action === "Request async withdrawal" ||
    row.action === "Claim async withdrawal"
  );
}

/** Rows `rebalanceLegs` is allowed to flip from false to true. */
export function canOptInHistoryRebalance(row: HistoryEntry): boolean {
  return isAsyncWithdrawalHistory(row) || row.action === "Deposit to protocol";
}

const NESTED_SAFE_ADDRESS_ENV = "NESTED_SAFE_ADDRESS";

/** Skip `nested-safe-deposit` when the parent Safe fixture is absent or not an address. */
export function skipNestedSafeAddressReason(): string | undefined {
  const raw = process.env[NESTED_SAFE_ADDRESS_ENV]?.trim();
  if (!raw) {
    return (
      `missing ${NESTED_SAFE_ADDRESS_ENV} — threshold-1 Base Safe that PRIVATE_KEY owns ` +
      "(omit to skip nested-safe-deposit)"
    );
  }
  if (!isAddress(raw)) {
    return `${NESTED_SAFE_ADDRESS_ENV} must be an Ethereum address`;
  }
  return undefined;
}

/**
 * Test fixture for {@link createSafeOwnerProvider}.
 * Reads `NESTED_SAFE_ADDRESS` and `PRIVATE_KEY` from `.env.test`.
 */
export async function createNestedSafeDepositProvider(chain: Chain): Promise<{
  provider: Awaited<ReturnType<typeof createSafeOwnerProvider>>;
  safeAddress: Address;
  ownerAddress: Address;
}> {
  const rawSafe = process.env[NESTED_SAFE_ADDRESS_ENV]?.trim();
  const rawKey = process.env.PRIVATE_KEY?.trim();
  if (!rawSafe || !isAddress(rawSafe)) {
    throw new Error(`${NESTED_SAFE_ADDRESS_ENV} must be set to a Safe address`);
  }
  if (!rawKey || !PRIVATE_KEY_RE.test(rawKey)) {
    throw new Error("PRIVATE_KEY must be a 32-byte hex string");
  }

  const safeAddress = getAddress(rawSafe);
  const owner = privateKeyToAccount(rawKey as Hex);
  const provider = await createSafeOwnerProvider({
    safeAddress,
    owner,
    chain,
  });
  return {
    provider,
    safeAddress,
    ownerAddress: owner.address,
  };
}

export { pollUntil };

export type IntegrationManualPoolTarget = {
  chainId: SupportedChainId;
  protocolId: string;
  pool: string;
  weightBps: 10_000;
};

type ManualPoolCatalogSdk = {
  getAvailableProtocols(
    chainId: SupportedChainId,
  ): Promise<{ protocols: { id: string; name: string }[] }>;
  getConservativeOpportunities(
    chainId?: number,
    asset?: string,
  ): Promise<{
    data: { protocolName: string; poolName: string; status?: string; tvl?: number }[];
  }>;
  getPositions(
    userAddress: string,
    chainId?: SupportedChainId,
  ): Promise<{ portfolio?: Portfolio }>;
};

/**
 * Two live conservative USDC vaults on one chain. New accounts default to the
 * safe strategy, which is the universe `setManualAllocation` accepts.
 */
export async function integrationManualUsdcTargets(
  sdk: ManualPoolCatalogSdk,
  chainId: SupportedChainId,
): Promise<[IntegrationManualPoolTarget, IntegrationManualPoolTarget]> {
  const [protocols, opportunities] = await Promise.all([
    sdk.getAvailableProtocols(chainId),
    sdk.getConservativeOpportunities(chainId, "USDC"),
  ]);
  const protocolIdByName = new Map(
    protocols.protocols.map((protocol) => [
      protocol.name.toLowerCase(),
      protocol.id,
    ]),
  );
  const ranked = [...opportunities.data].sort(
    (left, right) => (right.tvl ?? 0) - (left.tvl ?? 0),
  );
  const targets: IntegrationManualPoolTarget[] = [];
  const seen = new Set<string>();
  for (const opportunity of ranked) {
    if (!opportunity.protocolName || !opportunity.poolName) continue;
    const status = opportunity.status?.toLowerCase().replace(/[\s_]/g, "");
    if (status === "notlive") continue;
    const protocolId = protocolIdByName.get(
      opportunity.protocolName.toLowerCase(),
    );
    if (!protocolId) continue;
    const key = `${protocolId}:${opportunity.poolName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({
      chainId,
      protocolId,
      pool: opportunity.poolName,
      weightBps: 10_000,
    });
    if (targets.length === 2) {
      return [targets[0], targets[1]];
    }
  }
  throw new Error(
    `Need two live conservative USDC pools on chain ${chainId}; matched ${targets.length}`,
  );
}

function integrationSlotAmount(slot: PositionSlot): bigint {
  const raw = slot.underlyingAmount ?? slot.amount ?? "0";
  try {
    if (raw.startsWith("0x") || raw.startsWith("0X")) return BigInt(raw);
    if (raw.includes(".")) {
      const [whole, fraction = ""] = raw.split(".");
      const decimals = slot.decimals ?? 6;
      const padded = `${fraction}${"0".repeat(decimals)}`.slice(0, decimals);
      return (
        BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(padded || "0")
      );
    }
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

function integrationSlotOnChain(slot: PositionSlot, chainId: number): boolean {
  if (!slot.chain) return true;
  const value = slot.chain.toLowerCase();
  if (chainId === 8453) return value === "8453" || value === "base";
  if (chainId === 42161) return value === "42161" || value === "arbitrum";
  if (chainId === 1) return value === "1" || value === "ethereum" || value === "mainnet";
  return value === String(chainId);
}

/** True when this pool is the only positive USDC position on the chain. */
export function integrationUsdcAllocatedToPool(
  portfolio: Portfolio | undefined,
  chainId: SupportedChainId,
  pool: string,
): boolean {
  const held = (portfolio?.positions ?? []).filter((slot) => {
    if (!integrationSlotOnChain(slot, chainId)) return false;
    if (slot.token_symbol && slot.token_symbol.toUpperCase() !== "USDC") {
      return false;
    }
    if (slot.assetType && slot.assetType.toLowerCase() !== "usdc") return false;
    return integrationSlotAmount(slot) > 0n;
  });
  return held.length > 0 && held.every((slot) => slot.pool === pool);
}

export async function waitForIntegrationManualPool(
  sdk: ManualPoolCatalogSdk,
  userAddress: string,
  chainId: SupportedChainId,
  pool: string,
): Promise<{ elapsedMs: number }> {
  const result = await pollUntil(
    () => sdk.getPositions(userAddress, chainId),
    (response) =>
      integrationUsdcAllocatedToPool(response.portfolio, chainId, pool),
    {
      intervalMs: 8_000,
      timeoutMs: 300_000,
      label: `USDC allocated to ${pool}`,
    },
  );
  return { elapsedMs: result.elapsedMs };
}
