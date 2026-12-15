/**
 * Public TypeScript types for `@zyfai/sdk` request/response shapes and events.
 */

import type { SupportedChainId } from "../config/chains";

/** Checksummed Ethereum address. */
export type Address = `0x${string}`;
/** Hex-encoded byte string (e.g. signatures, calldata). */
export type Hex = `0x${string}`;

/**
 * Public strategy names.
 * `yieldmaxxing` unlocks protocols with asynchronous (delayed) withdrawals —
 * see `PortfolioDetailed.pendingAsyncWithdrawals`.
 */
export type Strategy = "conservative" | "aggressive" | "yieldmaxxing";

/** Strategy labels returned on opportunity rows (includes renamed public tiers). */
export type OpportunityStrategyType =
  | "conservative"
  | "balanced"
  | "advanced"
  | Strategy;

/** Public asset symbols supported by the SDK */
export type SupportedAsset =
  | "USDC"
  | "WETH"
  | "EURC"
  | "USDT"
  | "PYUSD"
  | "NVDAc"
  | "WBTC";

/**
 * Asset filter accepted by `getVolume`.
 *
 * The backend sums deposits in the asset's own units, so only the USD
 * stablecoins (`usdc`, `usdt`) read 1:1 as dollars. Volatile assets are
 * left out until the endpoint prices them.
 */
export type VolumeAssetType = "usdc" | "eth" | "eurc" | "usdt";

/** Asset filter accepted by `getHistory` — one per {@link SupportedAsset}. */
export type HistoryAssetType =
  | "usdc"
  | "eth"
  | "eurc"
  | "usdt"
  | "pyusd"
  | "nvdac"
  | "wbtc";

/** Optional per-chain RPC URLs for on-chain reads and writes. */
export interface RpcUrlsConfig {
  /** Ethereum mainnet */
  1?: string;
  /** Base */
  8453?: string;
  /** Arbitrum One */
  42161?: string;
}

/**
 * SDK constructor configuration.
 *
 * @remarks
 * A single partner `apiKey` authenticates both execution and data API calls.
 */
export interface SDKConfig {
  /** Partner API key from [sdk.zyf.ai](https://sdk.zyf.ai). */
  apiKey: string;
  /** Override default viem RPC endpoints per chain. */
  rpcUrls?: RpcUrlsConfig;
  /** Optional attribution string sent on SIWE login. */
  referralSource?: string;
  /** @internal Local integration tests only — not part of the public SDK contract. */
  executionApiUrl?: string;
  /** @internal Local integration tests only — not part of the public SDK contract. */
  dataApiUrl?: string;
  /** @internal Override client-side minimum portfolio checks (local integration). */
  bypassMinPortfolio?: boolean;
}

/** One-time prepare → deposit binding for MCP flows (least-unit amount). */
export interface CreateAgentDepositIntentRequest {
  chainId: number;
  amount: string;
  asset: SupportedAsset;
}

export interface AgentDepositIntent {
  actionId: string;
  expiresAt: string;
  signingTicket: string;
}

export type AgentDepositIntentStatusValue = "pending" | "completed" | "expired";

export interface AgentDepositIntentStatus {
  status: AgentDepositIntentStatusValue;
  actionId?: string;
  depositId?: string;
  txHash?: string;
  chainId?: number;
  asset?: string;
  amount?: string;
}

export interface ResolvedAgentDepositIntent {
  actionId: string;
  chainId: number;
  asset: string;
  amount: string;
  status: AgentDepositIntentStatusValue;
  ownerAddress: string;
  expiresAt: string;
}

export interface ConsumeAgentDepositIntentRequest {
  chainId: number;
  amount: string;
  asset: SupportedAsset;
  txHash: string;
  depositId: string;
}

export interface CompleteAgentDepositIntentRequest {
  txHash: string;
  depositId: string;
}

export interface UserSessionAuth {
  /** Zyfai execution API JWT from SIWE login. */
  accessToken: string;
  /** Authenticated user id when available. */
  userId?: string;
  /** User EOA address (checksum) for address binding checks. */
  eoa?: Address;
  /** Delegated MCP agent JWT (`channel=agent` on the execution API). */
  channel?: "agent";
}

// Response Types

export interface DeploySafeResponse {
  success: boolean;
  safeAddress: Address;
  txHash: string;
  status: "deployed" | "failed";
  sessionKeyCreated?: boolean;
}

// User Profile types

export interface UpdateUserProfileRequest {
  smartWallet?: Address;
  executorProxy?: boolean;
  strategy?: string;
  protocols?: string[];
  autoSelectProtocols?: boolean;
  omniAccount?: boolean;
  chains?: number[];
  autocompounding?: boolean;
  agentName?: string;
  crosschainStrategy?: boolean;
  splitting?: boolean;
  minSplits?: number;
  asset?: SupportedAsset;
}

/** @internal */
export interface UpdateUserProfileInternalRequest {
  smartWallet?: Address;
  executorProxy?: boolean;
  omniAccount?: boolean;
  chains?: number[];
  agentName?: string;
  customization?: Record<string, any>;
  assetTypeSettings?: AssetTypeSettings;
}

export interface UpdateUserProfileResponse {
  success: boolean;
  smartWallet?: Address;
  chains?: number[];
  strategy?: string;
  protocols?: string[];
  autoSelectProtocols?: boolean;
  omniAccount?: boolean;
  autocompounding?: boolean;
  agentName?: string;
  crosschainStrategy?: boolean;
  executorProxy?: boolean;
  hasActiveSessionKey?: boolean;
  splitting?: boolean;
  minSplits?: number;
  customization?: Record<string, any>;
  asset?: SupportedAsset;
}

/** @internal */
export interface InitializeUserResponse {
  success: boolean;
  userId: string;
  smartWallet?: Address;
  chainId?: number;
  message?: string;
}

/** @internal */
export interface LoginResponse {
  userId: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpires?: number;
  hasActiveSessionKey?: boolean;
  smartWallet?: string | null;
  /**
   * True when the smart wallet was provisioned by the predeployment pool
   * (backend-owned at deploy, rotated to the user on first deposit). Such
   * wallets are already deployed with the agent session enabled, so the client
   * skips deploy, never signs a session key, and never derives the address.
   */
  predeployed?: boolean;
}

/** @internal */
export interface AddSessionKeyRequest {
  signer?: Address;
  hash?: Hex;
  nonces?: number[];
  /** Intent-only registration after owner-signed Emissary enable on chain. */
  chainId?: number;
}

/** @internal */
export interface AddSessionKeyResponse {
  id: string;
  hash: string;
  signer: string;
  nonces: number[];
  expiresAt: string;
  txHash?: string;
  isActive: boolean;
  isEnabled: boolean;
  permissionId?: string;
  permissionEnableHash?: string;
  customHash?: string;
}

export interface SessionKeyResponse {
  success: boolean;
  /** Signature (not available when alreadyActive is true) */
  signature?: Hex;
  sessionNonces?: bigint[];
  userId?: string;
  sessionActivation?: AddSessionKeyResponse;
  /** Message when session key already exists */
  message?: string;
  /** True if a session key was already active for this user */
  alreadyActive?: boolean;
}

export interface SmartWalletResponse {
  address: Address;
  isDeployed: boolean;
  /**
   * True when userAddress is an OwnableValidator owner of the Safe on-chain.
   * For predeployed (pool) wallets this becomes true only after the first
   * deposit rotates ownership from the backend to the user. Always false when
   * the Safe is not deployed.
   */
  isOwner: boolean;
}

/** Next nested-parent action after wallet connect (integrator-owned). */
export type NestedSafeOnboardingStep =
  | "deploy"
  | "deposit"
  | "withdraw"
  | "ready";

export interface NestedSafeOnboardingStatus {
  isNestedOwner: boolean;
  childRegistered: boolean;
  childDeployed: boolean;
  sessionActive: boolean;
  hasPortfolioBalance: boolean;
  suggestedStep: NestedSafeOnboardingStep;
  child: SmartWalletResponse | null;
}

export interface NestedSafeOnboardingStatusResponse {
  success: boolean;
  userAddress: string;
  chainId: number;
  status: NestedSafeOnboardingStatus;
}

export interface Protocol {
  id: string;
  name: string;
  type: string;
  description?: string;
  imageUrl?: string;
  website?: string;
  strategies?: string[];
  chains: number[];
  pools?: Pool[];
}

export interface Pool {
  id: string;
  name: string;
  asset: string;
  apy?: number;
  tvl?: string;
}

export interface ProtocolsResponse {
  success: boolean;
  chainId: number;
  protocols: Protocol[];
}


export interface staleBalances {
  chainId: number;
  tokenSymbol: string;
  balance: string;
  isPending: boolean;
  updatedAt?: string;
}

export interface Portfolio {
  user?: string;
  eoa?: Address;
  chains?: number[];
  strategy?: string;
  smartWallet?: Address;
  hasBalance?: boolean;
  predeployed?: boolean;
  ownershipTransferred?: boolean;
  positions?: PositionSlot[];
  hasActiveSessionKey?: boolean;
  newSessionKeyAvailable?: boolean;
  contracts?: Address[];
  omniAccount?: boolean;
  crosschainStrategy?: boolean;
  staleBalances?: staleBalances[];
  splitting?: boolean;
  minSplits?: number;
  executorProxy?: boolean;
  assetTypeSettings?: AssetTypeSettings;
}

export interface PortfolioAssetBalance {
  balance: Hex;
  /** Net balance after pending Zyfi fee (live − current × feeRate). */
  balanceWithFee?: Hex;
  decimals: number;
}

export type PortfolioByAssetType = Record<string, PortfolioAssetBalance>;

export type PortfolioByChain = Record<string, PortfolioByAssetType>;

/**
 * Lifecycle of an asynchronous (delayed) withdrawal.
 * - `REQUESTED`: redemption asked, protocol has not released the funds yet
 * - `CLAIMABLE`: protocol released the funds, claim transaction is queued
 * - `CLAIMED`: funds are back in the Safe (or forwarded to the EOA)
 * - `FAILED`: not claimable past `estimatedClaimAt`; the position is restored
 *   and the request is retried on the next cycle
 */
export type AsyncWithdrawalStatus =
  | "REQUESTED"
  | "CLAIMABLE"
  | "CLAIMED"
  | "FAILED";

/**
 * A redemption in flight on a protocol with a delayed withdrawal
 * (Ipor, Superform). Funds are neither in `positions` nor in the Safe
 * balance while the request is `REQUESTED` or `CLAIMABLE`.
 */
export interface AsyncWithdrawal {
  id: string;
  status: AsyncWithdrawalStatus;
  chainId: number;
  /** Pool / vault identifier, e.g. "NVDAC". */
  pool: string;
  /**
   * Redeemed amount in the token's least units, hex-encoded like every other
   * balance in the payload (e.g. `"0x98967f"`). Read it with `BigInt`, then
   * apply `token.decimals`.
   */
  amount: string;
  token?: {
    id?: string;
    name?: string;
    symbol?: string;
    decimals?: number;
    address?: string;
    chainId?: number;
    icon?: string;
  };
  protocol?: {
    id?: string;
    name?: string;
    imageUrl?: string;
    icon?: string;
    metadata?: {
      /** Nominal redemption delay advertised by the protocol, in days. */
      asyncWithdrawalDays?: number;
    };
  };
  /**
   * `"user_eoa"` when the user initiated the withdrawal (claimed funds go to
   * the EOA); absent when the rebalancer did (funds get redeployed).
   */
  withdrawalTarget?: string | null;
  /** ISO timestamp when the protocol is expected to allow claiming. */
  estimatedClaimAt?: string | null;
  /** ISO timestamp of the successful claim (`CLAIMED` only). */
  claimedAt?: string | null;
  requestTxHash?: string | null;
  claimTxHash?: string | null;
  /** Failed claim attempts so far — the cron retries until `estimatedClaimAt`. */
  retryCount?: number;
  /** User-facing copy when the protocol temporarily refuses claims. */
  statusMessage?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortfolioDetailed {
  hasBalance?: boolean;
  /** Idle Safe balances above the rebalance threshold, across all chains. */
  staleBalances?: staleBalances[];
  hasActiveSessionKey?: boolean;
  positions?: PositionSlot[];
  /**
   * Redemptions in flight: `REQUESTED` and `CLAIMABLE`, plus `CLAIMED` from
   * the last 24 hours. Only the first two hold funds that are missing from
   * `portfolioByAssetType` — see the total-balance note on `getPortfolio`.
   */
  pendingAsyncWithdrawals?: AsyncWithdrawal[];
  /**
   * Per-token copy explaining a temporary protocol pause (e.g. tokenized
   * stocks over the weekend), keyed by token symbol.
   */
  pauseMessageByToken?: Record<string, string>;
  /** Positions + idle Safe balances, summed per asset type. */
  portfolioByAssetType?: PortfolioByAssetType;
  portfolioByChain?: PortfolioByChain;
}

export interface AssetTypeSettings {
  [assetType: string]: {
    rebalanceStrategy?: string;
    autocompounding?: boolean;
    crosschainStrategy?: boolean;
    splitting?: boolean;
    minSplits?: number;
    chains?: number[];
    autoSelectProtocols?: boolean;
    futureVaultChainIds?: number[] | null;
    futureVaultsCrosschain?: boolean | null;
    protocols?: string[];
  };
}

export type ManualAllocationSuspendedReason = "depeg" | "not_live";

export interface ManualAllocationTarget {
  chainId: number;
  protocolId: string;
  pool: string;
  weightBps: number;
}

export interface ManualAllocationTargetView extends ManualAllocationTarget {
  protocol: string;
  suspendedReason?: ManualAllocationSuspendedReason | null;
}

/** One row from `GET /users/asset-type-settings`. */
export interface AssetTypeSettingsRow {
  id?: string;
  assetType: string;
  rebalanceStrategy?: string | null;
  autocompounding?: boolean | null;
  crosschainStrategy?: boolean | null;
  splitting?: boolean | null;
  minSplits?: number | null;
  chains?: number[] | null;
  autoSelectProtocols?: boolean | null;
  futureVaultChainIds?: number[] | null;
  futureVaultsCrosschain?: boolean | null;
  opportunityRebalanceEnabled?: boolean;
  targets?: ManualAllocationTargetView[];
  unconfiguredChains?: number[];
  protocols?: unknown[];
}

export interface SetManualAllocationRequest {
  assetType: string;
  targets: ManualAllocationTarget[];
}

export interface ResumeOpportunityRebalanceRequest {
  assetType: string;
}

export interface PositionSlot {
  chain?: string;
  protocol_id?: string;
  protocol_name?: string;
  protocol_icon?: string;
  pool?: string;
  token_id?: string;
  token_symbol?: string;
  token_icon?: string;
  assetType?: string;
  decimals?: number;
  amount?: string;
  underlyingAmount?: string;
  /** Net underlying amount after this position's share of pending Zyfi fee. */
  underlyingAmountWithFee?: string;
  pool_apy?: number;
  /** Net pool APY after Zyfi performance fee (gross × 0.9). */
  pool_apy_withFee?: number;
  pool_tvl?: number;
  liquidity?: number;
}

export interface PortfolioResponse {
  success: boolean;
  userAddress: string;
  portfolio: Portfolio;
}

export interface PortfolioDetailedResponse {
  success: boolean;
  userAddress: string;
  portfolio: PortfolioDetailed;
}

// ============================================================================
// User Types
// ============================================================================


// ============================================================================
// TVL & Volume Types
// ============================================================================

export interface TVLResponse {
  success: boolean;
  totalTvl: number;
}

// ============================================================================
// APY Per Strategy Types
// ============================================================================

export interface APYPerStrategy {
  id: string;
  timestamp: string;
  amount: number;
  fee_threshold: number;
  days: number;
  chain_id: number;
  is_cross_chain: boolean;
  average_apy: number;
  average_apy_with_rzfi: number;
  total_rebalances: number;
  created_at: string;
  strategy: string;
  token_symbol?: string;
  average_apy_withFee: number;
  average_apy_with_rzfi_withFee: number;
  events_average_apy?: Record<string, number>;
  events_average_apy_withFee?: Record<string, number>;
  events_average_apy_with_rzfi_withFee?: Record<string, number>;
}

export interface APYPerStrategyResponse {
  success: boolean;
  count: number;
  data: APYPerStrategy[];
}

export interface VolumeResponse {
  success: boolean;
  volumeInUSD: string;
}

// ============================================================================
// Active Wallets Types
// ============================================================================

export interface ActiveWallet {
  smartWallet: string;
  chains: number[];
  hasBalance: boolean;
}

export interface ActiveWalletsResponse {
  success: boolean;
  chainId: number;
  wallets: ActiveWallet[];
  count: number;
}

// ============================================================================
// Smart Wallets by EOA Types
// ============================================================================

export interface SmartWalletByEOAResponse {
  success: boolean;
  eoa: string;
  smartWallet: Address | null;
  chains: number[];
}

// ============================================================================
// First Topup Types
// ============================================================================

export interface FirstTopupResponse {
  success: boolean;
  walletAddress: string;
  date: string;
  amount?: string;
  chainId?: number;
}

// ============================================================================
// History Types
// ============================================================================

export interface HistoryPosition {
  pool?: string;
  amount?: string;
  token_id?: string;
  token_icon?: string;
  amountInUSD?: string;
  protocol_id?: string;
  token_symbol?: string;
  protocol_icon?: string;
  protocol_name?: string;
  /**
   * The amount actually moved by this action (deposit/withdraw/rebalance delta),
   * as opposed to `amount`, which is the resulting position balance after the action.
   * Optional: not present on older history entries or actions that predate this field.
   */
  deltaAmount?: string;
}

export interface HistoryFeeData {
  gasCostInToken?: string;
  gasDeducted?: boolean;
  actualGasCost?: string;
}

export interface HistoryRebalanceLog {
  oldApy?: string;
  newApy?: string;
  oldApy_withFee?: string;
  newApy_withFee?: string;
  oldOpportunity?: string;
  newOpportunity?: string;
}

export interface HistoryEntry {
  id?: string;
  action?: string;
  date?: string;
  strategy?: string;
  positions?: HistoryPosition[];
  chainId?: number;
  tokenId?: string;
  transactionHash?: string;
  destinationChainId?: number;
  sourceChains?: number[];
  crosschain?: boolean;
  rebalance?: boolean;
  feeData?: HistoryFeeData;
  rebalanceLog?: HistoryRebalanceLog;
  zkProofIpfsHash?: string;
  validationRegistryTxHash?: string;
  validationRegistryChainId?: number;
  validationRegistryAddress?: string;
}

export interface HistoryResponse {
  success: boolean;
  walletAddress: string;
  data: HistoryEntry[];
  total: number;
}

// ============================================================================
// Onchain Earnings Types
// ============================================================================

// Token-keyed earnings: { "USDC": "0.020667", "WETH": "0.000009..." }
export type TokenEarnings = Record<string, string>;

// Chain + token-keyed earnings: { "8453": { "USDC": "0.01", "WETH": "0.0001" }, "42161": {...} }
export type ChainTokenEarnings = Record<string, TokenEarnings>;

export interface OnchainEarnings {
  walletAddress: string;
  totalEarningsByToken: TokenEarnings;
  totalEarningsByChain?: ChainTokenEarnings;
  /**
   * Net totals: (lifetime + unrealized + current) × (1 - feeRate).
   * Ledger buckets are gross. Crystallized yield is fee × 10.
   */
  totalEarningsByTokenWithFee: TokenEarnings;
  totalEarningsByChainWithFee?: ChainTokenEarnings;
  lastCheckTimestamp?: string;
  lastLogDate?: Record<string, string | null>;
}

export interface OnchainEarningsResponse {
  success: boolean;
  data: OnchainEarnings;
}

// V2 endpoint returns per-chain per-token nested maps under the `*_by_token`
// keys, e.g. `{ "8453": { "USDC": "143.10" } }`. The key name is preserved
// from the backend; the shape is `ChainTokenEarnings`.
export interface DailyEarning {
  snapshot_date: string;
  current_earnings_by_token: ChainTokenEarnings;
  lifetime_earnings_by_token: ChainTokenEarnings;
  unrealized_earnings_by_token: ChainTokenEarnings;
  total_earnings_by_token: ChainTokenEarnings;
  daily_total_delta_by_token: ChainTokenEarnings;
  /** Fee-exclusive: daily_total_delta_by_token × (1 - feeRate). */
  daily_total_delta_by_token_withoutFee: ChainTokenEarnings;
  created_at?: string;
}

export interface DailyEarningsResponse {
  success: boolean;
  walletAddress: string;
  data: DailyEarning[];
  count: number;
  filters: {
    startDate: string | null;
    endDate: string | null;
  };
}

// ============================================================================
// Portfolio Types (Debank)
// ============================================================================

export interface PortfolioToken {
  symbol: string;
  amount: number;
  valueUsd: number;
  price?: number;
}

export interface ChainPortfolio {
  chainId: number;
  chainName: string;
  totalValueUsd: number;
  tokens: PortfolioToken[];
}

export interface DebankPortfolioResponse {
  success: boolean;
  walletAddress: string;
  totalValueUsd: number;
  chains: Record<string, ChainPortfolio>;
}

// ============================================================================
// Opportunities Types
// ============================================================================

/** Yield opportunity row from the data API opportunities endpoints. */
export interface Opportunity {
  /** Opportunity identifier. */
  id: string;
  protocolId: string;
  protocolName: string;
  poolName: string;
  chainId: number;
  /** Gross APY percentage. */
  apy: number;
  tvl?: number;
  asset?: string;
  risk?: string;
  /** Strategy tier for this pool (see {@link OpportunityStrategyType}). */
  strategyType: OpportunityStrategyType;
  status?: string;
}

export interface OpportunitiesResponse {
  success: boolean;
  chainId?: number;
  strategyType: OpportunityStrategyType;
  data: Opportunity[];
}

// ============================================================================
// Daily APY History Types
// ============================================================================

export interface ApyPosition {
  apy: number;
  /** Net APY after Zyfi performance fee (gross × 0.9). */
  apy_withFee?: number;
  balance: number;
  chainId: number;
  protocol: string;
  pool: string;
  strategy: string;
  tokenSymbol?: string;
}

// Per-token APY values: { "USDC": 5.05, "WETH": 1.58 }
export type TokenApy = Record<string, number>;

// Chain + token-keyed APY values: { "8453": { "USDC": 4.59 }, "42161": { "WETH": 1.82 } }
export type ChainTokenApy = Record<string, TokenApy>;

export interface DailyApyEntry {
  positions: ApyPosition[];
  weighted_apy: TokenApy;
  fee: TokenApy;
  weighted_apy_after_fee: TokenApy;
  rzfi_merkl_apr: TokenApy;
  final_weighted_apy: TokenApy;
}

export interface DailyApyHistoryResponse {
  success: boolean;
  walletAddress: string;
  history: Record<string, DailyApyEntry>;
  totalDays: number;
  requestedDays?: number;
  weightedApyWithRzfiAfterFee?: TokenApy;
  weightedApyAfterFee?: TokenApy;
  averageRzfiMerklApr?: TokenApy;
  weightedApyAfterFeeByChain?: ChainTokenApy;
  weightedApyWithRzfiAfterFeeByChain?: ChainTokenApy;
}

// ============================================================================
// Rebalance Types
// ============================================================================

export interface RebalanceFrequencyResponse {
  success: boolean;
  walletAddress: string;
  tier: string;
  frequency: number;
  description?: string;
}

/** Result of {@link ZyfaiSDK.sendDeposit} and {@link ZyfaiSDK.depositFunds}. */
export interface DepositResponse {
  success: boolean;
  /** On-chain ERC-20 transfer transaction hash. */
  txHash: string;
  /** Safe address that received the transfer. */
  smartWallet: string;
  /** Deposited amount in least units (decimal string). */
  amount: string;
  /**
   * How the collateral reached the Safe.
   * `direct` sends the collateral by permit or wallet transfer. `swap` converts another token
   * through Relay. `wrap` turns same-chain native ETH into WETH, then transfers it.
   */
  route?: "direct" | "swap" | "wrap";
  /** Relay funding order id when `route` is `swap`. */
  orderId?: string;
  /**
   * Deposit lifecycle record. After `sendDeposit`, status is usually
   * `handover_pending` until {@link ZyfaiSDK.waitForDepositCredit} completes.
   */
  registration: DepositLifecycleResponse;
}

/** Current sponsored first-deposit intent for the authenticated EOA. */
export interface FirstPermitDepositStatus {
  id: string;
  status: "prepared" | "queued" | "submitted" | "registered" | "failed";
  chainId: SupportedChainId;
  token: Address;
  /** Exact collateral amount in least units. */
  amount: string;
  /** Available after the backend registers the confirmed pull. */
  depositId: string | null;
  txHash: Hex | null;
}

/**
 * Spend a token that is not already the destination collateral.
 * The execution API quotes Relay; the connected wallet signs the steps.
 */
export interface SwapDepositParams {
  /** Funding wallet EOA. */
  userAddress: string;
  /** Chain the spent token is on. May differ from the deposit chain. */
  originChainId: number;
  /** Spent token contract. The zero address is native ETH. */
  originCurrency: string;
  /** Spend amount in the origin token's least units. */
  originAmount: string;
  /** Chain the collateral should arrive on. */
  destinationChainId: SupportedChainId;
  /**
   * Collateral Relay should deliver (`USDC`, `WETH`, `EURC`, `cbBTC`, …).
   * The server resolves the contract.
   */
  destinationAsset: string;
  /** Optional first-deposit {@link Strategy}. */
  strategy?: Strategy;
  /**
   * Max slippage tolerance in basis points (default 200; max 500).
   * Stored on the funding order at quote time. Ignored when `orderId` is set;
   * the stored order's value is used on sign.
   */
  slippageBps?: number;
  /**
   * Existing review quote to sign. Origin chain, origin token, destination
   * chain, and destination asset must match that order. Omit to create a new
   * funding order.
   */
  orderId?: string;
}

/** Review quote for a Relay swap deposit. The wallet has not signed yet. */
export interface SwapDepositQuote {
  orderId: string;
  status: string;
  spend: string;
  expectedOutput: string;
  minimumOutput: string;
  destinationChainId: number;
  destinationCurrency: string;
  destinationAsset: string;
  fees: { name?: string; amount?: string; amountUsd?: string }[];
  investEligible: boolean;
  expiresAt: string | null;
  timeEstimate?: number | null;
}

/** Stored Relay funding order, including any linked deposit lifecycle. */
export interface SwapDepositOrder {
  id: string;
  status: string;
  depositId: string | null;
  sourceTxHashes: string[];
  destinationTxHashes: string[];
  /** Chain the spent token is on. */
  originChainId: number;
  /** Spent token contract stored with the order. */
  originCurrency: string;
  destinationChainId: number;
  destinationCurrency: string;
  destinationAsset: string;
  minimumOutput: string | null;
  providerStatus?: string | null;
  lastError?: string | null;
}

/**
 * `sendDeposit` input. Omit `spendToken` to deposit `asset` directly on `chainId`.
 * Set `spendToken` when the wallet holds a different token or chain.
 */
/** Serializable identity of a submitted nested Safe deposit. Persist before waiting. */
export interface NestedSafeDepositReference {
  userAddress: Address;
  chainId: SupportedChainId;
  childSafe: Address;
  asset: string;
  amount: string;
  /** Safe proposal hash or actual transaction hash returned by the connector. */
  proposalHash: Hex;
}

export interface SendDepositParams {
  /** Called after a direct Safe proposal is submitted, before polling its execution. */
  onSafeProposal?: (reference: NestedSafeDepositReference) => void | Promise<void>;
  userAddress: string;
  /** Chain the collateral should arrive on. */
  chainId: SupportedChainId;
  /** Collateral that should land in the Safe. */
  asset: string;
  /**
   * Least units of the token being spent.
   * For a direct deposit this is the collateral amount.
   */
  amount: string;
  strategy?: Strategy;
  /**
   * Token the wallet spends. A collateral symbol or its contract on `chainId`
   * stays a direct deposit. Anything else is swapped into `asset`.
   */
  spendToken?: string;
  /** Chain the spend token is on. Defaults to `chainId`. */
  spendChainId?: number;
  /**
   * Max slippage tolerance in basis points when this call swaps (default 200;
   * max 500). Ignored for a direct transfer or a same-chain ETH wrap.
   * Fixed when the funding order is created.
   */
  slippageBps?: number;
}

/**
 * Custody handover and balance-credit states for a registered deposit.
 *
 * @remarks
 * `credited` with `balanceCredited: true` means funds are investable.
 */
/** waiting_for_gas is queued for automatic execution at lower fees, not a failure. */
export type DepositLifecycleStatus =
  | "waiting_for_gas"
  | "handover_pending"
  | "credited"
  | "recovered_to_eoa"
  | "position_pending"
  | "positioned";

export type DepositPositionOutcome =
  | "pending"
  | "positioned"
  | "skipped"
  | "failed";

/** Deposit registration and credit lifecycle (execution API). */
export interface DepositLifecycleResponse {
  /** Lifecycle id — pass to {@link ZyfaiSDK.getDepositStatus} / {@link ZyfaiSDK.waitForDepositCredit}. */
  id: string;
  status: DepositLifecycleStatus;
  /** True when the Safe balance reflects the deposit. */
  balanceCredited: boolean;
  /** Backend URL for status polling (informational). */
  statusUrl: string;
  positionOutcome?: DepositPositionOutcome | null;
  crosschain?: boolean;
  executionTxHash?: string | null;
}

/** waiting_for_gas remains open; keep polling the same lifecycle id. */
export type WithdrawLifecycleStatus =
  | "waiting_for_gas"
  | "accepted"
  | "redeeming"
  | "transferring"
  | "async_requesting"
  | "async_cooldown"
  | "async_claiming"
  | "completed"
  | "failed";

export interface WithdrawAsyncLeg {
  id: string;
  protocol: string;
  pool: string;
  status: string;
  estimatedClaimAt?: string | null;
  requestTxHash?: string | null;
  claimTxHash?: string | null;
}

export interface WithdrawLifecycleResponse {
  id: string;
  status: WithdrawLifecycleStatus;
  chainId: number;
  tokenSymbol?: string | null;
  syncSettled: boolean;
  syncTxHash?: string | null;
  asyncLegs: WithdrawAsyncLeg[];
  failedAsyncIds: string[];
  lastError?: string | null;
  statusUrl: string;
  estimatedClaimAt?: string | null;
}

/** Base Merkl campaign slots served by the data API. */
export type BaseMerklCampaignId = "base" | "base-new-tvl" | "base/rzfi";

/** A Zyfai Merkl incentive campaign on Base, from {@link ZyfaiSDK.getBaseMerklCampaigns}. */
export interface MerklCampaign {
  id: BaseMerklCampaignId;
  name: string;
  /** Current campaign APR as a decimal (0.011 = 1.1%), on top of strategy yield. */
  apr: number;
  tvlUsd: number;
  activeWallets: number;
  rewardToken: Address;
  totalRewards: number;
  dailyRewardAmount: number;
  startDate: string;
  endDate: string;
  /** True while now is between startDate and endDate. */
  isActive: boolean;
}

/** Unsigned rZFI claim from {@link ZyfaiSDK.buildRzfiClaimTransaction}. */
export interface RzfiClaimTransaction {
  /** Safe that receives the rZFI. */
  safeAddress: Address;
  chainId: 8453;
  /** rZFI being claimed, in wei (18 decimals). */
  claimableAmount: string;
  to: Address;
  data: Hex;
  value: "0";
}

/**
 * Two-step rZFI claim state from {@link ZyfaiSDK.prepareRzfiClaim} and
 * {@link ZyfaiSDK.submitRzfiClaim}.
 */
export interface RzfiClaimResponse {
  success: boolean;
  status: "pending" | "claimed";
  /** Safe that receives the rZFI (Base). */
  safeAddress: Address;
  /** rZFI being claimed, in wei (18 decimals). */
  claimableAmount: string;
  /** Present when pending: sign with the owner EOA (personal_sign of the raw hash). */
  userOpHashToSign?: Hex;
  /** Present when pending: the userOperation behind the hash, for verification. */
  userOperation?: Record<string, unknown>;
  /** Present when claimed. */
  txHash?: Hex;
}

export interface LogDepositResponse {
  success: boolean;
  message: string;
  deposit: DepositLifecycleResponse;
}

/** Polling overrides for {@link ZyfaiSDK.waitForDepositCredit}. */
export interface WaitForDepositCreditOptions {
  /** Milliseconds between {@link ZyfaiSDK.getDepositStatus} calls. */
  intervalMs?: number;
  /** Maximum wait before throwing `DepositCreditTimeoutError`. */
  timeoutMs?: number;
}

/** Polling overrides for {@link ZyfaiSDK.waitForDepositPosition}. */
export interface WaitForDepositPositionOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

/** Polling overrides for {@link ZyfaiSDK.waitForWithdrawSettlement}. */
export interface WaitForWithdrawSettlementOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

/** Polling overrides for {@link ZyfaiSDK.waitForWithdrawComplete}. */
export interface WaitForWithdrawCompleteOptions {
  intervalMs?: number;
  timeoutMs?: number;
  cooldownIntervalMs?: number;
}

/** Polling overrides for {@link ZyfaiSDK.waitForAgentDepositIntent}. */
export interface WaitForAgentDepositIntentOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

/** Options for {@link ZyfaiSDK.waitForAgentDepositHandover}. */
export interface WaitForAgentDepositHandoverOptions
  extends WaitForAgentDepositIntentOptions {
  /** When true (default), poll through custody credit after intent completes. */
  waitForCredit?: boolean;
  credit?: WaitForDepositCreditOptions;
}

/** Result of {@link ZyfaiSDK.withdrawFunds}. */
export interface WithdrawResponse {
  success: boolean;
  message: string;
  /** Present once the withdrawal transaction is submitted on-chain. */
  txHash?: string;
  type: "full" | "partial";
  /** Withdrawn amount in least units (decimal string). */
  amount: string;
  /** Lifecycle id for {@link ZyfaiSDK.getWithdrawStatus} / withdraw poll helpers. */
  lifecycle?: WithdrawLifecycleResponse;
}

export interface AddWalletToSdkResponse {
  success: boolean;
  message: string;
}

// ============================================================================
// SDK Key & TVL Types
// ============================================================================

export interface WalletTVL {
  walletAddress: Address;
  tvl: number;
  positions?: {
    chainId: number;
    protocol: string;
    amount: number;
  }[];
}

export interface SdkKeyTVLResponse {
  success: boolean;
  allowedWallets: Address[];
  totalTvl: number;
  totalVolume: number;
  tvlByWallet: WalletTVL[];
  metadata: {
    sdkKeyId: string;
    clientName: string;
    walletsCount: number;
  };
}

// ============================================================================
// Simulate Best Positions Types
// ============================================================================

export interface UserPosition {
  protocol: string;
  pool: string;
  tvl: number;
}

/** Input for {@link ZyfaiSDK.simulateBestPositions}. */
export interface SimulateBestPositionsParams {
  /** Human-readable amount (not least units). */
  amount: number;
  token: string;
  networks: number | number[];
  strategy: Strategy;
  minSplit?: number;
  protocols?: string[];
  pools?: string[];
  userPositions?: UserPosition[];
  partOfZyfiTvl?: boolean;
}

export interface SimulateCalldataItem {
  contract_address: Address;
  function_name: string;
  parameters: string[];
  value: string;
  description: string;
}

export interface AllocationDetail {
  pool_capacity_usd: number;
  zyfi_position_usd: number;
  available_capacity_usd: number;
  fair_share_usd: number;
  overflow_usd: number;
}

export interface SimulatedPosition {
  protocol: string;
  pool: string;
  rank: number;
  simulated_apy: number;
  combined_apy: number;
  amount: number;
  amount_raw: string;
  url: string;
  tvl: number;
  liquidity: number;
  averageCombinedApy30Days: number;
  allocation_detail: AllocationDetail;
  calldata: SimulateCalldataItem[];
}

export interface ExcludedPool {
  protocol: string;
  pool: string;
  reason: string;
  detail: string;
  failed_checks?: string[];
}

/** Simulation result keyed by chain id string. */
export interface SimulateBestPositionsResponse {
  success: boolean;
  data: Record<string, SimulatedPosition[]>;
  excluded: Record<string, ExcludedPool[]>;
  messages: Record<string, string>;
}

// ============================================================================
// Best Opportunity Types
// ============================================================================

export interface OpportunityPosition {
  protocol: string;
  pool: string;
  apy: number;
  tvl?: number;
}

export interface BestOpportunityDetails {
  protocol: string;
  pool: string;
  apy: number;
  tvl: number;
  zyfiTvl?: number;
  poolApy?: number;
  rewardsApy?: number;
  protocolApy?: number;
}

export interface BestOpportunityResponse {
  success: boolean;
  error?: string;
  wallet?: Address;
  chainId?: number;
  strategy?: string;
  token?: {
    symbol: string;
    address: string;
    decimals: number;
  };
  currentPosition?: OpportunityPosition | null;
  bestOpportunity?: BestOpportunityDetails | null;
  shouldRebalance?: boolean;
  apyImprovement?: number | null;
  allOpportunities?: Array<{
    protocol: string;
    pool: string;
    apy: number;
    tvl: number;
    zyfiTvl?: number;
  }>;
  userConfig?: {
    autoSelectProtocols: boolean;
    enabledProtocols: string[];
  };
  enabledChains?: number[];
}

// ============================================================================
// Agent Identity Registry Types
// ============================================================================

export interface AgentTokenUriResponse {
  tokenUri: string;
}

export interface RegisterAgentResponse {
  success: boolean;
  txHash: string;
  chainId: number;
  smartWallet: string;
}

// ============================================================================
// Customization Types
// ============================================================================

/** One protocol/pool customization row for {@link ZyfaiSDK.customizeBatch}. */
export interface CustomizationConfig {
  protocolId: string;
  /** Pool display names; empty when `autoselect` is true. */
  pools: string[];
  chainId: number;
  /** When true, the engine picks pools automatically. */
  autoselect: boolean;
  /** Pool names excluded while enable-future-vaults is on. */
  omittedPools?: string[];
}

export interface CustomizeBatchRequest {
  customizations: CustomizationConfig[];
}

export interface CustomizeBatchResponse {
  success: boolean;
}

export interface GetAvailablePoolsOptions {
  /** Omit pools whose status is not live. Default false. */
  liveOnly?: boolean;
  /** Include each pool's status. Default false. */
  includeStatus?: boolean;
}

export interface GetPoolsResponse {
  success: boolean;
  pools: string[];
}

export interface GetSelectedPoolsResponse {
  success: boolean;
  pools: string[];
  autoselect: boolean;
}

// Session Types

export interface PolicyData {
  policy: Address;
  initData: Hex;
}

export interface ERC7739Context {
  appDomainSeparator: Hex;
  contentName: string[];
}

export interface ERC7739Data {
  allowedERC7739Content: ERC7739Context[];
  erc1271Policies: PolicyData[];
}

export interface ActionData {
  actionTargetSelector: Hex;
  actionTarget: Address;
  actionPolicies: PolicyData[];
}

export interface Session {
  sessionValidator: Address;
  sessionValidatorInitData: Hex;
  salt: Hex;
  userOpPolicies: PolicyData[];
  erc7739Policies: ERC7739Data;
  actions: ActionData[];
  permitERC4337Paymaster: boolean;
  chainId: bigint;
}

// Vault Types

export type VaultAsset = "USDC";

export interface VaultDepositRequest {
  amount: string;
  asset?: VaultAsset;
}

export interface VaultDepositResponse {
  success: boolean;
  txHash: string;
  amount: string;
  asset: VaultAsset;
  vaultAddress: Address;
}

export interface VaultWithdrawRequest {
  shares?: string;
  all?: boolean;
}

export interface VaultWithdrawResponse {
  success: boolean;
  txHash: string;
  withdrawKey: Hex;
  status: "pending" | "claimable";
}

export interface VaultClaimRequest {
  withdrawKey: Hex;
}

export interface VaultClaimResponse {
  success: boolean;
  txHash: string;
  claimed: boolean;
}

export interface VaultWithdrawStatusResponse {
  success: boolean;
  withdrawKey: Hex | null;
  isClaimable: boolean;
  isPending: boolean;
  nonce: bigint;
}

export interface VaultSharesResponse {
  success: boolean;
  shares: bigint;
  symbol: string;
}

// ============================================================================
// WebSocket Event Types
// ============================================================================

export interface DepegEvent {
  token: string;
  price: number;
  deviation: number;
  severity: "warning" | "critical";
  previousSeverity?: string;
  affectedPools: { protocol: string; pool: string; chain: string }[];
  timestamp: string;
}



export interface NewCollateralDetectedEvent {
  protocol: string;
  pool: string;
  chain: string;
  asset: string;
  exposureUsd: number;
  percentOfTvl: number;
  timestamp: string;
}

export interface LiquidityDropEvent {
  protocol: string;
  pool: string;
  chain: string;
  asset: string;
  previousLiquidityUsd: number;
  currentLiquidityUsd: number;
  dropPercent: number;
  windowMinutes: number;
  timestamp: string;
}

/** Optional subscribe filters for {@link ZyfaiSDK.subscribeToEvents}. */
export interface ZyfaiEventFilters {
  chains?: string[];
  protocols?: string[];
  pools?: string[];
}

/** WebSocket event callbacks for {@link ZyfaiSDK.subscribeToEvents}. */
export interface ZyfaiEventHandlers {
  onDepeg?: (data: DepegEvent) => void;
  onNewCollateralDetected?: (data: NewCollateralDetectedEvent) => void;
  onLiquidityDrop?: (data: LiquidityDropEvent) => void;
  onError?: (error: unknown) => void;
}
