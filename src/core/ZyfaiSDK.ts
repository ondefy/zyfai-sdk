import type { BipCapabilities, BipChatResult, BipSpecialist, BipThesisReview } from "../types/bip";
/**
 * Zyfai SDK Main Class
 */

import { HttpClient } from "../utils/http-client";
import {
  assessPool,
  stripRiskMetricSeries,
  type CollateralTier,
} from "./pool-assessment";
import { assertCarryAmount, assertCarryLtv, assertCarryReference, carryOptionsPath, CARRY_CHAIN_ID, CARRY_TOKEN_ADDRESS } from "../deposits/carry";
import type { CarryOption, CarrySettings, CarryStrategy, CarryDepositReference, PreparedCarryDeposit, CarryPosition, CarryDepositRegistration } from "../types/carry";
import { pollUntil, sleep } from "../utils/poll";
import { isWithdrawSettlementTerminal } from "../utils/withdraw-lifecycle-polling";
import {
  parseTokenUsdPrice,
  usdToTokenUnits,
  type TokenPriceResponse,
} from "../utils/token-price";
import {
  ENDPOINTS,
  DATA_ENDPOINTS,
  API_ENDPOINT,
  WS_ENDPOINT,
} from "../config/endpoints";
import {
  ERC20_ABI,
  WETH_DEPOSIT_ABI,
  erc20TransferWriteAbi,
  IDENTITY_REGISTRY_ABI,
  IDENTITY_REGISTRY_ADDRESS,
  VAULT_ABI,
  VAULT_ADDRESS,
  MERKL_DISTRIBUTOR_ABI,
  MERKL_DISTRIBUTOR_ADDRESS,
  RZFI_TOKEN_ADDRESS,
  SAFE_ABI,
} from "../config/abis";
import {
  encodeRzfiClaimExecTransaction,
  fetchMerklRzfiReward,
} from "../utils/rzfi-claim";
import {
  MIN_PORTFOLIO_BALANCE,
  MIN_PORTFOLIO_USD,
  formatMinPortfolioLabel,
  getDepositCreditIntervalMs,
  getDepositCreditTimeoutMs,
  getUserOpLifecycleIntervalMs,
  getUserOpLifecycleTimeoutMs,
  ASYNC_WITHDRAW_COOLDOWN_POLL_INTERVAL_MS,
  ASYNC_WITHDRAW_CLAIM_GRACE_MS,
  nextWithdrawCompleteDeadline,
  AGENT_DEPOSIT_INTENT_INTERVAL_MS,
  AGENT_DEPOSIT_INTENT_TIMEOUT_MS,
  type DailyApyHistoryPeriod,
} from "../config/constants";
import { shouldBypassMinPortfolioCheck } from "../config/local-dev";
import { isMainnetMinPortfolioExempt } from "../config/min-portfolio-exempt";

import type {
  SDKConfig,
  UserSessionAuth,
  DeploySafeResponse,
  Address,
  SmartWalletResponse,
  Hex,
  Session,
  SessionKeyResponse,
  DepositResponse,
  FirstPermitDepositStatus,
  LogDepositResponse,
  RzfiClaimResponse,
  RzfiClaimTransaction,
  BaseMerklCampaignId,
  MerklCampaign,
  DepositLifecycleResponse,
  WaitForDepositCreditOptions,
  WaitForDepositPositionOptions,
  WaitForWithdrawSettlementOptions,
  WaitForWithdrawCompleteOptions,
  WithdrawLifecycleResponse,
  WaitForAgentDepositIntentOptions,
  WaitForAgentDepositHandoverOptions,
  WithdrawResponse,
  ProtocolsResponse,
  PortfolioResponse,
  UpdateUserProfileRequest,
  UpdateUserProfileInternalRequest,
  UpdateUserProfileResponse,
  InitializeUserResponse,
  LoginResponse,
  AddSessionKeyRequest,
  AddSessionKeyResponse,
  TVLResponse,
  VolumeResponse,
  ActiveWalletsResponse,
  APYPerStrategy,
  APYPerStrategyResponse,
  SmartWalletByEOAResponse,
  FirstTopupResponse,
  HistoryEntry,
  HistoryResponse,
  OnchainEarningsResponse,
  DailyEarning,
  DailyEarningsResponse,
  DebankPortfolioResponse,
  OpportunitiesResponse,
  DailyApyEntry,
  DailyApyHistoryResponse,
  RebalanceFrequencyResponse,
  AddWalletToSdkResponse,
  RpcUrlsConfig,
  Strategy,
  SdkKeyTVLResponse,
  BestOpportunityResponse,
  AgentTokenUriResponse,
  AgentDepositIntent,
  AgentDepositIntentStatus,
  CompleteAgentDepositIntentRequest,
  ConsumeAgentDepositIntentRequest,
  CreateAgentDepositIntentRequest,
  ResolvedAgentDepositIntent,
  RegisterAgentResponse,
  CustomizationConfig,
  CustomizeBatchResponse,
  GetAvailablePoolsOptions,
  GetPoolsResponse,
  GetSelectedPoolsResponse,
  AssetTypeSettingsRow,
  SetManualAllocationRequest,
  ResumeOpportunityRebalanceRequest,
  SimulateBestPositionsParams,
  SimulateBestPositionsResponse,
  ZyfaiEventHandlers,
  ZyfaiEventFilters,
  Protocol,
  PortfolioDetailed,
  PortfolioDetailedResponse,
  VaultDepositResponse,
  VaultWithdrawResponse,
  VaultClaimResponse,
  VaultWithdrawStatusResponse,
  VaultSharesResponse,
  VaultAsset,
  SupportedAsset,
  VolumeAssetType,
  HistoryAssetType,
  SendDepositParams,
  NestedSafeDepositReference,
  NestedSafeOnboardingStatusResponse,
  SwapDepositParams,
  SwapDepositQuote,
  SwapDepositOrder,
} from "../types";
import { PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";
import {
  createWalletClient,
  custom,
  http,
  getAddress,
  isAddressEqual,
  encodeFunctionData,
  parseEventLogs,
  parseAbi,
  defineChain,
  type WalletClient,
  type PublicClient,
} from "viem";
import { execute, type Execute } from "@relayprotocol/relay-sdk";
import {
  isNativeSpendToken,
  resolveDepositRoute,
} from "../deposits/deposit-route";
import { assertStoredFundingOrderRoute } from "../deposits/funding-order-route";
import { resolveCollateralMinimum } from "../deposits/collateral-minimum";
import {
  firstPermitTypes,
  matchesFirstPermitDeposit,
  validateFirstPermit,
  type FirstPermitDepositRequest,
  type FirstPermitDepositAvailability,
  type PreparedFirstPermitDeposit,
} from "../deposits/first-permit-deposit";
import {
  MAX_RELAY_SLIPPAGE_BPS,
  resolveRelaySlippageBps,
} from "../deposits/relay-slippage";
import { ensureRelaySdkClient } from "../deposits/relay-client";
import {
  collectRelayDestinationTxHashes,
  collectRelaySourceTxHashes,
  selectRelayCreditTxHash,
  transferAmountTo,
  type RelayCreditReceipt,
} from "../deposits/relay-fill";
import {
  getChainConfig,
  isSupportedChain,
  getDefaultTokenAddress,
  getAssetChainIds,
  resolveAssetSymbol,
  ASSET_CONFIGS,
  type SupportedChainId,
} from "../config/chains";
import { getManagedAssets } from "../config/managed-assets";
import {
  deploySafeAccount,
  getDeterministicSafeAddress,
  getAccountType,
  isSafeDeployed,
  isOwnableValidatorOwner,
  isSafeDeployPermissionsReady,
  postSafeDeployPrepare,
  signSessionKey,
  type SigningParams,
} from "../utils/safe-account";
import {
  assertParentSafeDeployedOnChain,
  waitForExactSafeDepositExecution,
} from "../utils/nested-safe-deposit";
import {
  buildNestedSafeOnboardingStatus,
  portfolioHasWithdrawableBalance,
} from "../utils/nested-safe-onboarding";
import {
  toInternalStrategy,
  toDataStrategy,
  convertStrategyToPublic,
  convertStrategiesToPublic,
  isValidPublicStrategy,
  shouldDefaultAutoSelectNewVaults,
  toPublicStrategyOrUndefined,
  convertStrategiesToPublicAndNaming,
  convertAssetInternally,
  removeUnusedFields,
  type InternalStrategy,
} from "../utils/strategy";
import {
  getMatchingProtocolIds,
  hasMatchingPool,
} from "../utils/protocol-selection";
import { findBlockingAsyncRedemption } from "../utils/async-withdrawals";
import {
  enrichApyPosition,
  enrichDailyEarningWithoutFee,
  enrichOnchainEarningsTotals,
  enrichPortfolioWithFees,
  enrichRebalanceLog,
} from "../utils/zyfi-fees";
import { createSiweMessage } from "viem/siwe";

/** Thrown when {@link ZyfaiSDK.waitForDepositCredit} exceeds its polling timeout. */
class DepositCreditTimeoutError extends Error {
  constructor(depositId: string) {
    super(`Timed out waiting for deposit ${depositId} to be credited`);
    this.name = "DepositCreditTimeoutError";
  }
}

class DepositPositionTimeoutError extends Error {
  constructor(depositId: string) {
    super(`Timed out waiting for deposit ${depositId} to reach a position`);
    this.name = "DepositPositionTimeoutError";
  }
}

class WithdrawSettlementTimeoutError extends Error {
  constructor(withdrawalId: string) {
    super(
      `Timed out waiting for withdraw lifecycle ${withdrawalId} to settle`,
    );
    this.name = "WithdrawSettlementTimeoutError";
  }
}

class WithdrawCompleteTimeoutError extends Error {
  constructor(withdrawalId: string) {
    super(
      `Timed out waiting for withdraw lifecycle ${withdrawalId} to complete`,
    );
    this.name = "WithdrawCompleteTimeoutError";
  }
}

/** Thrown when {@link ZyfaiSDK.waitForAgentDepositIntent} exceeds its polling timeout. */
class AgentDepositIntentTimeoutError extends Error {
  constructor(actionId: string) {
    super(`Timed out waiting for agent deposit intent ${actionId} to complete`);
    this.name = "AgentDepositIntentTimeoutError";
  }
}

/**
 * Client for Zyfai execution (`api.zyf.ai`) and intelligence (`defiapi.zyf.ai`) APIs.
 *
 * @remarks
 * The connected wallet from {@link ZyfaiSDK.connectAccount} is used for **signing only**
 * (SIWE, on-chain transfers). Pass the user's **EOA** as `userAddress` on execution
 * methods for pool onboarding; the backend resolves the assigned Safe.
 *
 * **Nested Safe owners:** connect the parent Safe (WalletConnect or Safe App) and pass
 * that Safe address as `userAddress`. {@link ZyfaiSDK.sendDeposit} deploys the child
 * Zyfai Safe, enables the session, and transfers collateral from the parent on chains
 * where the parent has code.
 *
 * First-time onboarding uses predeployed Safes: {@link ZyfaiSDK.sendDeposit} handles
 * session and deploy-on-first-deposit without {@link ZyfaiSDK.deploySafe} or
 * {@link ZyfaiSDK.createSessionKey}.
 *
 * @see {@link https://docs.zyf.ai/docs/sdk/agent-quickstart | Agent quickstart}
 */
const thrownMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
};

export class ZyfaiSDK {
  private httpClient: HttpClient;
  private signer: PrivateKeyAccount | null = null;
  private walletClient: WalletClient | null = null;
  private authenticatedUserId: string | null = null;
  private hasActiveSessionKey: boolean = false;
  private isPredeployed: boolean = false;
  /** False until SIWE login or GET /users/me has set `isPredeployed`. */
  private predeployedResolved = false;
  private connectedSmartWallet: Address | null = null;
  private currentProvider: any = null;
  private currentChainId: SupportedChainId | null = null;
  private rpcUrls?: RpcUrlsConfig;
  private referralSource?: string;
  /** EOA of the active user session (bearer or SIWE). Cleared on disconnect. */
  private sessionEoa: Address | null = null;
  /** When set, profile writes use agent-accessible endpoints instead of PATCH /users/me. */
  private sessionChannel?: UserSessionAuth["channel"];
  /** Serialize concurrent connectAccount calls (e.g. React StrictMode double mount). */
  private connectAccountInFlight: Promise<Address> | null = null;
  /** One SIWE prompt at a time. Register must not send a second personal_sign. */
  private authenticateUserInFlight: Promise<void> | null = null;

  /**
   * Create an SDK instance with an existing Zyfai user JWT (no wallet connected).
   *
   * @group Authentication and wallet
   */
  static forUser(
    config: SDKConfig | string,
    session: UserSessionAuth,
  ): ZyfaiSDK {
    const sdk = new ZyfaiSDK(config);
    sdk.applyUserSession(session);
    return sdk;
  }

  /**
   * Access Bip's read-only specialist capabilities.
   *
   * @remarks Uses the execution API and the currently authenticated owner's
   * SIWE or delegated session. The backend enforces the Bip EOA allowlist,
   * read scope and quotas. No wallet address, simulation or write access is
   * accepted. Reviews can contain unavailable specialists.
   * @returns The authenticated capability interface.
   * @throws If a capability is called without a user session.
   * @example
   * ```typescript
   * const result = await sdk.bip.consultSpecialist({
   *   agent: "anchor",
   *   proposal: "Review the current vault exposure",
   *   horizon: "30 days",
   * });
   * ```
   * @group Agent management
   */
  get bip(): BipCapabilities {
    const requireSession = () => {
      if (!this.httpClient.hasAuthToken()) {
        throw new Error("Bip requires an authenticated user session");
      }
    };
    return {
      chat: async (input) => {
        requireSession();
        return this.httpClient.post<BipChatResult>(ENDPOINTS.BIP_CHAT, input, { timeout: 70_000 });
      },
      listAgents: async () => {
        requireSession();
        return this.httpClient.get<{ agents: BipSpecialist[] }>(ENDPOINTS.BIP_AGENTS);
      },
      consultSpecialist: async (input) => {
        requireSession();
        return this.httpClient.post<BipThesisReview>(ENDPOINTS.BIP_CONSULT, input, { timeout: 70_000 });
      },
      reviewThesis: async (input) => {
        requireSession();
        return this.httpClient.post<BipThesisReview>(ENDPOINTS.BIP_REVIEW_THESIS, input, { timeout: 70_000 });
      },
    };
  }

  /** Capability negotiation for adapters that may run with an older installed SDK. */
  static readonly BIP_CHAT_API_VERSION = 1;

  /** Alias for MCP delegated grants (scoped agent JWT). */
  static forDelegatedGrant(
    config: SDKConfig | string,
    session: UserSessionAuth,
  ): ZyfaiSDK {
    return ZyfaiSDK.forUser(config, session);
  }

  /**
   * Attach a Zyfai user JWT for API calls without `connectAccount`.
   *
   * @group Authentication and wallet
   */
  applyUserSession(session: UserSessionAuth): void {
    if (!session.accessToken) {
      throw new Error("accessToken is required");
    }
    this.httpClient.setAuthToken(session.accessToken);
    this.authenticatedUserId = session.userId ?? "bearer-session";
    this.sessionEoa = session.eoa ? getAddress(session.eoa) : null;
    this.sessionChannel = session.channel;
    // forUser has no SIWE login response. Re-read predeployed on the next deposit.
    this.isPredeployed = false;
    this.predeployedResolved = false;
    this.connectedSmartWallet = null;
  }

  /**
   * @internal Attach headers to execution API requests (MCP server agent channel).
   */
  setExecutionRequestHeaders(headers: Record<string, string>): void {
    this.httpClient.setExtraExecutionHeaders(headers);
  }

  /** EOA of the active user session, if one is bound. */
  getSessionEoa(): Address | null {
    return this.sessionEoa;
  }

  /**
   * Complete SIWE login with a prepared message and signature (OAuth consent, MCP).
   *
   * @group Authentication and wallet
   *
   * @param params.message - SIWE message fields (same shape as login API body)
   * @param params.signature - Wallet signature over the prepared SIWE string
   * @param params.origin - Origin header value; must match `message.uri`
   */
  async authenticateWithSignature(params: {
    message: {
      address: string;
      chainId: number;
      domain: string;
      nonce: string;
      statement?: string;
      uri: string;
      version: string;
      issuedAt: string;
      resources?: string[];
      notBefore?: string;
      expirationTime?: string;
    };
    signature: Hex;
    origin?: string;
  }): Promise<LoginResponse> {
    const origin = params.origin ?? params.message.uri;
    const loginResponse = await this.httpClient.post<LoginResponse>(
      ENDPOINTS.AUTH_LOGIN,
      {
        message: params.message,
        signature: params.signature,
        referralSource: this.referralSource,
      },
      {
        headers: {
          Origin: origin,
        },
      },
    );

    if (!loginResponse.accessToken) {
      throw new Error("Authentication response missing access token");
    }

    this.httpClient.setAuthToken(loginResponse.accessToken);
    this.authenticatedUserId = loginResponse.userId || null;
    this.hasActiveSessionKey = loginResponse.hasActiveSessionKey || false;
    this.isPredeployed = loginResponse.predeployed || false;
    this.predeployedResolved = true;
    this.connectedSmartWallet =
      (loginResponse.smartWallet as Address) || null;
    this.sessionEoa = getAddress(params.message.address);
    this.sessionChannel = undefined;

    return loginResponse;
  }

  /** Warn that a deprecated compatibility method was called. */
  private warnDeprecatedOnboardingMethod(methodName: string): void {
    console.warn(
      `[ZyfaiSDK] ${methodName}() is deprecated for partner integrations. ` +
        `Prefer sendDeposit() — predeployed Safes and session keys are handled ` +
        `automatically on first deposit.`,
    );
  }

  /**
   * Warn only a pool wallet, which sendDeposit onboards on its own. A contract
   * owner is never predeployed and reaches these methods through sendDeposit,
   * so warning unconditionally tells that caller to use what it just called.
   * Call after authentication, once `isPredeployed` is resolved.
   */
  private warnPredeployedOnboardingMethod(methodName: string): void {
    if (!this.isPredeployed) return;
    console.warn(
      `[ZyfaiSDK] ${methodName}() is not needed for a predeployed wallet — ` +
        `sendDeposit() deploys the Safe and enables the agent session on first deposit.`,
    );
  }

  private readonly executionApiUrl: string;
  private readonly bypassMinPortfolio: boolean;

  /**
   * Create an SDK instance bound to a partner API key.
   *
   * @param config - API key string or {@link SDKConfig} with optional `rpcUrls` and `referralSource`
   *
   * @remarks
   * `@internal` fields on {@link SDKConfig} (`executionApiUrl`, `dataApiUrl`,
   * `bypassMinPortfolio`) are for local integration tests only.
   *
   * @throws If `apiKey` is missing
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: process.env.ZYFAI_API_KEY! });
   * ```
   */
  constructor(config: SDKConfig | string) {
    const sdkConfig: SDKConfig =
      typeof config === "string" ? { apiKey: config } : config;

    const {
      apiKey,
      rpcUrls,
      referralSource,
      executionApiUrl,
      dataApiUrl,
      bypassMinPortfolio,
    } = sdkConfig;

    if (!apiKey) {
      throw new Error("API key is required");
    }

    this.executionApiUrl = executionApiUrl ?? API_ENDPOINT;
    this.bypassMinPortfolio =
      bypassMinPortfolio ??
      shouldBypassMinPortfolioCheck(this.executionApiUrl);
    this.httpClient = new HttpClient(apiKey, {
      executionApiUrl: this.executionApiUrl,
      dataApiUrl,
    });
    this.rpcUrls = rpcUrls;
    this.referralSource = referralSource;
  }

  /**
   * Authenticate user with SIWE (Sign-In with Ethereum) & JWT token
   * This is required for accessing user-specific endpoints like session-keys/config
   * Uses the connected wallet address for authentication
   *
   * @returns Promise that resolves when authentication is complete
   */
  private authenticateUser(): Promise<void> {
    if (this.authenticatedUserId !== null || this.httpClient.hasAuthToken()) {
      return Promise.resolve();
    }
    if (!this.authenticateUserInFlight) {
      this.authenticateUserInFlight = this.performAuthenticateUser().finally(
        () => {
          this.authenticateUserInFlight = null;
        },
      );
    }
    return this.authenticateUserInFlight;
  }

  private async performAuthenticateUser(): Promise<void> {
    try {
      if (this.authenticatedUserId !== null || this.httpClient.hasAuthToken()) {
        return;
      }

      const walletClient = this.getWalletClient();
      const rawAccount = walletClient.account;
      const connected =
        typeof rawAccount === "string"
          ? rawAccount
          : rawAccount?.address;
      if (!connected) {
        throw new Error(
          "Wallet account address is missing. Call connectAccount() after the wallet is connected.",
        );
      }
      // Ensure address is EIP-55 checksummed (required by SIWE)
      const userAddress = getAddress(connected);
      // Use stored chain ID if available (for private key connections), otherwise use wallet client's chain or default
      const chainId = this.currentChainId || walletClient.chain?.id || 8453; // Default to Base

      // Step 1: Get challenge/nonce
      const challengeResponse = await this.httpClient.post<{
        nonce: string;
      }>(ENDPOINTS.AUTH_CHALLENGE, {});

      // Step 2: Create SIWE message object
      // IMPORTANT: In browser contexts, use the frontend's origin (window.location.origin)
      // because the browser automatically sets the Origin header to the frontend's origin,
      // and the API validates that message.uri matches the Origin header.
      // In Node.js contexts (no window), fall back to API endpoint.
      let uri: string;
      let domain: string;
      // eslint-disable-next-line -- intentional `any` for optional browser `window`
      const globalWindow =
        typeof globalThis !== "undefined"
          ? (globalThis as any).window
          : undefined;
      const isNodeJs = !globalWindow?.location?.origin;
      if (globalWindow?.location?.origin) {
        uri = globalWindow.location.origin;
        domain = globalWindow.location.host;
      } else {
        uri = this.executionApiUrl;
        domain = new URL(this.executionApiUrl).host;
      }

      const issuedAt = new Date();
      const messageFields = {
        address: userAddress,
        chainId,
        domain,
        nonce: challengeResponse.nonce,
        statement: "Sign in with Ethereum",
        uri,
        version: "1" as const,
        issuedAt,
      };
      // viem formats the EIP-4361 string. The `siwe` package parser needs Node's
      // Buffer and throws in Vite (`reading 'from'`).
      const messageString = createSiweMessage(messageFields);
      const messageObj = {
        ...messageFields,
        issuedAt: issuedAt.toISOString(),
      };

      // Local accounts (private key, viem WalletClient) must sign in-process.
      // An address string is routed as personal_sign on the HTTP RPC, which
      // public endpoints reject.
      const signAccount = this.signer ?? walletClient.account;
      if (!signAccount) {
        throw new Error(
          "Wallet account address is missing. Call connectAccount() after the wallet is connected.",
        );
      }
      const signature = await walletClient.signMessage({
        account: signAccount,
        message: messageString,
      });

      // Step 5: Login with message object (not string) and signature
      const loginResponse = await this.httpClient.post<LoginResponse>(
        ENDPOINTS.AUTH_LOGIN,
        {
          message: messageObj,
          signature,
          referralSource: this.referralSource,
        },
        // Set Origin header in Node.js to match message.uri (required by backend validation)
        isNodeJs
          ? {
              headers: {
                Origin: uri,
              },
            }
          : undefined,
      );
      const authToken = loginResponse.accessToken;

      if (!authToken) {
        throw new Error("Authentication response missing access token");
      }

      // Step 6: Store auth token, userId, and session key status
      this.httpClient.setAuthToken(authToken);
      this.authenticatedUserId = loginResponse.userId || null;
      this.hasActiveSessionKey = loginResponse.hasActiveSessionKey || false;
      this.isPredeployed = loginResponse.predeployed || false;
      this.predeployedResolved = true;
      this.connectedSmartWallet =
        (loginResponse.smartWallet as Address) || null;
      this.sessionEoa = userAddress;
    } catch (error) {
      throw new Error(
        `Failed to authenticate user: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Update user profile with Smart Wallet address and chain configuration
   * This method requires SIWE authentication and is automatically called after deploySafe
   *
   * @group Portfolio and execution
   *
   * @param request - Profile fields to update (per-asset settings supported)
   * @returns Updated user profile from the execution API
   *
   * @throws If strategy is invalid or authentication fails
   *
   * @example
   * ```typescript
   * await sdk.updateUserProfile({
   *   smartWallet: "0x1396730...",
   *   chains: [8453],
   * });
   * ```
   */
  async updateUserProfile(
    request: UpdateUserProfileRequest,
  ): Promise<UpdateUserProfileResponse> {
    try {
      // Authenticate user first to get JWT token
      await this.authenticateUser();

      // Default asset to "usdc" if not provided
      const asset = request.asset || "USDC";

      const internalAsset = convertAssetInternally(asset as SupportedAsset);

      // Convert strategy if provided
      let rebalanceStrategy: string | undefined;
      if (request.strategy) {
        if (!isValidPublicStrategy(request.strategy)) {
          throw new Error(
            `Invalid strategy: ${request.strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
          );
        }
        rebalanceStrategy = toInternalStrategy(request.strategy as Strategy);
      }

      // Build asset-specific settings from request fields
      const assetSettings: Record<string, any> = {};
      if (rebalanceStrategy !== undefined)
        assetSettings.rebalanceStrategy = rebalanceStrategy;
      if (request.autocompounding !== undefined)
        assetSettings.autocompounding = request.autocompounding;
      if (request.crosschainStrategy !== undefined)
        assetSettings.crosschainStrategy = request.crosschainStrategy;
      if (request.splitting !== undefined)
        assetSettings.splitting = request.splitting;
      if (request.minSplits !== undefined)
        assetSettings.minSplits = request.minSplits;
      if (request.chains !== undefined) assetSettings.chains = request.chains;
      if (request.autoSelectProtocols !== undefined)
        assetSettings.autoSelectProtocols = request.autoSelectProtocols;
      if (request.protocols !== undefined)
        assetSettings.protocols = request.protocols;

      // Build internal payload with assetTypeSettings
      const payload: UpdateUserProfileInternalRequest = {
        assetTypeSettings: {
          [internalAsset]: assetSettings,
        },
      };

      // Add global fields that stay at root level
      if (request.smartWallet !== undefined)
        payload.smartWallet = request.smartWallet;
      if (request.executorProxy !== undefined)
        payload.executorProxy = request.executorProxy;
      if (request.chains !== undefined) payload.chains = request.chains;
      if (request.omniAccount !== undefined)
        payload.omniAccount = request.omniAccount;
      if (request.agentName !== undefined)
        payload.agentName = request.agentName;

      // Update user profile via API
      await this.httpClient.patch<any>(ENDPOINTS.USER_ME, payload);

      // Fetch fresh user details after update and return directly
      return await this.getUserDetails(asset);
    } catch (error) {
      throw new Error(
        `Failed to update user profile: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Pause the agent by clearing all protocols
   * Sets the user's protocols to an empty array, effectively pausing automated operations
   *
   * @group Portfolio and execution
   *
   * @returns Response indicating success and updated user details
   *
   * @remarks Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: 'your-api-key' });
   *
   * // Connect account first
   * await sdk.connectAccount();
   *
   * // Pause the agent
   * const result = await sdk.pauseAgent();
   * console.log('Agent paused:', result.success);
   * ```
   */
  async pauseAgent(): Promise<UpdateUserProfileResponse> {
    try {
      let latest: UpdateUserProfileResponse | undefined;

      for (const asset of getManagedAssets()) {
        latest = await this.updateUserProfile({ asset, protocols: [] });
      }

      if (!latest) {
        throw new Error("No supported assets to pause");
      }
      return latest;
    } catch (error) {
      throw new Error(`Failed to pause agent: ${(error as Error).message}`);
    }
  }

  /**
   * Resume the agent by restoring protocols based on user's strategy for each asset
   * Fetches available protocols and assigns them based on each asset's strategy
   *
   * @group Portfolio and execution
   *
   * @returns Response indicating success and updated user details
   *
   * @remarks Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: 'your-api-key' });
   *
   * // Connect account first
   * await sdk.connectAccount();
   *
   * // Resume the agent
   * const result = await sdk.resumeAgent();
   * console.log('Agent resumed:', result.success);
   * ```
   */
  async resumeAgent(): Promise<UpdateUserProfileResponse> {
    try {
      // Fetched once and shared: the per-asset helper would otherwise refetch
      // the full protocol list on every iteration.
      const allProtocols = await this.httpClient.get<any[]>(
        ENDPOINTS.PROTOCOLS(),
      );

      let latest: UpdateUserProfileResponse | undefined;

      for (const asset of getManagedAssets()) {
        // No strategy argument: each asset keeps the one already stored on its
        // profile, which is the whole point of resuming.
        latest = await this.updateUserProtocolsForAsset(
          asset,
          getAssetChainIds(asset),
          undefined,
          allProtocols,
        );
      }

      if (!latest) {
        throw new Error("No supported assets to resume");
      }
      return latest;
    } catch (error) {
      throw new Error(`Failed to resume agent: ${(error as Error).message}`);
    }
  }

  /**
   * Enable splitting for the user's account
   * When enabled, deposits are split across multiple protocols based on minSplits setting
   *
   * @group Portfolio and execution
   *
   * @param minSplits - Minimum protocols to split across (max 4)
   * @defaultValue 1
   * @returns Response indicating success and updated user details
   *
   * @remarks Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @throws If `minSplits` exceeds 4
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: 'your-api-key' });
   *
   * // Connect account first
   * await sdk.connectAccount(privateKey, chainId);
   *
   * // Enable splitting with minimum 3 protocols
   * const result = await sdk.enableSplitting(3);
   * console.log('Splitting enabled:', result.success);
   * ```
   */
  async enableSplitting(
    minSplits: number = 1,
  ): Promise<UpdateUserProfileResponse> {
    if (minSplits > 4) {
      throw new Error("minSplits cannot exceed 4");
    }

    try {
      const response = await this.updateUserProfile({
        splitting: true,
        minSplits,
      });

      return response;
    } catch (error) {
      throw new Error(
        `Failed to enable splitting: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Disable splitting for the user's account
   * When disabled, deposits will not be split across multiple protocols
   *
   * @group Portfolio and execution
   *
   * @returns Response indicating success and updated user details
   *
   * @remarks Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: 'your-api-key' });
   *
   * // Connect account first
   * await sdk.connectAccount(privateKey, chainId);
   *
   * // Disable splitting
   * const result = await sdk.disableSplitting();
   * console.log('Splitting disabled:', result.success);
   * ```
   */
  async disableSplitting(): Promise<UpdateUserProfileResponse> {
    try {
      const response = await this.updateUserProfile({
        splitting: false,
      });

      return response;
    } catch (error) {
      throw new Error(
        `Failed to disable splitting: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Update the minimum number of splits for the user's account
   * This controls across how many protocols deposits should be distributed
   *
   * @group Portfolio and execution
   *
   * @param minSplits - Minimum number of protocols to split across (at least 1)
   * @returns Response indicating success and updated user details
   *
   * @throws If `minSplits` is less than 1
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: 'your-api-key' });
   *
   * // Connect account first
   * await sdk.connectAccount(privateKey, chainId);
   *
   * // Update minimum splits to 5
   * const result = await sdk.updateMinSplits(5);
   * console.log('Min splits updated:', result.success);
   * ```
   */
  async updateMinSplits(minSplits: number): Promise<UpdateUserProfileResponse> {
    try {
      if (minSplits < 1) {
        throw new Error("minSplits must be at least 1");
      }

      const response = await this.updateUserProfile({
        minSplits,
      });

      return response;
    } catch (error) {
      throw new Error(
        `Failed to update min splits: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Initialize earnings tracking for a smart wallet on the Data API.
   * Called from `deploySafe` after a fresh deploy and for predeployed wallets.
   *
   * @param smartWallet - Safe smart wallet address
   * @param chainId - Target chain ID
   * @returns Initialization response
   *
   * @example
   * ```typescript
   * await sdk.initializeUser("0x1396730...", 8453);
   * ```
   * @internal
   */
  private async initializeUser(
    smartWallet: string,
    chainId: number,
  ): Promise<InitializeUserResponse> {
    try {
      // Ensure authentication is present
      await this.authenticateUser();

      // Initialize user via Data API
      // Note: This endpoint uses /api/earnings/initialize (without /v2)
      // Use dataPostCustom to bypass the /v2 prefix
      const responseData = await this.httpClient.dataPostCustom<any>(
        DATA_ENDPOINTS.USER_INITIALIZE,
        {
          walletAddress: smartWallet,
        },
      );

      return {
        success: responseData.status === "success" || true,
        userId: responseData.userId || responseData.id,
        smartWallet: responseData.smartWallet || smartWallet,
        chainId: responseData.chainId || chainId,
        message:
          responseData.message ||
          responseData.status ||
          "User initialized successfully",
      };
    } catch (error) {
      throw new Error(`Failed to initialize user: ${(error as Error).message}`);
    }
  }

  /**
   * Handle account changes from wallet provider
   * Resets authentication state when wallet is switched
   * @private
   */
  private async handleAccountsChanged(accounts: string[]): Promise<void> {
    if (!accounts || accounts.length === 0) {
      // No accounts available - disconnect
      await this.disconnectAccount();
      return;
    }

    const newAddress = accounts[0];
    const currentAddress = this.walletClient?.account?.address;

    // Check if the account actually changed
    if (
      currentAddress &&
      newAddress.toLowerCase() === currentAddress.toLowerCase()
    ) {
      return; // Same account, no action needed
    }

    // Account changed - reset authentication
    this.authenticatedUserId = null;
    this.hasActiveSessionKey = false;
    this.sessionEoa = null;
    this.httpClient.clearAuthToken();

    // Update wallet client with new account
    if (this.walletClient && this.currentProvider) {
      const chainConfig = getChainConfig(
        (this.walletClient.chain?.id as SupportedChainId) || 8453,
        this.rpcUrls,
      );

      this.walletClient = createWalletClient({
        account: newAddress as Address,
        chain: chainConfig.chain,
        transport: custom(this.currentProvider),
      });

      // Update stored chain ID
      this.currentChainId =
        (this.walletClient.chain?.id as SupportedChainId) || null;

      // Re-authenticate with new account
      try {
        await this.authenticateUser();
      } catch (error) {
        console.warn(
          "Failed to authenticate after wallet switch:",
          (error as Error).message,
        );
      }
    }
  }

  /**
   * Connect an account for signing (SIWE and on-chain transfers).
   *
   * @remarks
   * Required before user-scoped execution calls (deposits, withdrawals, profile).
   * Data API reads typically need only the API key.
   *
   * @group Authentication and wallet
   *
   * @param account - Private key hex string or EIP-1193 wallet provider
   * @param chainId - Initial chain for RPC and SIWE
   * @defaultValue 8453
   * @returns The connected EOA address (checksum)
   *
   * @throws If the chain is unsupported or the provider returns no accounts
   *
   * @example
   * // With private key
   * await sdk.connectAccount('0x...');
   *
   * @example
   * // With wallet provider (e.g., from wagmi, web3-react, etc.)
   * const provider = await connector.getProvider();
   * await sdk.connectAccount(provider);
   */
  private async resolveConnectAddress(account: string | any): Promise<Address> {
    if (typeof account === "string") {
      let privateKey = account;
      if (!privateKey.startsWith("0x")) {
        privateKey = `0x${privateKey}`;
      }
      return privateKeyToAccount(privateKey as Hex).address;
    }
    const provider = account;
    if (!provider) {
      throw new Error(
        "Invalid account parameter. Expected private key string or wallet provider.",
      );
    }
    if (provider.account && provider.transport) {
      const accountField = provider.account as
        | Address
        | { address: Address; type?: string };
      const resolvedAddress =
        typeof accountField === "string"
          ? accountField
          : accountField.address;
      if (!resolvedAddress) {
        throw new Error("Wallet client is missing account address");
      }
      return getAddress(resolvedAddress);
    }
    if (provider.request) {
      const eip1193 =
        typeof provider.request === "function"
          ? provider
          : typeof provider.provider?.request === "function"
            ? provider.provider
            : null;
      if (!eip1193) {
        throw new Error(
          "Wallet provider has no EIP-1193 request method. Pass the connector getProvider() result.",
        );
      }
      const accounts = (await eip1193.request({
        method: "eth_accounts",
      })) as ReadonlyArray<string | { address: string }>;
      const fallbackAccounts =
        accounts?.length > 0
          ? accounts
          : ((await eip1193.request({
              method: "eth_requestAccounts",
            })) as ReadonlyArray<string | { address: string }>);
      const raw = fallbackAccounts?.[0];
      const accountAddress =
        typeof raw === "string"
          ? raw
          : typeof raw?.address === "string"
            ? raw.address
            : undefined;
      if (!accountAddress) {
        throw new Error(
          "Wallet returned an account without an address. Reconnect via WalletConnect.",
        );
      }
      return getAddress(accountAddress);
    }
    throw new Error(
      "Invalid wallet provider. Expected EIP-1193 provider or viem WalletClient.",
    );
  }

  async connectAccount(
    account: string | any,
    chainId: SupportedChainId = 8453 as SupportedChainId,
  ): Promise<Address> {
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const resolvedAddress = await this.resolveConnectAddress(account);
    if (
      this.sessionEoa &&
      this.httpClient.hasAuthToken() &&
      this.authenticatedUserId !== null &&
      isAddressEqual(resolvedAddress, this.sessionEoa) &&
      this.currentChainId === chainId &&
      (account === this.currentProvider || account === this.walletClient)
    ) {
      this.currentChainId = chainId;
      return resolvedAddress;
    }

    if (this.connectAccountInFlight) {
      throw new Error("Wallet connection already in progress; retry after it completes");
    }

  const connect = (async (): Promise<Address> => {
    // Reset authentication when connecting a new account
    this.authenticatedUserId = null;
    this.hasActiveSessionKey = false;
    this.signer = null;
    this.isPredeployed = false;
    this.predeployedResolved = false;
    this.connectedSmartWallet = null;
    this.currentChainId = null;
    this.sessionEoa = null;
    this.sessionChannel = undefined;
    this.httpClient.clearAuthToken();

    // Remove existing event listeners if any
    if (this.currentProvider?.removeAllListeners) {
      try {
        this.currentProvider.removeAllListeners("accountsChanged");
      } catch (error) {
        // Ignore errors during cleanup
      }
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    let connectedAddress: Address;

    // Check if account is a private key (string)
    if (typeof account === "string") {
      let privateKey = account;
      if (!privateKey.startsWith("0x")) {
        privateKey = `0x${privateKey}`;
      }

      this.signer = privateKeyToAccount(privateKey as Hex);

      // Store chain ID for private key connections (needed for authentication)
      this.currentChainId = chainId;

      // Create wallet client for the signer
      this.walletClient = createWalletClient({
        account: this.signer,
        chain: chainConfig.chain,
        transport: http(chainConfig.rpcUrl),
      });

      connectedAddress = this.signer.address;
      this.currentProvider = null; // No provider for private key
    } else {
      // Otherwise, treat as a wallet provider
      const provider = account;

      if (!provider) {
        throw new Error(
          "Invalid account parameter. Expected private key string or wallet provider.",
        );
      }

      // A viem WalletClient also has request. Check it first so an HTTP or
      // local-account client is not asked for eth_requestAccounts.
      if (provider.account && provider.transport) {
        // Wagmi / viem WalletClient — keep the instance (transport is bound to it).
        const accountField = provider.account as
          | Address
          | { address: Address; type?: string };
        const resolvedAddress =
          typeof accountField === "string"
            ? accountField
            : accountField.address;
        if (!resolvedAddress) {
          throw new Error("Wallet client is missing account address");
        }

        const hasSignMessage =
          typeof provider.signMessage === "function" &&
          typeof provider.request === "function";
        this.walletClient = hasSignMessage
          ? (provider as WalletClient)
          : createWalletClient({
              account: provider.account,
              chain: chainConfig.chain,
              transport: provider.transport,
            });

        connectedAddress = getAddress(resolvedAddress);
        if (provider.chain?.id !== undefined && provider.chain.id !== chainId) {
          throw new Error(`Wallet client chain ${provider.chain.id} does not match requested chain ${chainId}`);
        }
        this.currentProvider = null; // No event support for viem clients
        this.currentChainId = chainId; // Store chain ID for consistency
      } else if (provider.request) {
        const eip1193 =
          typeof provider.request === "function"
            ? provider
            : typeof provider.provider?.request === "function"
              ? provider.provider
              : null;
        if (!eip1193) {
          throw new Error(
            "Wallet provider has no EIP-1193 request method. Pass the connector getProvider() result.",
          );
        }

        const accounts = (await eip1193.request({
          method: "eth_requestAccounts",
        })) as ReadonlyArray<string | { address: string }>;

        if (!accounts || accounts.length === 0) {
          throw new Error("No accounts found in wallet provider");
        }

        const raw = accounts[0];
        const accountAddress =
          typeof raw === "string"
            ? raw
            : typeof raw?.address === "string"
              ? raw.address
              : undefined;
        if (!accountAddress) {
          throw new Error(
            "Wallet returned an account without an address. Reconnect via WalletConnect.",
          );
        }

        connectedAddress = getAddress(accountAddress);
        if (!isAddressEqual(connectedAddress, resolvedAddress)) {
          throw new Error("Wallet account changed during connection; reconnect");
        }
        const providerChain = await eip1193.request({ method: "eth_chainId" });
        if (Number(providerChain) !== chainId) {
          throw new Error(`Wallet is on chain ${providerChain}; switch to chain ${chainId} before connecting`);
        }
        this.walletClient = createWalletClient({
          account: connectedAddress,
          chain: chainConfig.chain,
          transport: custom(eip1193),
        });
        this.currentProvider = eip1193;
        this.currentChainId = chainId; // Store chain ID for consistency

        if (provider.on) {
          provider.on("accountsChanged", this.handleAccountsChanged.bind(this));
        }
      } else {
        throw new Error(
          "Invalid wallet provider. Expected EIP-1193 provider or viem WalletClient.",
        );
      }
    }

    // Authenticate user after successful connection
    await this.authenticateUser();

    return connectedAddress;
  })();

    this.connectAccountInFlight = connect;
    try {
      return await connect;
    } finally {
      if (this.connectAccountInFlight === connect) {
        this.connectAccountInFlight = null;
      }
    }
  }

  /**
   * Clear the connected wallet, SIWE session, and cached smart-wallet state.
   *
   * @group Authentication and wallet
   *
   * @returns Resolves when local SDK state is cleared
   *
   * @example
   * ```typescript
   * await sdk.disconnectAccount();
   * console.log("Account disconnected");
   * ```
   */
  async disconnectAccount(): Promise<void> {
    // Remove event listeners if any
    if (this.currentProvider?.removeAllListeners) {
      try {
        this.currentProvider.removeAllListeners("accountsChanged");
      } catch (error) {
        // Ignore errors during cleanup
      }
    }

    // Clear wallet connection
    this.signer = null;
    this.walletClient = null;
    this.currentProvider = null;
    this.currentChainId = null;

    // Clear authentication state
    this.authenticatedUserId = null;
    this.hasActiveSessionKey = false;
    this.isPredeployed = false;
    this.predeployedResolved = false;
    this.connectedSmartWallet = null;
    this.sessionEoa = null;
    this.sessionChannel = undefined;

    // Clear JWT token
    this.httpClient.clearAuthToken();
  }

  /**
   * Get wallet client (throws if not connected)
   * @private
   */
  private getWalletClient(chainId?: SupportedChainId): WalletClient {
    if (this.signer) {
      // Use provided chainId, stored chainId, or default to Base
      const targetChainId = chainId || this.currentChainId || 8453;
      const targetChainConfig = getChainConfig(
        targetChainId as SupportedChainId,
        this.rpcUrls,
      );
      return createWalletClient({
        account: this.signer,
        chain: targetChainConfig.chain,
        transport: http(targetChainConfig.rpcUrl),
      });
    } else {
      if (!this.walletClient) {
        throw new Error("No account connected. Call connectAccount() first");
      }
      return this.walletClient;
    }
  }

  /**
   * True when userAddress is the signer, wallet client, or agent session EOA.
   * @private
   */
  private assertConnectedUser(userAddress: string): void {
    if (!this.isConnectedUser(userAddress) ||
        (this.sessionEoa && !isAddressEqual(getAddress(userAddress), this.sessionEoa))) {
      throw new Error("userAddress does not match the authenticated wallet");
    }
  }

  private isConnectedUser(userAddress: string): boolean {
    const connected =
      this.signer?.address ??
      this.walletClient?.account?.address ??
      this.sessionEoa;
    return !!connected && connected.toLowerCase() === userAddress.toLowerCase();
  }

  /**
   * Nested Safe owners use intent sessions: finish any pending safe-deploy typed-data
   * (install or emissary enable), then register with chainId only.
   * @private
   */
  /**
   * Read-only probe for nested owners: on-chain session permissions on `chainId`.
   * Mirrors the early-return branch in {@link deploySafeAccount} without signing.
   * @private
   */
  private async isNestedChainSessionPermissionsReady(
    chainId: SupportedChainId,
  ): Promise<boolean> {
    const prepare = await postSafeDeployPrepare(this.httpClient, chainId);
    return isSafeDeployPermissionsReady(prepare);
  }

  private async registerNestedIntentSessionKey(
    userAddress: string,
    chainId: SupportedChainId,
    strategy?: InternalStrategy,
  ): Promise<SessionKeyResponse> {
    if (!this.authenticatedUserId) {
      throw new Error(
        "User ID not available. Please ensure authentication completed successfully.",
      );
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    await deploySafeAccount({
      owner: this.getWalletClient(chainId),
      safeOwnerAddress: userAddress as Address,
      chain: chainConfig.chain,
      publicClient: chainConfig.publicClient,
      chainId,
      httpClient: this.httpClient,
      strategy,
    });

    // The backend session record is account-wide. The deployment call above
    // verifies/completes permissions on this particular chain before reuse.
    if (this.hasActiveSessionKey) {
      return {
        success: true,
        userId: this.authenticatedUserId,
        message: "Intent session permissions ready on requested chain",
        alreadyActive: true,
      };
    }
    const activation = await this.httpClient.post<AddSessionKeyResponse>(
      ENDPOINTS.SESSION_KEYS_ADD,
      { chainId },
    );

    if (!activation?.isActive || !activation?.isEnabled) {
      throw new Error("Intent session is not active and enabled on the requested chain");
    }
    this.hasActiveSessionKey = true;

    return {
      success: true,
      userId: this.authenticatedUserId,
      message: "Intent session key registered",
      alreadyActive: false,
      sessionActivation: activation,
    };
  }

  private async registerNestedChildProfile(
    childAddress: Address,
    chainId: SupportedChainId,
    strategy?: Strategy,
  ): Promise<void> {
    await this.updateUserProfile({
      smartWallet: childAddress,
      executorProxy: true,
      chains: [chainId],
      strategy,
      protocols: [],
      autoSelectProtocols: false,
      asset: "USDC",
    });
  }

  /**
   * SIWE login sets predeployed. Agent sessions (`forUser`) do not, so read it
   * from the user record before allowing a transfer to an undeployed pool Safe.
   * @private
   */
  /**
   * Deploy the child Zyfai Safe and session for a nested (contract) owner.
   * @private
   */
  private async ensureNestedOwnerReadyForDeposit(
    userAddress: string,
    chainId: SupportedChainId,
    strategy?: Strategy,
  ): Promise<void> {
    if (this.isPredeployed) return;

    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    const ownerType = await getAccountType(
      userAddress as Address,
      chainConfig.publicClient,
    );
    if (ownerType !== "Safe") return;

    await assertParentSafeDeployedOnChain(
      userAddress as Address,
      chainConfig.publicClient,
      chainId,
    );

    const childAddress = await this.getSafeAddressFor(userAddress, chainId);
    const childDeployed = childAddress
      ? await isSafeDeployed(childAddress, chainConfig.publicClient)
      : false;
    if (!childDeployed) {
      const deployment = await this.deploySafe(userAddress, chainId, strategy, false);
      if (!deployment.success) throw new Error("Nested Safe deployment failed");
      await this.createSessionKey(userAddress, chainId);
      return;
    }

    // The install userOp can land while the follow-up v1 enable is still
    // unsigned, and login can report an active session before that permission
    // is enabled. Sign only that userOp. deploySafe's already-deployed branch
    // also calls updateUserProtocols, which would rewrite customized protocol
    // selections on every later deposit, including when nothing is left to sign.
    console.info(
      `[ZyfaiSDK] nested deposit signing pending enable only ` +
        `chainId=${chainId} owner=${userAddress} ` +
        `sessionActive=${this.hasActiveSessionKey}`,
    );
    await deploySafeAccount({
      owner: this.getWalletClient(chainId),
      safeOwnerAddress: userAddress as Address,
      chain: chainConfig.chain,
      publicClient: chainConfig.publicClient,
      chainId,
      httpClient: this.httpClient,
    });
    if (!this.hasActiveSessionKey) {
      await this.createSessionKey(userAddress, chainId);
    }
  }

  private async hydrateSessionWallet(): Promise<void> {
    if (this.predeployedResolved || !this.sessionEoa) return;
    const me = await this.httpClient.get<{
      predeployed?: boolean;
      smartWallet?: string | null;
    }>(ENDPOINTS.USER_ME);
    this.isPredeployed = !!me?.predeployed;
    this.connectedSmartWallet = (me?.smartWallet as Address) || null;
    this.predeployedResolved = true;
  }

  /**
   * Resolve the Safe address: backend-assigned for the connected predeployed
   * user, registered agent for everyone else. If none, CREATE2-derive when
   * `deriveIfMissing` is true; otherwise return null (read paths).
   * @private
   */
  private async getSafeAddressFor(
    userAddress: string,
    chainId: SupportedChainId,
    deriveIfMissing: boolean = true,
  ): Promise<Address | null> {
    if (this.isPredeployed && this.isConnectedUser(userAddress)) {
      if (this.connectedSmartWallet) return this.connectedSmartWallet;
      try {
        const info = await this.getSmartWalletByEOA(userAddress);
        if (info.smartWallet) return info.smartWallet as Address;
      } catch {
        // fall through
      }
      if (!deriveIfMissing) return null;
      throw new Error(
        "Predeployed smart wallet address is not available from the API yet. " +
          "Ensure the user has signed in so the pool can reserve their wallet.",
      );
    }

    try {
      const info = await this.getSmartWalletByEOA(userAddress);
      if (info.smartWallet) return info.smartWallet as Address;
    } catch {
      // no registered agent
    }

    if (!deriveIfMissing) return null;

    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    const ownerType = await getAccountType(
      userAddress as Address,
      chainConfig.publicClient,
    );
    if (ownerType === "Safe") {
      if (this.isConnectedUser(userAddress) && this.connectedSmartWallet) {
        return this.connectedSmartWallet;
      }
      try {
        if (this.httpClient.hasAuthToken()) {
          const me = await this.httpClient.get<{ smartWallet?: string | null }>(
            ENDPOINTS.USER_ME,
          );
          if (me?.smartWallet) return getAddress(me.smartWallet);
        }
      } catch {
        // SIWE or profile read may not be ready yet
      }
      return null;
    }

    return getDeterministicSafeAddress({
      safeOwnerAddress: userAddress as Address,
      chain: chainConfig.chain,
      publicClient: chainConfig.publicClient,
    });
  }

  /**
   * Resolve the Safe smart wallet for an EOA on a chain.
   *
   * @remarks
   * Predeployed pool wallets use a backend-assigned address; legacy wallets use
   * a deterministic CREATE2 address.
   *
   * @group Authentication and wallet
   *
   * @param userAddress - User's EOA address
   * @param chainId - Target chain ID
   * @returns Smart wallet address, deployment status, and on-chain ownership flag
   *
   * @throws If `userAddress` is missing or `chainId` is unsupported
   */
  async getSmartWalletAddress(
    userAddress: string,
    chainId: SupportedChainId,
  ): Promise<SmartWalletResponse> {
    // Validate inputs
    if (!userAddress) {
      throw new Error("User address is required");
    }

    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    const ownerType = await getAccountType(
      userAddress as Address,
      chainConfig.publicClient,
    );

    // Resolve the address (predeployed wallets are never derived locally).
    const safeAddress = await this.getSafeAddressFor(userAddress, chainId);
    if (!safeAddress) {
      if (ownerType === "Safe") {
        throw new Error("NESTED_CHILD_UNREGISTERED");
      }
      throw new Error("Smart wallet address is not available");
    }

    const isDeployed = await isSafeDeployed(
      safeAddress,
      chainConfig.publicClient,
    );

    const isOwner = isDeployed
      ? await isOwnableValidatorOwner(
          safeAddress,
          userAddress as Address,
          chainConfig.publicClient,
        )
      : false;

    return {
      address: safeAddress,
      isDeployed,
      isOwner,
    };
  }

  /**
   * Return nested-parent onboarding flags and the suggested next treasury step.
   *
   * @group Deposits and withdrawals
   *
   * @remarks Requires SIWE via {@link ZyfaiSDK.connectAccount}. Combines child
   * resolution ({@link ZyfaiSDK.getSmartWalletAddress}), account session
   * registration, per-chain safe-deploy readiness, and portfolio balances
   * ({@link ZyfaiSDK.getPortfolio}). Wallet connect remains integrator-side.
   *
   * `status.sessionActive` is scoped to `chainId`: the account may have
   * `hasActiveSessionKey` while another chain still needs {@link ZyfaiSDK.deploySafe}.
   * When the child is deployed but the session is inactive on the requested chain,
   * `status.suggestedStep` is `"deploy"` (call `deploySafe` again).
   *
   * `status.suggestedStep` is `"deploy"` when the owner is not a nested Safe, the
   * child is missing or not deployed, or the session is inactive; `"deposit"` when
   * the session is ready and there is no withdrawable balance; `"withdraw"` when
   * the child holds withdrawable funds. The `"ready"` type variant is reserved;
   * current logic does not return it.
   *
   * @param userAddress - Parent Safe address from {@link ZyfaiSDK.connectAccount}
   * @param chainId - Target chain (deployment and session are per chain)
   *
   * @returns Success wrapper with {@link NestedSafeOnboardingStatus} on `status`
   *
   * @throws When `userAddress` is empty, `chainId` is unsupported, or
   * `userAddress` does not match the authenticated wallet
   *
   * @see https://docs.zyf.ai/docs/sdk/nested-safe-deposit Nested Safe integration
   * @see https://docs.zyf.ai/docs/sdk/api/get-nested-safe-onboarding-status API reference
   *
   * @example
   * ```typescript
   * const parent = await sdk.connectAccount(provider, chainId);
   * const { status } = await sdk.getNestedSafeOnboardingStatus(parent, chainId);
   * if (status.suggestedStep === "deploy") {
   *   await sdk.deploySafe(parent, chainId);
   * }
   * ```
   */
  async getNestedSafeOnboardingStatus(
    userAddress: string,
    chainId: SupportedChainId,
  ): Promise<NestedSafeOnboardingStatusResponse> {
    if (!userAddress) {
      throw new Error("User address is required");
    }
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    await this.authenticateUser();
    this.assertConnectedUser(userAddress);

    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    const isNestedOwner =
      (await getAccountType(userAddress as Address, chainConfig.publicClient)) ===
      "Safe";

    let child: SmartWalletResponse | null = null;
    let childRegistered = false;
    let childDeployed = false;
    try {
      child = await this.getSmartWalletAddress(userAddress, chainId);
      childRegistered = true;
      childDeployed = child.isDeployed;
    } catch (error) {
      const message = (error as Error).message;
      if (message !== "NESTED_CHILD_UNREGISTERED") {
        throw error;
      }
    }

    let accountSessionRegistered = false;
    try {
      const details = await this.getUserDetails("USDC");
      accountSessionRegistered = Boolean(details.hasActiveSessionKey);
    } catch {
      // Login or profile fetch can fail before first deploy; treat as inactive.
    }

    let chainSessionReady = false;
    if (isNestedOwner && childDeployed) {
      try {
        chainSessionReady =
          await this.isNestedChainSessionPermissionsReady(chainId);
      } catch {
        // safe-deploy can fail before the child is fully registered; treat as inactive.
      }
    }

    const sessionActive = chainSessionReady && accountSessionRegistered;

    let hasPortfolioBalance = false;
    if (childRegistered) {
      try {
        const portfolio = await this.getPortfolio(userAddress);
        hasPortfolioBalance = portfolioHasWithdrawableBalance(
          portfolio.portfolio,
        );
      } catch {
        // Portfolio is optional for the deploy/register steps.
      }
    }

    const status = buildNestedSafeOnboardingStatus(
      {
        isNestedOwner,
        childRegistered,
        childDeployed,
        sessionActive:
          sessionActive && childDeployed && childRegistered,
        hasPortfolioBalance,
      },
      child,
    );

    return {
      success: true,
      userAddress,
      chainId,
      status,
    };
  }

  /**
   * Deploy Safe Smart Wallet for a user
   *
   * Not needed for a predeployed (pool) wallet: {@link ZyfaiSDK.sendDeposit} deploys the Safe and
   * enables the agent session on first deposit. Required for an owner that is not predeployed —
   * a contract owner such as a nested Safe, or a legacy self-deployed wallet — where `sendDeposit`
   * calls this method internally.
   *
   * @see {@link ZyfaiSDK.sendDeposit}
   *
   * @group Deposits and withdrawals
   *
   * @param userAddress - User's EOA address (the connected EOA, not the smart wallet address)
   * @param chainId - Target chain ID
   * @param strategy - Optional strategy selection: "conservative" (default), "aggressive" or "yieldmaxxing"
   * @param createSessionKey - For EOA owners, if true, creates a session key after deployment (default: false). Nested Safe owners always register the session after deploy.
   * @returns Deployment response with Safe address and transaction hash
   *
   * @example
   * ```typescript
   * // Preferred: sendDeposit handles onboarding for every owner type
   * const sent = await sdk.sendDeposit(userAddress, 8453, amount, "USDC");
   * await sdk.waitForDepositCredit(sent.registration.id, 8453);
   *
   * // Explicit: deploy with default conservative strategy
   * await sdk.deploySafe(userAddress, 8453);
   * ```
   */
  async deploySafe(
    userAddress: string,
    chainId: SupportedChainId,
    strategy?: Strategy,
    createSessionKey?: boolean,
  ): Promise<DeploySafeResponse> {
    try {
      // Validate inputs
      if (!userAddress) {
        throw new Error("User address is required");
      }

      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      // Ensure user is authenticated (required for safe-deploy endpoint)
      await this.authenticateUser();
      this.assertConnectedUser(userAddress);
      this.warnPredeployedOnboardingMethod("deploySafe");

      // Predeployed (pool) wallets are already deployed with the agent session
      // enabled by the pool. Never derive an address or send a deploy tx for
      // them - return the backend-assigned wallet as already deployed.
      if (this.isPredeployed && this.isConnectedUser(userAddress)) {
        const predeployedAddress = await this.getSafeAddressFor(
          userAddress,
          chainId,
        );
        if (!predeployedAddress) {
          throw new Error(
            "Predeployed smart wallet address is not available from the API yet. " +
              "Ensure the user has signed in so the pool can reserve their wallet.",
          );
        }
        try {
          await this.initializeUser(predeployedAddress, chainId);
        } catch (initError) {
          console.warn(
            "Failed to initialize user after Safe deployment:",
            (initError as Error).message,
          );
        }
        await this.updateUserProtocols(strategy);
        return {
          success: true,
          safeAddress: predeployedAddress,
          txHash: "0x0",
          status: "deployed",
          sessionKeyCreated: true,
        };
      }

      const walletClient = this.getWalletClient(chainId);
      const chainConfig = getChainConfig(chainId, this.rpcUrls);
      const ownerAccountType = await getAccountType(
        userAddress as Address,
        chainConfig.publicClient,
      );
      const nestedSafeOwner = ownerAccountType === "Safe";
      const registerSession = nestedSafeOwner || Boolean(createSessionKey);

      // Nested children are assigned by safe-deploy, not the local CREATE2
      // address. Prefer the registered wallet so a second deploySafe is a no-op.
      const safeAddress = await this.getSafeAddressFor(userAddress, chainId);
      if (!safeAddress && !nestedSafeOwner) {
        throw new Error(
          ownerAccountType === "EOA"
            ? "For nested deploy, connect WalletConnect as the parent Safe contract address, not the owner EOA."
            : "Smart wallet address is not available",
        );
      }

      const alreadyDeployed = safeAddress
        ? await isSafeDeployed(safeAddress, chainConfig.publicClient)
        : false;

      // Verify that userAddress is an EOA (only if not already deployed to save RPC calls)
      // if (!alreadyDeployed) {
      //   const accountType = await getAccountType(
      //     userAddress as Address,
      //     chainConfig.publicClient
      //   );

      //   if (accountType !== "EOA") {
      //     throw new Error(
      //       `Address ${userAddress} is not an EOA. Only EOA addresses can deploy Safe smart wallets.`
      //     );
      //   }
      // }

      // If already deployed, sign any remaining emissary and v1 enable userOp,
      // then patch protocols and the session key.
      if (alreadyDeployed && safeAddress) {
        let enableTxHash = "0x0";
        if (!this.isPredeployed) {
          const enabled = await deploySafeAccount({
            owner: walletClient,
            safeOwnerAddress: userAddress as Address,
            chain: chainConfig.chain,
            publicClient: chainConfig.publicClient,
            chainId,
            httpClient: this.httpClient,
            strategy: strategy ? toInternalStrategy(strategy) : "safe_strategy",
            childSafeAddress: safeAddress,
          });
          enableTxHash = enabled.txHash || "0x0";
        }
        await this.updateUserProtocols(strategy);

        let sessionKeyCreated = false;
        if (registerSession) {
          try {
            await this.createSessionKey(userAddress, chainId);
            sessionKeyCreated = true;
          } catch (sessionKeyError) {
            console.warn(
              "Failed to create session key:",
              (sessionKeyError as Error).message,
            );
          }
        }
        return {
          success: true,
          safeAddress,
          txHash: enableTxHash,
          status: "deployed",
          sessionKeyCreated,
        };
      }

      const internalStrategy = strategy
        ? toInternalStrategy(strategy)
        : "safe_strategy";

      const deploymentResult = await deploySafeAccount({
        owner: walletClient,
        safeOwnerAddress: userAddress as Address,
        chain: chainConfig.chain,
        publicClient: chainConfig.publicClient,
        chainId,
        httpClient: this.httpClient,
        strategy: internalStrategy,
        childSafeAddress: safeAddress ?? undefined,
      });

      // Reset session key status since deploying a new Safe invalidates
      // any previously active session key on the backend
      this.hasActiveSessionKey = false;

      // Initialize user after Safe deployment
      try {
        await this.initializeUser(deploymentResult.safeAddress, chainId);
      } catch (initError) {
        // Log the error but don't fail deployment
        console.warn(
          "Failed to initialize user after Safe deployment:",
          (initError as Error).message,
        );
      }

      if (nestedSafeOwner) {
        await this.registerNestedChildProfile(
          deploymentResult.safeAddress,
          chainId,
          strategy,
        );
      }

      await this.updateUserProtocols(strategy);

      // The install userOp runs before smartWallet is stored, so the enable calls
      // cannot be built yet. A second owner-signed userOp enables the emissary
      // session and the v1 permission.
      if (!this.isPredeployed && !nestedSafeOwner) {
        await deploySafeAccount({
          owner: walletClient,
          safeOwnerAddress: userAddress as Address,
          chain: chainConfig.chain,
          publicClient: chainConfig.publicClient,
          chainId,
          httpClient: this.httpClient,
          strategy: internalStrategy,
          childSafeAddress: deploymentResult.safeAddress,
        });
      }

      let sessionKeyCreated = false;
      if (registerSession) {
        try {
          await this.createSessionKey(userAddress, chainId);
          sessionKeyCreated = true;
        } catch (sessionKeyError) {
          console.warn(
            "Failed to create session key after Safe deployment:",
            (sessionKeyError as Error).message,
          );
        }
      }

      return {
        success: true,
        safeAddress: deploymentResult.safeAddress,
        txHash: deploymentResult.txHash || "0x0",
        status: "deployed",
        sessionKeyCreated,
      };
    } catch (error) {
      console.error("Safe deployment failed:", error);
      throw new Error(`Safe deployment failed: ${(error as Error).message}`);
    }
  }

  /**
   * Create session key with auto-fetched configuration from Zyfai API
   * This is the simplified method that automatically fetches session configuration
   *
   * Not needed for a predeployed (pool) wallet: its agent session is already enabled on-chain and
   * {@link ZyfaiSDK.sendDeposit} records it after the first deposit. Required for an owner that is
   * not predeployed — a contract owner such as a nested Safe, or a legacy self-deployed wallet —
   * where `sendDeposit` calls this method internally.
   *
   * @see {@link ZyfaiSDK.sendDeposit}
   *
   * @group Deposits and withdrawals
   *
   * @param userAddress - User's EOA or Safe address
   * @param chainId - Target chain ID
   * @returns Session key response with signature and nonces
   *
   * @example
   * ```typescript
   * // Preferred: sendDeposit handles session onboarding for every owner type
   * const sent = await sdk.sendDeposit(userAddress, 8453, amount, "USDC");
   * await sdk.waitForDepositCredit(sent.registration.id, 8453);
   *
   * // Explicit:
   * const result = await sdk.createSessionKey(userAddress, 8453);
   * ```
   */
  async createSessionKey(
    userAddress: string,
    chainId: SupportedChainId,
  ): Promise<SessionKeyResponse> {
    try {
      // Authenticate to ensure user exists and JWT token is available
      // This also stores the userId and hasActiveSessionKey from the login response
      await this.authenticateUser();
      this.assertConnectedUser(userAddress);
      this.warnPredeployedOnboardingMethod("createSessionKey");

      // Get userId from authentication (stored during login)
      if (!this.authenticatedUserId) {
        throw new Error(
          "User ID not available. Please ensure authentication completed successfully.",
        );
      }

      // Predeployed (pool) wallets already have the agent session enabled
      // on-chain by the pool at deploy time. Never prompt the user to sign a
      // session key - the backend records it after the first deposit.
      if (this.isPredeployed) {
        return {
          success: true,
          userId: this.authenticatedUserId,
          message:
            "Predeployed wallet: agent session is managed by the backend",
          alreadyActive: true,
        };
      }

      // Contract-owner permissions are chain-specific. Do not short circuit
      // based on an account-level flag or fetch the legacy EOA configuration.
      const nestedChain = getChainConfig(chainId, this.rpcUrls);
      if (await getAccountType(userAddress as Address, nestedChain.publicClient) === "Safe") {
        await assertParentSafeDeployedOnChain(userAddress as Address, nestedChain.publicClient, chainId);
        return this.registerNestedIntentSessionKey(userAddress, chainId);
      }

      // Check if user already has an active session key (from login response)
      // This avoids unnecessary signing and API calls
      if (this.hasActiveSessionKey) {
        return {
          success: true,
          userId: this.authenticatedUserId,
          message: "Session key already exists and is active",
          alreadyActive: true,
        };
      }

      // Fetch personalized session configuration (requires SIWE auth)
      const sessionConfigResponse = await this.httpClient.get<any>(
        ENDPOINTS.SESSION_KEYS_CONFIG,
      );

      // Handle both array format and wrapped object format
      const sessionConfig = Array.isArray(sessionConfigResponse)
        ? sessionConfigResponse
        : sessionConfigResponse.sessions;

      if (!sessionConfig || sessionConfig.length === 0) {
        throw new Error("No session configuration available from API");
      }

      // Parse the session config (convert chainId to BigInt)
      const sessions: Session[] = sessionConfig.map((session: any) => ({
        ...session,
        chainId: BigInt(session.chainId),
      }));

      // Detect permitGenericPolicy by checking for DEFAULT action target
      // This matches the frontend logic exactly (rhinestone.utils.ts lines 468-474)
      const DEFAULT_ACTION_TARGET =
        "0x0000000000000000000000000000000000000001";
      const DEFAULT_ACTION_SELECTOR = "0x00000001";

      const permitGenericPolicy = sessionConfig.some((session: any) =>
        session.actions?.some(
          (action: any) =>
            action.actionTarget === DEFAULT_ACTION_TARGET &&
            action.actionTargetSelector === DEFAULT_ACTION_SELECTOR,
        ),
      );

      // Determine account type for ignoreSecurityAttestations
      const chainConfig = getChainConfig(chainId, this.rpcUrls);
      const accountType = await getAccountType(
        userAddress as Address,
        chainConfig.publicClient,
      );

      if (accountType !== "EOA") {
        throw new Error("Unable to establish EOA session account type");
      }

      const signingParams: SigningParams = {
        permitGenericPolicy,
        ignoreSecurityAttestations: false,
      };

      // Sign the session key with derived signing params
      const signatureResult = await this.signSessionKey(
        userAddress,
        chainId,
        sessions,
        signingParams,
      );

      // Ensure signature is available (should always be from signSessionKey)
      if (!signatureResult.signature) {
        throw new Error("Failed to obtain session key signature");
      }

      const signer = sessions[0].sessionValidator as Address;
      // Register the session key on the backend so it becomes active immediately
      const activation = await this.activateSessionKey(
        signer as Address,
        signatureResult.signature,
        signatureResult.sessionNonces,
      );

      // Update local state to reflect the new session key
      this.hasActiveSessionKey = true;

      return {
        ...signatureResult,
        userId: this.authenticatedUserId,
        sessionActivation: activation,
      };
    } catch (error) {
      throw new Error(
        `Failed to create session key: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Internal method to sign session key for an EOA owner.
   * Nested Safe owners register through {@link registerNestedIntentSessionKey}.
   * @private
   */
  private async signSessionKey(
    userAddress: string,
    chainId: SupportedChainId,
    sessions: Session[],
    signingParams?: SigningParams,
  ): Promise<SessionKeyResponse> {
    try {
      // Validate inputs
      if (!userAddress) {
        throw new Error("User address is required");
      }

      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      if (!sessions || sessions.length === 0) {
        throw new Error("At least one session configuration is required");
      }

      const walletClient = this.getWalletClient();
      const chainConfig = getChainConfig(chainId, this.rpcUrls);
      await this.hydrateSessionWallet();
      const childSafeAddress = await this.getSafeAddressFor(
        userAddress,
        chainId,
      );
      if (!childSafeAddress) {
        throw new Error("Child smart wallet address is not available");
      }

      // Get unique chain IDs from sessions and create public clients for each
      const sessionChainIds = [
        ...new Set(sessions.map((s) => Number(s.chainId))),
      ] as SupportedChainId[];
      const allPublicClients = sessionChainIds
        .filter(isSupportedChain)
        .map((id) => getChainConfig(id, this.rpcUrls).publicClient);

      // Sign the session key
      const { signature, sessionNonces } = await signSessionKey(
        {
          owner: walletClient,
          safeOwnerAddress: userAddress as Address,
          childSafeAddress: childSafeAddress as Address,
          chain: chainConfig.chain,
          publicClient: chainConfig.publicClient,
        },
        sessions,
        allPublicClients,
        signingParams,
      );

      return {
        success: true,
        signature,
        sessionNonces,
      };
    } catch (error) {
      throw new Error(
        `Failed to sign session key: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Patch the user's protocol selection on USDC, WETH, and EURC across all
   * supported chains (EURC limited to Mainnet/Base). Mirrors the front-end
   * customization flow:
   * 1. Merge existing chains from `getUserDetails` with the target chains
   *    (never overwrite already-configured chains).
   * 2. Filter protocols by strategy, chain and asset support.
   * 3. Drop protocols that don't have any pools available for the
   *    asset/chain/strategy combo.
   * 4. Persist via `updateUserProfile` (writes `assetTypeSettings`).
   *
   * Called from `deploySafe` after every path, and from `sendDeposit` on
   * the account's first deposit (when USDC chains are still empty).
   *
   * @internal
   */
  private async updateUserProtocols(
    strategy?: Strategy,
    options?: { strict?: boolean },
  ): Promise<void> {
    const strict = options?.strict ?? false;
    const assetErrors: string[] = [];

    try {
      const allProtocols = await this.httpClient.get<any[]>(
        ENDPOINTS.PROTOCOLS(),
      );

      for (const asset of getManagedAssets()) {
        try {
          // Each asset is only patched on the chains it actually exists on
          // (EURC skips Arbitrum, NVDAc is Base-only, WBTC skips Base).
          await this.updateUserProtocolsForAsset(
            asset,
            getAssetChainIds(asset),
            strategy,
            allProtocols,
          );
        } catch (assetError) {
          const message = (assetError as Error).message;
          if (strict) {
            assetErrors.push(`${asset}: ${message}`);
          } else {
            console.warn(`Failed to update ${asset} protocols: ${message}`);
          }
        }
      }

      if (strict && assetErrors.length > 0) {
        throw new Error(
          `Failed to configure user protocols for first deposit: ${assetErrors.join(
            "; ",
          )}`,
        );
      }
    } catch (error) {
      if (strict) {
        throw error;
      }
      console.warn(
        `Failed to update user protocols: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Compute and persist the protocol selection for a single asset.
   * @internal
   */
  private async updateUserProtocolsForAsset(
    asset: SupportedAsset,
    chains: SupportedChainId[],
    strategy: Strategy | undefined,
    allProtocols: any[],
  ): Promise<UpdateUserProfileResponse> {
    const userDetails = await this.getUserDetails(asset);

    // Merge existing chains with the target chains — never overwrite.
    const existingChains = userDetails.chains ?? [];
    const effectiveChains = Array.from(
      new Set<number>([...existingChains, ...chains]),
    );

    // Explicit strategy wins; otherwise keep the user's current strategy for
    // this asset, defaulting to conservative for fresh accounts.
    const publicStrategy: Strategy =
      strategy ??
      (isValidPublicStrategy(userDetails.strategy ?? "")
        ? (userDetails.strategy as Strategy)
        : "conservative");
    const internalStrategy = toInternalStrategy(publicStrategy);

    const matching = getMatchingProtocolIds(
      allProtocols,
      internalStrategy,
      effectiveChains,
      asset,
    );

    const withPools = await this.filterProtocolIdsWithPools(
      matching,
      effectiveChains,
      asset,
      internalStrategy,
    );

    const mandateChainId =
      chains.find((c) => !existingChains.includes(c)) ?? chains[0];

    const autoSelectNewVaults = shouldDefaultAutoSelectNewVaults({
      requestedStrategy: strategy,
      hasChains: existingChains.length > 0,
      hasProtocols: (userDetails.protocols?.length ?? 0) > 0,
    });

    return await this.persistDiscoveredAssetProfile(
      asset,
      effectiveChains as SupportedChainId[],
      withPools,
      strategy,
      mandateChainId,
      existingChains,
      autoSelectNewVaults,
    );
  }

  /**
   * Persist protocol discovery for one asset (user PATCH or agent deposit-setup).
   * @internal
   */
  private async persistDiscoveredAssetProfile(
    asset: SupportedAsset,
    effectiveChains: SupportedChainId[],
    withPools: string[],
    strategy?: Strategy,
    agentDepositChainId?: SupportedChainId,
    existingChains: number[] = [],
    autoSelectNewVaults = false,
  ): Promise<UpdateUserProfileResponse> {
    const internalAsset = convertAssetInternally(asset);
    const assetSettings: Record<string, unknown> = {
      chains: effectiveChains,
      protocols: withPools,
    };
    if (strategy !== undefined) {
      assetSettings.rebalanceStrategy = toInternalStrategy(strategy);
    }
    if (autoSelectNewVaults) {
      assetSettings.autoSelectProtocols = true;
    }

    const configureProfile = () =>
      this.updateUserProfile({
        asset,
        protocols: withPools,
        chains: effectiveChains,
        ...(strategy !== undefined && { strategy }),
        ...(autoSelectNewVaults && { autoSelectProtocols: true }),
      });

    if (this.sessionChannel === "agent") {
      const chainId =
        agentDepositChainId ??
        effectiveChains[effectiveChains.length - 1] ??
        effectiveChains[0];

      if (existingChains.includes(chainId)) {
        return await configureProfile();
      }

      const setupResult = await this.httpClient.post<{ applied: boolean }>(
        ENDPOINTS.AGENT_DEPOSIT_SETUP,
        {
          asset,
          chainId,
          strategy,
          assetTypeSettings: {
            [internalAsset]: assetSettings,
          },
        },
      );
      if (!setupResult.applied) {
        throw new Error(
          `Agent deposit setup did not apply for ${asset} on chain ${chainId}.`,
        );
      }
      return await this.getUserDetails(asset);
    }

    return await configureProfile();
  }

  /**
   * Switch one asset to a strategy and select the protocols that go with it.
   *
   * `updateUserProfile` stores a strategy but does not compute a protocol
   * list, so on its own it leaves the asset with nothing to deploy into. This
   * method does both in one call: it resolves the protocols that support the
   * asset on the requested chains under the requested strategy, drops those
   * with no pool available, and persists strategy, chains and protocols
   * together.
   *
   * Mostly needed for assets that are not set up by the account's first
   * deposit, or to change an existing account's strategy — `sendDeposit`
   * ignores its `strategy` argument after the first deposit.
   *
   * @param params.asset - Asset to configure
   * @param params.strategy - Strategy to apply; defaults to the one already
   *   stored for this asset (`"conservative"` on a fresh account), which lets
   *   you recompute a protocol list without changing the strategy. Passing a
   *   strategy also opts the asset into vaults added later. Omitting it does
   *   not change that opt-in.
   * @param params.chains - Chains to enable. Defaults to every chain the asset
   *   exists on. **Additive**: chains already enabled are kept, so this cannot
   *   be used to disable one.
   * @group Portfolio and execution
   *
   * @returns The updated profile for that asset
   *
   * @example
   * ```typescript
   * // NVDAc only lives in async protocols, so it needs "yieldmaxxing".
   * // Chains default to Base, the only chain it exists on.
   * const profile = await sdk.setAssetStrategy({
   *   asset: "NVDAc",
   *   strategy: "yieldmaxxing",
   * });
   * console.log(profile.protocols); // Ipor + Superform
   * ```
   */
  async setAssetStrategy(params: {
    asset: SupportedAsset;
    strategy?: Strategy;
    chains?: SupportedChainId[];
  }): Promise<UpdateUserProfileResponse> {
    const { asset, strategy, chains } = params;
    try {
      if (strategy !== undefined && !isValidPublicStrategy(strategy)) {
        throw new Error(
          `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
        );
      }

      const supported = getAssetChainIds(asset);
      if (supported.length === 0) {
        throw new Error(`Unsupported asset: ${asset}.`);
      }

      const targetChains = chains ?? supported;
      const unsupported = targetChains.filter((c) => !supported.includes(c));
      if (unsupported.length > 0) {
        throw new Error(
          `${asset} is not available on chain ${unsupported.join(
            ", ",
          )}. Supported chains: ${supported.join(", ")}.`,
        );
      }

      const allProtocols = await this.httpClient.get<any[]>(
        ENDPOINTS.PROTOCOLS(),
      );

      return await this.updateUserProtocolsForAsset(
        asset,
        targetChains,
        strategy,
        allProtocols,
      );
    } catch (error) {
      throw new Error(
        `Failed to set ${asset} strategy: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Apply a strategy and auto-select matching protocols for one or all managed
   * assets ({@link getManagedAssets}). Prefer this over
   * {@link updateUserProfile} when changing strategy so protocols stay aligned
   * with the tier (including `yieldmaxxing` async venues). The chosen strategy
   * also opts those assets into vaults added later.
   *
   * @group Portfolio and execution
   */
  async setStrategyWithProtocols(params: {
    strategy: Strategy;
    asset?: SupportedAsset;
    chains?: SupportedChainId[];
  }): Promise<UpdateUserProfileResponse[]> {
    const { strategy, asset, chains } = params;

    if (!isValidPublicStrategy(strategy)) {
      throw new Error(
        `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
      );
    }

    const assets = asset ? [asset] : getManagedAssets();
    if (assets.length === 0) {
      throw new Error("No managed assets available to configure.");
    }

    const plannedUpdates: {
      targetAsset: SupportedAsset;
      targetChains: SupportedChainId[];
    }[] = [];
    const validationErrors: string[] = [];

    for (const targetAsset of assets) {
      const supported = getAssetChainIds(targetAsset);
      if (supported.length === 0) {
        validationErrors.push(`${targetAsset}: Unsupported asset: ${targetAsset}.`);
        continue;
      }

      const targetChains = chains ?? supported;
      const unsupported = targetChains.filter((c) => !supported.includes(c));
      if (unsupported.length > 0) {
        validationErrors.push(
          `${targetAsset}: ${targetAsset} is not available on chain ${unsupported.join(
            ", ",
          )}. Supported chains: ${supported.join(", ")}.`,
        );
        continue;
      }

      plannedUpdates.push({ targetAsset, targetChains });
    }

    if (validationErrors.length > 0) {
      throw new Error(
        `Failed to set strategy with protocols: ${validationErrors.join("; ")}`,
      );
    }

    const allProtocols = await this.httpClient.get<any[]>(
      ENDPOINTS.PROTOCOLS(),
    );

    const results: UpdateUserProfileResponse[] = [];
    const errors: string[] = [];

    for (const { targetAsset, targetChains } of plannedUpdates) {
      try {
        const profile = await this.updateUserProtocolsForAsset(
          targetAsset,
          targetChains,
          strategy,
          allProtocols,
        );
        results.push(profile);
      } catch (error) {
        errors.push(
          `${targetAsset}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (errors.length > 0) {
      throw new Error(
        `Failed to set strategy with protocols: ${errors.join("; ")}`,
      );
    }

    return results;
  }

  /**
   * Drop protocols that have no pools on any of the selected chains for the
   * requested asset. The /customization/pools endpoint filters server-side on
   * the strategy, and each tier is a superset of the previous one, so the
   * caller's strategy must be passed through — asking for `degen_strategy`
   * returns an empty pool set for async-only assets.
   * @internal
   */
  private async filterProtocolIdsWithPools(
    protocolIds: string[],
    chains: number[],
    asset: SupportedAsset,
    internalStrategy: InternalStrategy = "degen_strategy",
  ): Promise<string[]> {
    if (protocolIds.length === 0) return [];

    const results = await Promise.allSettled(
      protocolIds.map(async (id) => {
        const poolsData = await this.httpClient.get<any>(
          ENDPOINTS.CUSTOMIZATION_POOLS(id, internalStrategy),
        );
        return { id, hasPool: hasMatchingPool(poolsData, chains, asset) };
      }),
    );

    return results.flatMap((r) =>
      r.status === "fulfilled" && r.value.hasPool ? [r.value.id] : [],
    );
  }

  /**
   * Activate session key via Zyfai API
   */
  private async activateSessionKey(
    signer: Address,
    signature: Hex,
    sessionNonces?: bigint[],
  ): Promise<AddSessionKeyResponse> {
    const nonces = this.normalizeSessionNonces(sessionNonces);

    const payload: AddSessionKeyRequest = {
      signer,
      hash: signature,
      nonces,
    };

    return await this.httpClient.post<AddSessionKeyResponse>(
      ENDPOINTS.SESSION_KEYS_ADD,
      payload,
    );
  }

  /**
   * Convert session nonces from bigint[] to number[]
   */
  private normalizeSessionNonces(sessionNonces?: bigint[]): number[] {
    if (!sessionNonces || sessionNonces.length === 0) {
      throw new Error(
        "Session nonces missing from signature result. Cannot register session key.",
      );
    }

    return sessionNonces.map((nonce) => {
      const value = Number(nonce);

      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Invalid session nonce value: ${nonce.toString()}`);
      }

      return value;
    });
  }

  /**
   * Deploy the connected predeployed (pool) wallet on one or more chains.
   *
   * A pool wallet is only deployed on the chains it has been onboarded to (see
   * the `chains` array from getSmartWalletByEOA); every other supported chain is
   * counterfactual until deployed here. The backend deploys + rotates the same
   * address on each chain in parallel (sponsored, no user signature) and only
   * resolves once all requested chains have landed on-chain. Idempotent — chains
   * already deployed are a no-op.
   *
   * Optional for deposits: `sendDeposit` no longer pre-deploys the target chain — the ERC20
   * transfer lands on the counterfactual address and the backend deploys + hands over on first
   * deposit (report-deposit). Use this only to pre-provision chains ahead of time.
   *
   * @group Deposits and withdrawals
   *
   * @param chainIds - Chain IDs to deploy the wallet on (e.g. `[1, 42161]`)
   * @returns Deployment summary from the execution API
   *
   * @throws If `chainIds` is empty or contains an unsupported chain
   *
   * @remarks
   * Requires {@link ZyfaiSDK.connectAccount} (SIWE). Optional ahead of deposits;
   * {@link ZyfaiSDK.sendDeposit} can deploy on first deposit for predeployed wallets.
   */
  async deployOnChains(chainIds: SupportedChainId[]): Promise<{
    success: boolean;
    safeAddress: string;
    chains: number[];
    status: string;
  }> {
    if (!chainIds?.length) {
      throw new Error("At least one chainId is required");
    }
    for (const c of chainIds) {
      if (!isSupportedChain(c)) throw new Error(`Unsupported chain ID: ${c}`);
    }
    await this.authenticateUser();
    return this.httpClient.post(ENDPOINTS.DEPLOY_CHAINS, { chainIds });
  }

  /**
   * Deposit a collateral token the wallet already holds into the Safe.
   *
   * @remarks
   * Use this when the connected wallet holds the strategy collateral on the
   * deposit chain. {@link ZyfaiSDK.sendDeposit} calls this automatically in
   * that case. A different token uses {@link ZyfaiSDK.sendSwapDeposit}.
   *
   * Eligible first deposits sign an ERC-2612 permit and the backend sponsors and
   * registers the pull. Other direct deposits confirm an ERC-20 transfer and
   * call {@link ZyfaiSDK.logDeposit}.
   * Requires {@link ZyfaiSDK.connectAccount}. Pass the **EOA** as `userAddress`.
   *
   * @group Deposits and withdrawals
   *
   * @param userAddress - Owner EOA (not the Safe)
   * @param chainId - Chain for the transfer
   * @param amount - Amount in least units (string integer)
   * @param asset - Collateral symbol (`USDC`, `WETH`, `EURC`, `USDT`, `PYUSD`, `NVDAc`, `WBTC`)
   * @param strategy - Optional first-deposit {@link Strategy}
   * @returns Transfer receipt and deposit registration
   *
   * @throws If validation fails, the minimum portfolio is not met, the Safe is unavailable, or transfer/register fails
   *
   * @see {@link ZyfaiSDK.sendDeposit}
   *
   * @example
   * ```typescript
   * await sdk.connectAccount(provider);
   * const sent = await sdk.sendDirectDeposit(eoa, 8453, "10000000", "USDC", "conservative");
   * await sdk.waitForDepositPosition(sent.registration.id, 8453);
   * ```
   */
  async sendDirectDeposit(
    userAddress: string,
    chainId: SupportedChainId,
    amount: string,
    asset: string,
    strategy?: Strategy,
    onSafeProposal?: (reference: NestedSafeDepositReference) => void | Promise<void>,
  ): Promise<DepositResponse> {
    return this.sendCollateralDeposit(userAddress, chainId, amount, asset, strategy, true, onSafeProposal);
  }

  private async sendCollateralDeposit(
    userAddress: string,
    chainId: SupportedChainId,
    amount: string,
    asset: string,
    strategy: Strategy | undefined,
    allowPermit: boolean,
    onSafeProposal?: (reference: NestedSafeDepositReference) => void | Promise<void>,
  ): Promise<DepositResponse> {
    try {
      if (!userAddress) {
        throw new Error("User address is required");
      }

      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
        throw new Error("Valid amount is required");
      }

      if (!asset) {
        throw new Error(
          "Asset is required (USDC, WETH, EURC, USDT, PYUSD, NVDAc, or WBTC)",
        );
      }

      if (strategy !== undefined && !isValidPublicStrategy(strategy)) {
        throw new Error(
          `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
        );
      }

      const assetSymbol = resolveAssetSymbol(asset);
      const assetConfig = ASSET_CONFIGS[assetSymbol];

      const assetChains = getAssetChainIds(assetSymbol);
      if (!assetChains.includes(chainId)) {
        throw new Error(
          `${assetSymbol} is not available on chain ${chainId}. Supported chains: ${assetChains.join(
            ", ",
          )}.`,
        );
      }

      const skipMinPortfolio =
        this.bypassMinPortfolio ||
        isMainnetMinPortfolioExempt(chainId, userAddress);
      let minRequired = skipMinPortfolio
        ? undefined
        : MIN_PORTFOLIO_BALANCE[chainId]?.[assetSymbol];
      const minUsd = skipMinPortfolio
        ? undefined
        : MIN_PORTFOLIO_USD[chainId]?.[assetSymbol];
      const token = getDefaultTokenAddress(chainId, assetSymbol);
      const walletClient = this.getWalletClient();
      const chainConfig = getChainConfig(chainId, this.rpcUrls);

      if (minUsd !== undefined) {
        const [, priceResponse] = await Promise.all([
          this.authenticateUser(),
          this.httpClient.dataGet<TokenPriceResponse>(
            DATA_ENDPOINTS.TOKEN_PRICE(assetConfig.priceTokenSymbol),
          ),
        ]);
        minRequired = usdToTokenUnits(
          minUsd,
          parseTokenUsdPrice(priceResponse),
          assetConfig.decimals,
        );
      } else {
        await this.authenticateUser();
      }

      this.assertConnectedUser(userAddress);
      if (!this.signer && walletClient.chain?.id !== chainId) {
        throw new Error("Switch the connected wallet to the deposit chain and reconnect");
      }

      // Get Safe address (predeployed wallets use the backend-assigned
      // address; they are never derived from the EOA).
      await this.hydrateSessionWallet();
      let safeAddress = await this.getSafeAddressFor(userAddress, chainId);
      const amountBigInt = BigInt(amount);

      const ownerType = await getAccountType(
        userAddress as Address,
        chainConfig.publicClient,
      );
      if (ownerType !== "EOA" && ownerType !== "Safe") {
        // Either a contract that is not a Safe, or the code read failed. Both
        // leave the routing undecided, and falling through would send the
        // transfer down the EOA path.
        throw new Error(
          `Could not resolve the account type of ${userAddress} on chain ${chainId}: ` +
            `it is neither an EOA nor a Safe, or the RPC read failed. No deposit was sent.`,
        );
      }

      // A fresh contract owner has no deterministic child address. The execution
      // API assigns it during deployment; never attempt a transfer before that.
      let nestedOnboarded = false;
      if (!safeAddress && ownerType === "Safe" && !this.isPredeployed) {
        await this.ensureNestedOwnerReadyForDeposit(userAddress, chainId, strategy);
        safeAddress = await this.getSafeAddressFor(userAddress, chainId);
        nestedOnboarded = true;
      }
      if (!safeAddress) {
        throw new Error("Smart wallet address is not available");
      }

      const [isDeployed, currentSafeBalance] = await Promise.all([
        isSafeDeployed(safeAddress, chainConfig.publicClient),
        minRequired !== undefined
          ? (chainConfig.publicClient.readContract({
              address: token as Address,
              abi: ERC20_ABI,
              functionName: "balanceOf",
              args: [safeAddress],
            }) as Promise<bigint>)
          : Promise.resolve(undefined),
        this.prepareFirstDeposit(strategy),
      ]).then(([deployed, balance]) => [deployed, balance] as const);

      if (!isDeployed) {
        if (ownerType === "Safe" && !this.isPredeployed && !nestedOnboarded) {
          await assertParentSafeDeployedOnChain(
            userAddress as Address,
            chainConfig.publicClient,
            chainId,
          );
          await this.ensureNestedOwnerReadyForDeposit(
            userAddress,
            chainId,
            strategy,
          );
        } else if (!(this.isPredeployed && this.isConnectedUser(userAddress))) {
          throw new Error(
            `Safe not available for ${userAddress} on chain ${chainId}.`,
          );
        }
      }

      // Enforce minimum total portfolio balance only when a threshold is
      // configured for this (chainId, asset) pair. No config = no check.
      if (
        minRequired !== undefined &&
        isMainnetMinPortfolioExempt(chainId, userAddress, safeAddress)
      ) {
        minRequired = undefined;
      }
      if (minRequired !== undefined) {
        const safeBalance = currentSafeBalance!;
        const totalAfterDeposit = safeBalance + amountBigInt;
        if (totalAfterDeposit < minRequired) {
          const minLabel = formatMinPortfolioLabel(
            minRequired,
            assetConfig.decimals,
            assetSymbol,
          );
          throw new Error(
            `Minimum portfolio balance not met on chain ${chainId}. ` +
              `Total portfolio must be at least ${minLabel}. ` +
              `Current Safe balance: ${safeBalance.toString()}, ` +
              `deposit amount: ${amountBigInt.toString()}, ` +
              `total after deposit: ${totalAfterDeposit.toString()} ` +
              `(raw units, ${assetConfig.decimals} decimals).`,
          );
        }
      }

      if (ownerType === "Safe" && isDeployed && !nestedOnboarded) {
        await assertParentSafeDeployedOnChain(
          userAddress as Address,
          chainConfig.publicClient,
          chainId,
        );
        await this.ensureNestedOwnerReadyForDeposit(
          userAddress,
          chainId,
          strategy,
        );
      }

      if (allowPermit && this.isPredeployed && this.isConnectedUser(userAddress)) {
        const sponsored = await this.sendFirstPermitDeposit({
          owner: getAddress(userAddress),
          safe: safeAddress,
          chainId,
          token: getAddress(token),
          amount: amountBigInt,
        });
        if (sponsored) return sponsored;
      }

      if (ownerType === "Safe") {
        // A new deposit is always a new proposal. Never infer identity from amount.
        const proposed = await walletClient.writeContract({
          address: token as Address,
          abi: erc20TransferWriteAbi(assetSymbol),
          functionName: "transfer",
          args: [safeAddress, amountBigInt],
          chain: chainConfig.chain,
          account: walletClient.account!,
        });
        const reference: NestedSafeDepositReference = {
          userAddress: getAddress(userAddress as Address),
          chainId,
          amount,
          asset: assetSymbol,
          childSafe: safeAddress,
          proposalHash: proposed,
        };
        try {
          await onSafeProposal?.(reference);
        } catch (error) {
          throw new Error(`Safe proposal ${proposed} was submitted; persist its reference and resumeNestedSafeDeposit instead of sending again: ${thrownMessage(error)}`);
        }
        const executedHash = await waitForExactSafeDepositExecution({
          parentSafe: reference.userAddress,
          childSafe: safeAddress,
          chainId,
          tokenAddress: token as Address,
          amount: amountBigInt,
          proposalHash: proposed,
          publicClient: chainConfig.publicClient,
        });

        const registration = await this.registerDeposit(
          chainId,
          executedHash,
          amount,
          token,
        );

        return {
          success: true,
          txHash: executedHash,
          smartWallet: safeAddress,
          amount: amountBigInt.toString(),
          route: "direct",
          registration,
        };
      }

      const txHash = await walletClient.writeContract({
        address: token as Address,
        abi: erc20TransferWriteAbi(assetSymbol),
        functionName: "transfer",
        args: [safeAddress, amountBigInt],
        chain: chainConfig.chain,
        account: walletClient.account!,
      });

      const receipt = await chainConfig.publicClient.waitForTransactionReceipt({
        hash: txHash,
      });

      if (receipt.status !== "success") {
        throw new Error("Deposit transaction failed");
      }

      const registration = await this.registerDeposit(
        chainId,
        txHash,
        amount,
        token,
      );

      return {
        success: true,
        txHash,
        smartWallet: safeAddress,
        amount: amountBigInt.toString(),
        route: "direct",
        registration,
      };
    } catch (error) {
      throw new Error(`Deposit failed: ${(error as Error).message}`);
    }
  }

  /**
   * Read the current first-deposit permit intent after a pending or interrupted deposit.
   *
   * @remarks
   * Uses the execution API and the SIWE session from {@link ZyfaiSDK.connectAccount}.
   * A registered intent provides the deposit id for {@link ZyfaiSDK.getDepositStatus}.
   *
   * @group Deposits and withdrawals
   *
   * @param userAddress - Authenticated EOA
   * @returns The latest permit intent, or null when no intent exists
   * @throws If the address differs from the authenticated EOA or the request fails
   *
   * @example
   * ```typescript
   * const intent = await sdk.getFirstPermitDepositStatus(eoa);
   * if (intent?.depositId) await sdk.waitForDepositCredit(intent.depositId, intent.chainId);
   * ```
   */
  async getFirstPermitDepositStatus(
    userAddress: string,
  ): Promise<FirstPermitDepositStatus | null> {
    if (!this.sessionEoa || !isAddressEqual(getAddress(userAddress), this.sessionEoa)) {
      throw new Error("userAddress does not match authenticated session EOA");
    }
    return (await this.getFirstPermitDepositAvailability()).intent;
  }

  private async getFirstPermitDepositAvailability(chainId?: number): Promise<FirstPermitDepositAvailability> {
    try {
      return await this.httpClient.get<FirstPermitDepositAvailability>(
        ENDPOINTS.FIRST_PERMIT_DEPOSIT,
        chainId != null ? { params: { chainId } } : undefined,
      );
    } catch (error) {
      // Older execution APIs respond with 404 when this route is absent. Treat
      // any 404 as "permits unavailable" so sendDeposit falls back to transfer.
      if (error instanceof Error && "status" in error && error.status === 404) {
        return { enabledTokens: [], intent: null };
      }
      throw error;
    }
  }

  private async sendFirstPermitDeposit(
    request: FirstPermitDepositRequest,
  ): Promise<DepositResponse | null> {
    const { enabledTokens, intent, permitPreferred } = await this.getFirstPermitDepositAvailability(request.chainId);
    let id: string;
    let accepted: FirstPermitDepositStatus | null;
    if (intent?.status === "queued" || intent?.status === "submitted") {
      if (!matchesFirstPermitDeposit(intent, request)) {
        throw new Error(`First permit deposit ${intent.id} is already pending for a different deposit`);
      }
      id = intent.id;
      accepted = intent;
    } else {
      const { owner, chainId, token, amount } = request;
      // A spendable native balance makes the API refuse the permit. Pay gas with a transfer.
      if (permitPreferred === false) return null;
      if (!enabledTokens.includes(`${chainId}:${token.toLowerCase()}`)) return null;
      const prepared = await this.httpClient.post<PreparedFirstPermitDeposit | null>(
        ENDPOINTS.FIRST_PERMIT_DEPOSIT_PREPARE,
        { owner, chainId, token, amount: amount.toString() },
      );
      if (!prepared) return null;

      const message = validateFirstPermit(prepared, request);
      const currentWallet = this.getWalletClient();
      const wallet = currentWallet.chain?.id === chainId
        ? currentWallet
        : await this.walletClientForOrigin(chainId);
      const signature = await wallet.signTypedData({
        account: wallet.account!,
        domain: prepared.domain,
        types: firstPermitTypes,
        primaryType: "Permit",
        message,
      });
      id = prepared.id;
      try {
        accepted = await this.httpClient.post<FirstPermitDepositStatus>(
          ENDPOINTS.FIRST_PERMIT_DEPOSIT_SUBMIT(id),
          { signature },
        );
      } catch (error) {
        // A lost response may still mean the backend accepted the signature.
        accepted = await this.getFirstPermitDepositStatus(owner).catch(() => null);
        if (accepted?.id !== id || accepted.status === "prepared") {
          throw new Error(
            `Could not confirm first permit deposit ${id}. Check getFirstPermitDepositStatus before retrying: ${thrownMessage(error)}`,
          );
        }
      }
    }

    let status: FirstPermitDepositStatus | null = accepted;
    const { value: registered } = await pollUntil(async () => {
      const current = status ?? await this.getFirstPermitDepositStatus(request.owner);
      status = null;
      if (current?.id !== id || !matchesFirstPermitDeposit(current, request)) {
        throw new Error(`Unable to resolve first permit deposit ${id}. Check getFirstPermitDepositStatus before retrying.`);
      }
      if (current.status === "failed") {
        throw new Error(`First permit deposit ${id} failed`);
      }
      return current;
    }, (current) => current.status === "registered", {
      intervalMs: 3_000,
      label: `first permit deposit ${id} registration. Check getFirstPermitDepositStatus before retrying`,
    });
    if (!registered.txHash || !registered.depositId) {
      throw new Error(`First permit deposit ${id} is missing its registration. Check getFirstPermitDepositStatus before retrying.`);
    }
    return {
      success: true,
      txHash: registered.txHash,
      smartWallet: request.safe,
      amount: registered.amount,
      route: "direct",
      registration: await this.getDepositStatus(registered.depositId),
    };
  }

  /**
   * Fund the Safe with a collateral the wallet already holds, or swap another token into it.
   *
   * @remarks
   * The positional call deposits the collateral on `chainId`. Eligible first
   * deposits use a sponsored ERC-2612 permit. Other direct deposits use a wallet
   * transfer. If a permit submission is interrupted, check
   * {@link ZyfaiSDK.getFirstPermitDepositStatus} before starting another deposit.
   *
   * The object form spends `spendToken`. When that token is the destination
   * collateral on `chainId`, this is a direct deposit. Any other token is
   * quoted through Relay and delivered as `asset`. Same-chain native ETH into
   * WETH is wrapped in the wallet, because Relay rejects that pair.
   * Optional `slippageBps` on a swap defaults to 200 (max 500) and is fixed
   * when the funding order is created.
   *
   * Requires {@link ZyfaiSDK.connectAccount}. Pass the **EOA** as `userAddress`.
   * Follow with {@link ZyfaiSDK.waitForDepositPosition} when the caller should
   * wait until the deposit is allocated.
   *
   * @group Deposits and withdrawals
   *
   * @param userAddress - Owner EOA, or a {@link SendDepositParams} object
   * @param chainId - Deposit chain when using the positional form
   * @param amount - Least units of the token being spent
   * @param asset - Collateral that should land in the Safe
   * @param strategy - Optional first-deposit {@link Strategy}
   * @returns Transfer receipt and deposit registration
   *
   * @throws If the route cannot be quoted, the transfer fails, or registration fails
   *
   * @example
   * ```typescript
   * await sdk.connectAccount(provider);
   * // Wallet already holds USDC on Base.
   * const direct = await sdk.sendDeposit(eoa, 8453, "10000000", "USDC");
   *
   * // Wallet holds a different token. Relay delivers USDC to the Safe.
   * const swapped = await sdk.sendDeposit({
   *   userAddress: eoa,
   *   chainId: 8453,
   *   asset: "USDC",
   *   amount: "1000000000000000000",
   *   spendToken: "0xTokenOnBase",
   * });
   * await sdk.waitForDepositPosition(swapped.registration.id, 8453);
   * ```
   */
  async sendDeposit(
    userAddress: string,
    chainId: SupportedChainId,
    amount: string,
    asset: string,
    strategy?: Strategy,
  ): Promise<DepositResponse>;
  async sendDeposit(params: SendDepositParams): Promise<DepositResponse>;
  async sendDeposit(
    userAddressOrParams: string | SendDepositParams,
    chainId?: SupportedChainId,
    amount?: string,
    asset?: string,
    strategy?: Strategy,
  ): Promise<DepositResponse> {
    if (typeof userAddressOrParams !== "string") {
      return this.sendRoutedDeposit(userAddressOrParams);
    }
    if (chainId === undefined || amount === undefined || asset === undefined) {
      throw new Error(
        "Deposit failed: chainId, amount, and asset are required",
      );
    }
    return this.sendDirectDeposit(
      userAddressOrParams,
      chainId,
      amount,
      asset,
      strategy,
    );
  }

  /**
   * Resume one specific parent Safe deposit without proposing another transfer.
   * Persist the reference supplied by sendDeposit's onSafeProposal callback.
   *
   * @group Deposits and withdrawals
   */
  async resumeNestedSafeDeposit(reference: NestedSafeDepositReference): Promise<DepositResponse> {
    const { userAddress, chainId, childSafe, proposalHash, asset, amount } = reference;
    if (!isSupportedChain(chainId)) throw new Error("Unsupported deposit chain");
    if (!/^0x[0-9a-fA-F]{64}$/.test(proposalHash)) throw new Error("Invalid proposal hash");
    await this.authenticateUser();
    if (!this.isConnectedUser(userAddress) || (this.sessionEoa && !isAddressEqual(this.sessionEoa, userAddress))) {
      throw new Error("Deposit reference does not match the authenticated parent");
    }
    await this.hydrateSessionWallet();
    const resolved = await this.getSafeAddressFor(userAddress, chainId);
    if (!resolved || !isAddressEqual(resolved, childSafe)) throw new Error("Deposit reference does not match the registered child");
    const symbol = resolveAssetSymbol(asset);
    if (!getAssetChainIds(symbol).includes(chainId) || BigInt(amount) <= 0n) throw new Error("Invalid deposit asset or amount");
    const config = getChainConfig(chainId, this.rpcUrls);
    const token = getDefaultTokenAddress(chainId, symbol);
    const txHash = await waitForExactSafeDepositExecution({
      parentSafe: userAddress, childSafe, chainId, tokenAddress: token as Address,
      amount: BigInt(amount), proposalHash, publicClient: config.publicClient,
    });
    const registration = await this.registerDeposit(chainId, txHash, amount, token);
    return { success: true, txHash, smartWallet: childSafe, amount, route: "direct", registration };
  }

  /**
   * Resolve a deposit without signing.
   *
   * @remarks
   * A collateral the wallet already holds on `chainId` returns `route: "direct"`.
   * Same-chain native ETH into WETH returns `route: "wrap"`. Any other spend
   * token returns a Relay review quote (`route: "swap"`). Nothing is signed.
   * Optional `slippageBps` (default 200, max 500) is stored on that funding
   * order and reused when the quote is refreshed for signing.
   *
   * @group Deposits and withdrawals
   *
   * @param params - Destination collateral and optional spend token
   * @returns The route, and a review quote when a swap is required
   *
   * @throws If the spend token or destination collateral is not supported
   */
  async quoteDeposit(params: SendDepositParams): Promise<
    | {
        route: "direct" | "wrap";
        asset: string;
        chainId: SupportedChainId;
        amount: string;
      }
    | ({ route: "swap" } & SwapDepositQuote)
  > {
    if (!params.userAddress) throw new Error("User address is required");
    if (!isSupportedChain(params.chainId)) {
      throw new Error(`Unsupported chain ID: ${params.chainId}`);
    }
    if (!params.amount || BigInt(params.amount) <= 0n) {
      throw new Error("Valid amount is required");
    }
    const route = resolveDepositRoute(params);
    if (route.kind === "direct" || route.kind === "wrap") {
      return {
        route: route.kind,
        asset: route.asset,
        chainId: params.chainId,
        amount: params.amount,
      };
    }
    const quote = await this.quoteSwapDeposit({
      userAddress: params.userAddress,
      originChainId: route.originChainId,
      originCurrency: route.originCurrency,
      originAmount: params.amount,
      destinationChainId: params.chainId,
      destinationAsset: route.destinationAsset,
      strategy: params.strategy,
      slippageBps: params.slippageBps,
    });
    return { route: "swap", ...quote };
  }

  /**
   * Quote a Relay swap that delivers a collateral token to the Safe.
   *
   * @remarks
   * Creates a funding order on the execution API. The connected wallet does
   * not sign. Pass `orderId` to {@link ZyfaiSDK.sendSwapDeposit} to sign the
   * refreshed quote, or call {@link ZyfaiSDK.sendDeposit} to quote and sign
   * in one step.
   *
   * Same-chain native ETH into WETH is rejected here. Use {@link ZyfaiSDK.sendDeposit}
   * with `spendToken: "ETH"`, which wraps in the wallet.
   *
   * Optional `slippageBps` defaults to 200 (max 500) and is fixed when this
   * funding order is created. Sign-time refresh reuses the stored value.
   *
   * @group Deposits and withdrawals
   *
   * @param params - Origin token, destination collateral, and funding wallet
   * @returns Review quote. Not yet signed.
   *
   * @throws If the server rejects the pair, the amount, or the quote
   */
  async quoteSwapDeposit(
    params: SwapDepositParams,
  ): Promise<SwapDepositQuote> {
    this.assertSwapDepositParams(params);
    await this.authenticateUser();
    const created = await this.httpClient.post<SwapDepositQuote & { quote?: unknown }>(
      ENDPOINTS.FUNDING_ORDERS,
      {
        originChainId: params.originChainId,
        destinationChainId: params.destinationChainId,
        originCurrency: params.originCurrency,
        originAmount: params.originAmount,
        destinationAsset: params.destinationAsset.toUpperCase(),
        fundingWallet: params.userAddress,
        ...(params.slippageBps != null
          ? { slippageBps: resolveRelaySlippageBps(params.slippageBps) }
          : {}),
      },
    );
    return {
      orderId: created.orderId,
      status: created.status,
      spend: created.spend,
      expectedOutput: created.expectedOutput,
      minimumOutput: created.minimumOutput,
      destinationChainId: created.destinationChainId,
      destinationCurrency: created.destinationCurrency,
      destinationAsset: params.destinationAsset.toUpperCase(),
      fees: created.fees ?? [],
      investEligible: created.investEligible,
      expiresAt: created.expiresAt ?? null,
      timeEstimate: created.timeEstimate ?? null,
    };
  }

  /**
   * Read a Relay funding order, including a linked deposit once credit starts.
   *
   * @group Deposits and withdrawals
   *
   * @param orderId - Id from {@link ZyfaiSDK.quoteSwapDeposit}
   * @returns Stored order
   *
   * @throws If `orderId` is missing
   */
  async getSwapDeposit(orderId: string): Promise<SwapDepositOrder> {
    if (!orderId) throw new Error("Funding order id is required");
    await this.authenticateUser();
    return this.httpClient.get<SwapDepositOrder>(ENDPOINTS.FUNDING_ORDER(orderId));
  }

  /**
   * Swap or bridge a token into a Zyfai collateral, then register the deposit.
   *
   * @remarks
   * The execution API quotes Relay with the Safe as recipient. This method
   * refreshes that quote, signs the steps with the connected wallet, waits
   * for the collateral transfer into the Safe, and calls {@link ZyfaiSDK.logDeposit}.
   * Credit still requires that verified transfer. A refund or failed fill does
   * not register a deposit.
   *
   * Requires {@link ZyfaiSDK.connectAccount}. Origin chains other than
   * Ethereum, Base, and Arbitrum need an EIP-1193 wallet that can sign there.
   *
   * Optional `slippageBps` defaults to 200 (max 500) and is fixed when the
   * funding order is created. A later call that passes `orderId` ignores
   * `slippageBps` and signs the stored order.
   *
   * @group Deposits and withdrawals
   *
   * @param params - Origin token and destination collateral
   * @returns Destination transfer and deposit registration
   *
   * @throws If the quote, signature, fill, or registration fails, or if
   * `orderId` names a funding order whose origin or destination differs from
   * this call
   *
   * @see {@link ZyfaiSDK.sendDeposit}
   *
   * @example
   * ```typescript
   * await sdk.connectAccount(provider);
   * const sent = await sdk.sendSwapDeposit({
   *   userAddress: eoa,
   *   originChainId: 42161,
   *   originCurrency: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
   *   originAmount: "10000000",
   *   destinationChainId: 8453,
   *   destinationAsset: "WETH",
   * });
   * ```
   */
  async sendSwapDeposit(params: SwapDepositParams): Promise<DepositResponse> {
    try {
      this.assertSwapDepositParams(params);
      await this.authenticateUser();
      await this.prepareFirstDeposit(params.strategy);

      let orderId: string;
      let destinationCurrency: string;
      let storedMinimum: string | null;
      if (params.orderId) {
        const existing = await this.getSwapDeposit(params.orderId);
        assertStoredFundingOrderRoute(existing, params);
        orderId = existing.id;
        destinationCurrency = existing.destinationCurrency;
        storedMinimum = existing.minimumOutput;
      } else {
        const created = await this.quoteSwapDeposit(params);
        orderId = created.orderId;
        destinationCurrency = created.destinationCurrency;
        storedMinimum = created.minimumOutput;
      }

      const signQuote = await this.httpClient.post<{
        orderId: string;
        quote: Execute;
      }>(ENDPOINTS.FUNDING_ORDER_QUOTE(orderId));
      if (!signQuote.quote) {
        throw new Error("Relay funding quote is missing from the server response");
      }

      const minimumOutput = resolveCollateralMinimum(
        storedMinimum,
        signQuote.quote,
      );
      await this.assertCollateralMinimum(
        params.userAddress,
        params.destinationChainId,
        params.destinationAsset,
        BigInt(minimumOutput),
      );

      ensureRelaySdkClient();
      const walletClient = await this.walletClientForOrigin(params.originChainId);
      const { data: execution } = await execute({
        quote: signQuote.quote,
        wallet: walletClient,
      });

      const sourceTxHashes = collectRelaySourceTxHashes(
        execution,
        params.originChainId,
      );
      const destinationFromExecution = collectRelayDestinationTxHashes(
        execution,
        params.destinationChainId,
      );
      await this.httpClient.post(ENDPOINTS.FUNDING_ORDER_EXECUTION(orderId), {
        sourceTxHashes: sourceTxHashes.length ? sourceTxHashes : undefined,
        stepStatus: "submitted",
      });

      await this.hydrateSessionWallet();
      const safeAddress = await this.getSafeAddressFor(
        params.userAddress,
        params.destinationChainId,
      );
      if (!safeAddress) {
        throw new Error("Smart wallet address is not available");
      }

      const filled = await this.waitForRelayCreditTx({
        orderId,
        destinationChainId: params.destinationChainId,
        destinationToken: destinationCurrency,
        recipientSafe: safeAddress,
        initialCandidates: destinationFromExecution,
      });
      const creditAmount = filled.amount.toString();

      const registration = await this.registerDeposit(
        params.destinationChainId,
        filled.hash,
        creditAmount,
        destinationCurrency,
      );

      return {
        success: true,
        txHash: filled.hash,
        smartWallet: safeAddress,
        amount: creditAmount,
        route: "swap",
        orderId,
        registration,
      };
    } catch (error) {
      const message = thrownMessage(error);
      throw new Error(
        message.startsWith("Deposit failed:") ? message : `Deposit failed: ${message}`,
      );
    }
  }

  private async sendRoutedDeposit(
    params: SendDepositParams,
  ): Promise<DepositResponse> {
    try {
      if (!params.userAddress) throw new Error("User address is required");
      if (!isSupportedChain(params.chainId)) {
        throw new Error(`Unsupported chain ID: ${params.chainId}`);
      }
      if (!params.amount || BigInt(params.amount) <= 0n) {
        throw new Error("Valid amount is required");
      }
      const route = resolveDepositRoute(params);
      if (route.kind === "direct") {
        return this.sendDirectDeposit(
          params.userAddress,
          params.chainId,
          params.amount,
          route.asset,
          params.strategy,
          params.onSafeProposal,
        );
      }
      if (route.kind === "wrap") {
        await this.assertCollateralMinimum(
          params.userAddress,
          params.chainId,
          "WETH",
          BigInt(params.amount),
        );
        await this.wrapNativeEth(params.chainId, params.amount);
        const sent = await this.sendCollateralDeposit(
          params.userAddress,
          params.chainId,
          params.amount,
          "WETH",
          params.strategy,
          false,
        );
        return { ...sent, route: "wrap" };
      }
      return this.sendSwapDeposit({
        userAddress: params.userAddress,
        originChainId: route.originChainId,
        originCurrency: route.originCurrency,
        originAmount: params.amount,
        destinationChainId: params.chainId,
        destinationAsset: route.destinationAsset,
        strategy: params.strategy,
        slippageBps: params.slippageBps,
      });
    } catch (error) {
      const message = thrownMessage(error);
      throw new Error(
        message.startsWith("Deposit failed:")
          ? message
          : `Deposit failed: ${message}`,
      );
    }
  }

  /** Portfolio floor used by a direct deposit, applied before a wrap or swap spends. */
  private async assertCollateralMinimum(
    userAddress: string,
    chainId: SupportedChainId,
    asset: string,
    amount: bigint,
  ): Promise<void> {
    const symbol = Object.keys(ASSET_CONFIGS).find(
      (key) => key.toLowerCase() === asset.toLowerCase(),
    );
    if (!symbol || !getAssetChainIds(symbol).includes(chainId)) return;
    await this.hydrateSessionWallet();
    const safeAddress = await this.getSafeAddressFor(userAddress, chainId);
    if (!safeAddress) {
      throw new Error("Smart wallet address is not available");
    }
    await this.enforceMinimumPortfolioBalance(
      chainId,
      symbol as SupportedAsset,
      amount,
      safeAddress,
      userAddress,
    );
  }

  private assertSwapDepositParams(params: SwapDepositParams): void {
    if (!params.userAddress) throw new Error("User address is required");
    if (!params.originAmount || BigInt(params.originAmount) <= 0n) {
      throw new Error("Valid origin amount is required");
    }
    if (!Number.isInteger(params.originChainId) || params.originChainId <= 0) {
      throw new Error("Valid origin chain is required");
    }
    if (!isSupportedChain(params.destinationChainId)) {
      throw new Error(`Unsupported chain ID: ${params.destinationChainId}`);
    }
    if (!params.originCurrency) throw new Error("Origin token is required");
    if (!params.destinationAsset) throw new Error("Destination asset is required");
    if (params.slippageBps != null) {
      if (
        !Number.isInteger(params.slippageBps) ||
        params.slippageBps < 1 ||
        params.slippageBps > MAX_RELAY_SLIPPAGE_BPS
      ) {
        throw new Error(
          `slippageBps must be an integer from 1 to ${MAX_RELAY_SLIPPAGE_BPS}. Received ${params.slippageBps}.`,
        );
      }
    }
    if (
      params.destinationAsset.toUpperCase() === "WETH" &&
      params.originChainId === params.destinationChainId &&
      isNativeSpendToken(params.originCurrency)
    ) {
      throw new Error(
        'Same-chain ETH to WETH is a wrap, not a Relay swap. Call sendDeposit with spendToken "ETH".',
      );
    }
  }

  private async walletClientForOrigin(
    originChainId: number,
  ): Promise<WalletClient> {
    if (this.signer) {
      if (!isSupportedChain(originChainId)) {
        throw new Error(
          `Cannot sign a swap from chain ${originChainId} with a private key. Connect an EIP-1193 wallet, or spend from Ethereum, Base, or Arbitrum.`,
        );
      }
      return this.getWalletClient(originChainId);
    }
    if (!this.walletClient?.account) {
      throw new Error("No account connected. Call connectAccount() first");
    }
    if (!this.currentProvider?.request) {
      if (this.walletClient.chain?.id === originChainId) return this.walletClient;
      throw new Error(
        `Wallet is on chain ${this.walletClient.chain?.id ?? "unknown"}. Switch it to chain ${originChainId} before this swap.`,
      );
    }

    await this.currentProvider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: `0x${originChainId.toString(16)}` }],
    });

    const chain = isSupportedChain(originChainId)
      ? getChainConfig(originChainId, this.rpcUrls).chain
      : defineChain({
          id: originChainId,
          name: `Chain ${originChainId}`,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: { default: { http: ["http://127.0.0.1"] } },
        });
    this.walletClient = createWalletClient({
      account: this.walletClient.account,
      chain,
      transport: custom(this.currentProvider),
    });
    if (isSupportedChain(originChainId)) {
      this.currentChainId = originChainId;
    }
    return this.walletClient;
  }

  private async wrapNativeEth(
    chainId: SupportedChainId,
    amount: string,
  ): Promise<void> {
    const token = getDefaultTokenAddress(chainId, "WETH");
    const walletClient = this.getWalletClient(chainId);
    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    const hash = await walletClient.writeContract({
      address: token as Address,
      abi: WETH_DEPOSIT_ABI,
      functionName: "deposit",
      value: BigInt(amount),
      chain: chainConfig.chain,
      account: walletClient.account!,
    });
    const receipt = await chainConfig.publicClient.waitForTransactionReceipt({
      hash,
    });
    if (receipt.status !== "success") {
      throw new Error("ETH wrap failed");
    }
  }

  private async waitForRelayCreditTx(params: {
    orderId: string;
    destinationChainId: SupportedChainId;
    destinationToken: string;
    recipientSafe: string;
    initialCandidates: string[];
  }): Promise<{ hash: string; amount: bigint }> {
    const chainConfig = getChainConfig(params.destinationChainId, this.rpcUrls);
    const receipts = new Map<string, RelayCreditReceipt>();
    const maxAttempts = 120;
    const intervalMs = 5_000;

    const loadReceipt = async (hash: string): Promise<void> => {
      const key = hash.toLowerCase();
      if (receipts.has(key)) return;
      try {
        const receipt = await chainConfig.publicClient.getTransactionReceipt({
          hash: hash as `0x${string}`,
        });
        receipts.set(key, {
          status: receipt.status,
          logs: receipt.logs.map((log) => ({
            address: log.address,
            topics: log.topics,
            data: log.data,
          })),
        });
      } catch {
        // The fill may not be indexed yet.
      }
    };

    const pick = async (
      candidates: string[],
    ): Promise<{ hash: string; amount: bigint } | null> => {
      for (const hash of candidates) {
        if (hash) await loadReceipt(hash);
      }
      const hash = selectRelayCreditTxHash({
        candidates,
        receipts,
        token: params.destinationToken,
        recipient: params.recipientSafe,
      });
      if (!hash) return null;
      const receipt = receipts.get(hash.toLowerCase());
      return {
        hash,
        amount: receipt
          ? transferAmountTo(
              receipt.logs,
              params.destinationToken,
              params.recipientSafe,
            )
          : 0n,
      };
    };

    const immediate = await pick(params.initialCandidates);
    if (immediate) return immediate;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const order = await this.getSwapDeposit(params.orderId);
      if (order.status === "refunded" || order.status === "failed") {
        throw new Error(`Relay funding ${order.status}`);
      }
      const match = await pick([
        ...params.initialCandidates,
        ...(order.destinationTxHashes ?? []),
      ]);
      if (match) return match;
      await sleep(intervalMs);
    }

    throw new Error("Relay funding is still converting");
  }

  /**
   * @deprecated Compatibility convenience method. Prefer {@link ZyfaiSDK.sendDeposit} followed by
   * {@link ZyfaiSDK.waitForDepositCredit} when the caller owns the completion UX.
   *
   * @see {@link ZyfaiSDK.sendDeposit}
   *
   * @group Deposits and withdrawals
   */
  async depositFunds(
    userAddress: string,
    chainId: SupportedChainId,
    amount: string,
    asset: string,
    strategy?: Strategy,
  ): Promise<DepositResponse> {
    this.warnDeprecatedOnboardingMethod("depositFunds");
    const sent = await this.sendDeposit(
      userAddress,
      chainId,
      amount,
      asset,
      strategy,
    );
    return {
      ...sent,
      registration: await this.waitForDepositCredit(
        sent.registration.id,
        chainId,
      ),
    };
  }

  /**
   * Build ERC-20 transfer calldata for a custom signer or sponsored tx flow.
   *
   * @remarks
   * Compose with {@link ZyfaiSDK.ensureFirstDepositSetup}, submit the transfer, then
   * {@link ZyfaiSDK.logDeposit} and {@link ZyfaiSDK.waitForDepositCredit}.
   *
   * @group Deposits and withdrawals
   *
   * @param params.userAddress - Owner EOA
   * @param params.chainId - Target chain
   * @param params.amount - Least units (string integer)
   * @param params.asset - {@link SupportedAsset}
   * @returns Safe address, token, and encoded `transfer` calldata
   *
   * @throws If inputs are invalid or the Safe address cannot be resolved
   */
  async buildDepositTransfer(params: {
    userAddress: string;
    chainId: SupportedChainId;
    amount: string;
    asset: SupportedAsset;
  }): Promise<{
    safeAddress: Address;
    tokenAddress: Address;
    to: Address;
    data: Hex;
    value: "0";
  }> {
    const { userAddress, chainId, amount, asset } = params;
    if (!userAddress || !amount || BigInt(amount) <= 0n) {
      throw new Error("A user address and positive amount are required");
    }
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }
    const assetSymbol = resolveAssetSymbol(asset);
    const assetChains = getAssetChainIds(assetSymbol);
    if (!assetChains.includes(chainId)) {
      throw new Error(
        `${assetSymbol} is not available on chain ${chainId}. Supported chains: ${assetChains.join(
          ", ",
        )}.`,
      );
    }
    await this.hydrateSessionWallet();
    const safeAddress = await this.getSafeAddressFor(userAddress, chainId);
    if (!safeAddress) {
      throw new Error("Smart wallet address is not available");
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    const isDeployed = await isSafeDeployed(
      safeAddress,
      chainConfig.publicClient,
    );
    if (
      !(isDeployed || (this.isPredeployed && this.isConnectedUser(userAddress)))
    ) {
      throw new Error(
        `Safe not available for ${userAddress} on chain ${chainId}.`,
      );
    }

    const amountBigInt = BigInt(amount);
    await this.enforceMinimumPortfolioBalance(
      chainId,
      asset,
      amountBigInt,
      safeAddress,
      userAddress,
    );

    const tokenAddress = getDefaultTokenAddress(
      chainId,
      assetSymbol,
    ) as Address;
    return {
      safeAddress,
      tokenAddress,
      to: tokenAddress,
      data: encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "transfer",
        args: [safeAddress, amountBigInt],
      }),
      value: "0",
    };
  }

  /**
   * Build the rZFI claim as an unsigned transaction for your own signer.
   *
   * @remarks
   * Same pattern as {@link ZyfaiSDK.buildDepositTransfer}: sign and send
   * `{ to, data, value }` from `userAddress` on Base (chain 8453). It must be
   * sent by `userAddress` itself; any other sender reverts. The sender pays the
   * gas. Claims all unclaimed rZFI into the user's Safe.
   *
   * @group Rewards
   *
   * @param userAddress - Owner EOA, which must send the transaction
   * @returns Safe address, claimable amount, and the transaction to send
   *
   * @throws If there is no rZFI to claim, the reward tree is updating (retry
   * later), or `userAddress` cannot execute the Safe alone (not an owner, or threshold above 1)
   */
  async buildRzfiClaimTransaction(
    userAddress: string,
  ): Promise<RzfiClaimTransaction> {
    if (!userAddress) {
      throw new Error("A user address is required");
    }
    const owner = getAddress(userAddress);
    const chainId = 8453 as SupportedChainId;
    await this.hydrateSessionWallet();
    const safe = await this.getSafeAddressFor(owner, chainId);
    if (!safe) {
      throw new Error("Smart wallet address is not available");
    }
    const { publicClient } = getChainConfig(chainId, this.rpcUrls);

    const [owners, threshold] = await Promise.all([
      publicClient.readContract({
        address: safe,
        abi: SAFE_ABI,
        functionName: "getOwners",
      }),
      publicClient.readContract({
        address: safe,
        abi: SAFE_ABI,
        functionName: "getThreshold",
      }),
    ]).catch(() => {
      throw new Error(`Safe ${safe} is not deployed on Base`);
    });
    if (threshold !== 1n || !owners.some((o) => getAddress(o) === owner)) {
      throw new Error(
        `${owner} cannot execute Safe ${safe} alone (not an owner, or threshold above 1)`,
      );
    }

    const [reward, [claimed], liveRoot] = await Promise.all([
      fetchMerklRzfiReward(safe),
      publicClient.readContract({
        address: MERKL_DISTRIBUTOR_ADDRESS,
        abi: MERKL_DISTRIBUTOR_ABI,
        functionName: "claimed",
        args: [safe, RZFI_TOKEN_ADDRESS],
      }),
      publicClient.readContract({
        address: MERKL_DISTRIBUTOR_ADDRESS,
        abi: MERKL_DISTRIBUTOR_ABI,
        functionName: "getMerkleRoot",
      }),
    ]);
    const claimable = reward ? reward.amount - claimed : 0n;
    if (!reward || claimable <= 0n) {
      throw new Error("No rZFI available to claim");
    }
    if (reward.root.toLowerCase() !== liveRoot.toLowerCase()) {
      throw new Error(
        "rZFI rewards are being updated on-chain. Retry in a few minutes.",
      );
    }

    return {
      safeAddress: safe,
      chainId: 8453,
      claimableAmount: claimable.toString(),
      to: safe,
      data: encodeRzfiClaimExecTransaction({
        safe,
        owner,
        amount: reward.amount,
        proofs: reward.proofs,
      }),
      value: "0",
    };
  }

  /**
   * Prepare a gas-sponsored rZFI claim into the user's Safe on Base.
   *
   * @remarks
   * The SDK never signs. Sign `userOpHashToSign` with the owner EOA as a
   * personal_sign of the raw 32-byte hash (viem:
   * `signMessage({ message: { raw: userOpHashToSign } })`), then pass the
   * signature to {@link ZyfaiSDK.submitRzfiClaim} within 5 minutes.
   * Requires an authenticated user session.
   *
   * @group Rewards
   *
   * @param userAddress - Owner EOA
   * @returns `status: "pending"` with the hash to sign and the amount
   *
   * @throws If there is no rZFI to claim, or the reward tree is updating (retry later)
   */
  async prepareRzfiClaim(userAddress: string): Promise<RzfiClaimResponse> {
    this.assertRzfiClaimUser(userAddress);
    await this.authenticateUser();
    return this.httpClient.post<RzfiClaimResponse>(ENDPOINTS.RZFI_CLAIM, {});
  }

  /**
   * Submit the owner-signed rZFI claim prepared by {@link ZyfaiSDK.prepareRzfiClaim}.
   *
   * @group Rewards
   *
   * @param userAddress - Owner EOA
   * @param userOpSignature - Owner EOA signature over `userOpHashToSign`
   * @returns `status: "claimed"` with the on-chain `txHash`
   *
   * @throws If the signature is not the owner's, the claim expired, or it reverted
   */
  async submitRzfiClaim(
    userAddress: string,
    userOpSignature: Hex,
  ): Promise<RzfiClaimResponse> {
    this.assertRzfiClaimUser(userAddress);
    if (!userOpSignature?.startsWith("0x")) {
      throw new Error("A 0x-prefixed userOpSignature is required");
    }
    await this.authenticateUser();
    return this.httpClient.post<RzfiClaimResponse>(ENDPOINTS.RZFI_CLAIM, {
      userOpSignature,
    });
  }

  private assertRzfiClaimUser(userAddress: string): void {
    if (!userAddress) {
      throw new Error("A user address is required");
    }
    if (this.sessionEoa && getAddress(userAddress) !== this.sessionEoa) {
      throw new Error("userAddress does not match authenticated session EOA");
    }
  }

  /** Apply the same per-asset minimum portfolio rule as sendDeposit. */
  private async enforceMinimumPortfolioBalance(
    chainId: SupportedChainId,
    asset: SupportedAsset,
    amount: bigint,
    safeAddress: Address,
    userAddress?: string,
  ): Promise<void> {
    if (
      this.bypassMinPortfolio ||
      isMainnetMinPortfolioExempt(chainId, userAddress, safeAddress)
    ) {
      return;
    }

    const assetSymbol = resolveAssetSymbol(asset);
    const assetConfig = ASSET_CONFIGS[assetSymbol];
    let minRequired = MIN_PORTFOLIO_BALANCE[chainId]?.[assetSymbol];
    const minUsd = MIN_PORTFOLIO_USD[chainId]?.[assetSymbol];

    if (minUsd !== undefined) {
      const [, priceResponse] = await Promise.all([
        this.authenticateUser(),
        this.httpClient.dataGet<TokenPriceResponse>(
          DATA_ENDPOINTS.TOKEN_PRICE(assetConfig.priceTokenSymbol),
        ),
      ]);
      minRequired = usdToTokenUnits(
        minUsd,
        parseTokenUsdPrice(priceResponse),
        assetConfig.decimals,
      );
    }

    if (minRequired === undefined) return;

    const chainConfig = getChainConfig(chainId, this.rpcUrls);
    const token = getDefaultTokenAddress(chainId, assetSymbol) as Address;
    const currentSafeBalance = (await chainConfig.publicClient.readContract({
      address: token,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [safeAddress],
    })) as bigint;
    const totalAfterDeposit = currentSafeBalance + amount;

    if (totalAfterDeposit < minRequired) {
      const minLabel = formatMinPortfolioLabel(
        minRequired,
        assetConfig.decimals,
        assetSymbol,
      );
      throw new Error(
        `Minimum portfolio balance not met on chain ${chainId}. ` +
          `Total portfolio must be at least ${minLabel}. ` +
          `Current Safe balance: ${currentSafeBalance.toString()}, ` +
          `deposit amount: ${amount.toString()}, ` +
          `total after deposit: ${totalAfterDeposit.toString()} ` +
          `(raw units, ${assetConfig.decimals} decimals).`,
      );
    }
  }

  /**
   * Idempotently apply the first-deposit profile configuration for builders
   * composing an advanced custom transfer flow. Most custom-wallet
   * integrations can use this with `buildDepositTransfer()` and `logDeposit()`.
   *
   * When setup runs (`applied: true`), protocol configuration is persisted
   * before returning. Failures throw so callers can abort before submitting a
   * transfer. High-level deposit methods still treat setup as best-effort.
   *
   * @group Deposits and withdrawals
   *
   * @param strategy - Optional first-deposit {@link Strategy}
   * @returns `{ applied: true }` when chain/protocol config was written; `false` if already configured
   *
   * @throws If strategy is invalid or setup did not persist
   */
  async ensureFirstDepositSetup(
    strategy?: Strategy,
  ): Promise<{ applied: boolean }> {
    if (strategy !== undefined && !isValidPublicStrategy(strategy)) {
      throw new Error(
        `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
      );
    }

    await this.authenticateUser();
    const usdcDetails = await this.getUserDetails("USDC");
    const usdcChainsConfigured = (usdcDetails.chains?.length ?? 0) > 0;
    const usdcProtocolsConfigured = (usdcDetails.protocols?.length ?? 0) > 0;
    if (usdcChainsConfigured && usdcProtocolsConfigured) {
      return { applied: false };
    }
    await this.updateUserProtocols(strategy, { strict: true });

    const usdcAfterSetup = await this.getUserDetails("USDC");
    if ((usdcAfterSetup.chains?.length ?? 0) === 0) {
      throw new Error(
        "First-deposit setup did not persist USDC chain configuration.",
      );
    }
    if ((usdcAfterSetup.protocols?.length ?? 0) === 0) {
      throw new Error(
        "First-deposit setup did not persist USDC protocol configuration.",
      );
    }

    return { applied: true };
  }

  /**
   * Idempotently configure the deposit asset for a single chain before MCP prepare.
   *
   * @internal
   */
  private async ensureDepositProfileForPrepare(params: {
    strategy?: Strategy;
    asset: SupportedAsset;
    chainId: SupportedChainId;
  }): Promise<{ applied: boolean }> {
    const { strategy, asset, chainId } = params;
    if (strategy !== undefined && !isValidPublicStrategy(strategy)) {
      throw new Error(
        `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
      );
    }

    await this.authenticateUser();
    const details = await this.getUserDetails(asset);
    const chainConfigured = details.chains?.includes(chainId) ?? false;
    const protocolsConfigured = (details.protocols?.length ?? 0) > 0;
    if (chainConfigured && protocolsConfigured) {
      return { applied: false };
    }

    const allProtocols = await this.httpClient.get<any[]>(
      ENDPOINTS.PROTOCOLS(),
    );
    await this.updateUserProtocolsForAsset(
      asset,
      [chainId],
      strategy,
      allProtocols,
    );

    const afterSetup = await this.getUserDetails(asset);
    if (!afterSetup.chains?.includes(chainId)) {
      throw new Error(
        `First-deposit setup did not persist ${asset} chain ${chainId} configuration.`,
      );
    }
    if ((afterSetup.protocols?.length ?? 0) === 0) {
      throw new Error(
        `First-deposit setup did not persist ${asset} protocol configuration.`,
      );
    }

    return { applied: true };
  }

  /**
   * Persist the deposit asset on one chain before a signing page runs the transfer or swap.
   * Does not build calldata and does not check the portfolio minimum.
   */
  async ensureDepositAssetOnChain(params: {
    asset: SupportedAsset;
    chainId: SupportedChainId;
  }): Promise<{ applied: boolean }> {
    return this.ensureDepositProfileForPrepare(params);
  }

  /**
   * Prepare a deposit: persist first-deposit profile when needed and return
   * ERC-20 transfer calldata for the user to sign (does not broadcast).
   *
   * @group Deposits and withdrawals
   */
  async prepareDeposit(params: {
    userAddress: string;
    chainId: SupportedChainId;
    amount: string;
    asset: SupportedAsset;
  }): Promise<{
    phase: "prepare_transfer";
    setup: { applied: boolean };
    transfer: {
      safeAddress: Address;
      tokenAddress: Address;
      to: Address;
      data: Hex;
      value: "0";
    };
  }> {
    const { userAddress, chainId, amount, asset } = params;
    if (this.sessionEoa && getAddress(userAddress) !== this.sessionEoa) {
      throw new Error("userAddress does not match authenticated session EOA");
    }
    const setup = await this.ensureDepositProfileForPrepare({
      asset,
      chainId,
    });
    const transfer = await this.buildDepositTransfer({
      userAddress,
      chainId,
      amount,
      asset,
    });
    return {
      phase: "prepare_transfer",
      setup,
      transfer,
    };
  }

  /** Best-effort first-deposit setup shared by both high-level deposit flows. */
  private async prepareFirstDeposit(strategy?: Strategy): Promise<void> {
    try {
      await this.ensureFirstDepositSetup(strategy);
    } catch (protocolError) {
      console.warn(
        "Failed to update user protocols before deposit:",
        (protocolError as Error).message,
      );
    }
  }

  /** Shared post-transfer registration path for every deposit flow. */
  private async registerDeposit(
    chainId: SupportedChainId,
    txHash: string,
    amount: string,
    tokenAddress: string,
  ): Promise<DepositLifecycleResponse> {
    let registration: LogDepositResponse;
    try {
      registration = await this.logDeposit(
        chainId,
        txHash,
        amount,
        tokenAddress,
      );
    } catch (logError) {
      throw new Error(
        `On-chain deposit succeeded (tx=${txHash}) but backend registration failed: ` +
          `${(logError as Error).message}. ` +
          `Call connectAccount() then logDeposit(${chainId}, "${txHash}", "${amount}", "${tokenAddress}") to retry.`,
      );
    }

    return registration.deposit;
  }

  /**
   * Log a deposit that was executed client-side.
   *
   * `sendDeposit()` already calls this after the ERC20 transfer. If you send the
   * transfer yourself (front, Privy, Biconomy, custom wallet) you **must** call
   * `logDeposit` — otherwise the backend never sees the deposit: a reserved pool
   * wallet stays reserved (no ownership rotation), and yield/agent tracking does
   * not start.
   *
   * Requires `connectAccount()` on the same SDK instance first (SIWE user JWT).
   * The SDK API key alone is not enough — `log_deposit` returns 401 without a
   * Bearer token.
   *
   * Use this method when you execute the deposit transaction yourself and need to
   * register it with the Zyfai backend.
   *
   * This is required for partners who:
   * - Use sponsored/gasless transactions (Privy, Biconomy, etc.)
   * - Have a custom wallet / frontend transfer
   * - Need more control over transaction execution
   *
   * Token is automatically selected based on chain if not provided:
   * - Ethereum Mainnet (1), Base (8453), Arbitrum (42161): USDC by default
   *
   * @param chainId - Chain ID where the deposit was made
   * @param txHash - Transaction hash of the deposit
   * @param amount - Amount in least decimal units (e.g., "100000000" for 100 USDC with 6 decimals)
   * @param tokenAddress - Optional token contract (defaults per chain)
   * @returns Log deposit response with lifecycle record
   *
   * @group Deposits and withdrawals
   *
   * @throws If inputs are invalid or the execution API rejects registration
   *
   * @example
   * ```typescript
   * // Execute deposit with Privy (sponsored transaction)
   * const txHash = await privyWallet.sendTransaction({
   *   to: safeAddress,
   *   data: transferData,
   * });
   *
   * // Log the deposit to Zyfai backend
   * const result = await sdk.logDeposit(
   *   8453,           // chainId
   *   txHash,         // transaction hash from Privy
   *   "100000000"     // 100 USDC
   * );
   * console.log(result.success); // true
   * ```
   */
  async logDeposit(
    chainId: SupportedChainId,
    txHash: string,
    amount: string,
    tokenAddress?: string,
  ): Promise<LogDepositResponse> {
    try {
      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      if (!txHash || !txHash.startsWith("0x")) {
        throw new Error("Valid transaction hash is required");
      }

      if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
        throw new Error("Valid amount is required");
      }

      const token = tokenAddress || getDefaultTokenAddress(chainId);

      await this.authenticateUser();

      const deposit = await this.httpClient.post<DepositLifecycleResponse>(
        ENDPOINTS.LOG_DEPOSIT,
        {
          chainId,
          transaction: txHash,
          token,
          amount,
        },
      );

      return {
        success: true,
        message:
          deposit.status === "credited"
            ? "Deposit credited successfully"
            : "Deposit accepted; custody handover is pending",
        deposit,
      };
    } catch (error) {
      throw new Error(`Log deposit failed: ${(error as Error).message}`);
    }
  }

  /**
   * Fetch custody handover and balance-credit status for a registered deposit.
   *
   * @remarks
   * `status === "credited"` with `balanceCredited === true` means funds are investable.
   * Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @group Deposits and withdrawals
   *
   * @param depositId - Id from {@link LogDepositResponse} / {@link DepositResponse.registration}
   * @returns {@link DepositLifecycleResponse}
   *
   * @throws If `depositId` is missing
   */
  async getDepositStatus(depositId: string): Promise<DepositLifecycleResponse> {
    if (!depositId) {
      throw new Error("Deposit ID is required");
    }
    await this.authenticateUser();
    return this.httpClient.get<DepositLifecycleResponse>(
      ENDPOINTS.DEPOSIT_STATUS(depositId),
    );
  }

  /**
   * Await deposit credit after `logDeposit` returns `handover_pending`.
   *
   * Polls `getDepositStatus` until `status === "credited"` and
   * `balanceCredited === true`. Rejects on recovery, timeout, or poll errors.
   *
   * Poll interval and timeout are chain-specific. Mainnet defaults to a 2s
   * interval and 1 minute ceiling; Base/Arbitrum use tighter polling (~500ms /
   * ~250ms) with a ~20 second completion window. Override `timeoutMs` when a
   * caller intentionally wants to wait longer than the normal UX window.
   *
   * Requires {@link ZyfaiSDK.connectAccount} on the same SDK instance.
   *
   * @group Deposits and withdrawals
   *
   * @param depositId - Deposit lifecycle id
   * @param chainId - Chain (controls poll interval and default timeout)
   * @param options - Optional `intervalMs` and `timeoutMs` overrides
   * @returns Final lifecycle record when credited
   *
   * @throws `DepositCreditTimeoutError` when the poll window elapses without credit
   * @throws If deposit recovers to EOA or polling fails
   */
  async waitForDepositCredit(
    depositId: string,
    chainId: SupportedChainId,
    options?: WaitForDepositCreditOptions,
  ): Promise<DepositLifecycleResponse> {
    if (!depositId) {
      throw new Error("Deposit ID is required");
    }

    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const intervalMs =
      options?.intervalMs ?? getDepositCreditIntervalMs(chainId);
    const timeoutMs = options?.timeoutMs ?? getDepositCreditTimeoutMs(chainId);
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const status = await this.getDepositStatus(depositId);

      if (
        status.balanceCredited &&
        status.status !== "recovered_to_eoa"
      ) {
        return status;
      }

      if (status.status === "recovered_to_eoa") {
        throw new Error(
          `Deposit ${depositId} recovered to EOA (status=${status.status}); balance was not credited`,
        );
      }

      if (Date.now() - started >= timeoutMs) {
        break;
      }

      await sleep(intervalMs);
    }

    throw new DepositCreditTimeoutError(depositId);
  }

  /**
   * Poll deposit status until allocated, skipped, gas-queued, or failed.
   * A `waiting_for_gas` result is nonterminal: keep the lifecycle id and resume
   * polling later. Funds are credited to the Safe and allocation retries automatically.
   * Crosschain deposits resolve once the bridge tx is recorded (`crosschain: true`, `executionTxHash` set);
   * the destination-chain allocation is not tracked on this lifecycle.
   */
  async waitForDepositPosition(
    depositId: string,
    chainId: SupportedChainId,
    options?: WaitForDepositPositionOptions,
  ): Promise<DepositLifecycleResponse> {
    if (!depositId) {
      throw new Error("Deposit ID is required");
    }
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const intervalMs =
      options?.intervalMs ?? getUserOpLifecycleIntervalMs(chainId);
    const timeoutMs =
      options?.timeoutMs ?? getUserOpLifecycleTimeoutMs(chainId);
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const status = await this.getDepositStatus(depositId);

      if (status.status === "waiting_for_gas") return status;

      if (status.positionOutcome === "failed") {
        throw new Error(
          `Deposit ${depositId} position allocation failed (status=${status.status})`,
        );
      }
      if (status.status === "positioned") {
        return status;
      }
      if (status.positionOutcome === "skipped") {
        return status;
      }
      if (status.crosschain && status.executionTxHash) {
        return status;
      }
      if (status.status === "recovered_to_eoa") {
        throw new Error(
          `Deposit ${depositId} recovered to EOA; position was not opened`,
        );
      }

      await sleep(intervalMs);
    }

    throw new DepositPositionTimeoutError(depositId);
  }

  async getWithdrawStatus(
    withdrawalId: string,
  ): Promise<WithdrawLifecycleResponse> {
    if (!withdrawalId) {
      throw new Error("Withdrawal lifecycle ID is required");
    }
    await this.authenticateUser();
    return this.httpClient.get<WithdrawLifecycleResponse>(
      ENDPOINTS.WITHDRAW_STATUS(withdrawalId),
    );
  }

  /**
   * Short poll: returns when gas-queued, the sync slice settles, or async cooldown/claim begins.
   * `waiting_for_gas` is an accepted request, not completion. Resume polling the
   * same lifecycle id later; do not submit another withdrawal.
   */
  async waitForWithdrawSettlement(
    withdrawalId: string,
    chainId: SupportedChainId,
    options?: WaitForWithdrawSettlementOptions,
  ): Promise<WithdrawLifecycleResponse> {
    if (!withdrawalId) {
      throw new Error("Withdrawal lifecycle ID is required");
    }
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const intervalMs =
      options?.intervalMs ?? getUserOpLifecycleIntervalMs(chainId);
    const timeoutMs =
      options?.timeoutMs ?? getUserOpLifecycleTimeoutMs(chainId);
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const status = await this.getWithdrawStatus(withdrawalId);

      if (isWithdrawSettlementTerminal(status.status)) {
        return status;
      }
      if (status.status === "failed") {
        throw new Error(
          `Withdraw ${withdrawalId} failed: ${status.lastError ?? "unknown"}`,
        );
      }

      await sleep(intervalMs);
    }

    throw new WithdrawSettlementTimeoutError(withdrawalId);
  }

  /**
   * Long poll through gas waits, async cooldown and claim until completed.
   * Gas waits remain pending. A local polling timeout does not cancel the request
   * or prove failure; use getWithdrawStatus with the same id to resume tracking.
   */
  async waitForWithdrawComplete(
    withdrawalId: string,
    chainId: SupportedChainId,
    options?: WaitForWithdrawCompleteOptions,
  ): Promise<WithdrawLifecycleResponse> {
    if (!withdrawalId) {
      throw new Error("Withdrawal lifecycle ID is required");
    }
    if (!isSupportedChain(chainId)) {
      throw new Error(`Unsupported chain ID: ${chainId}`);
    }

    const fastIntervalMs =
      options?.intervalMs ?? getUserOpLifecycleIntervalMs(chainId);
    const cooldownIntervalMs =
      options?.cooldownIntervalMs ?? ASYNC_WITHDRAW_COOLDOWN_POLL_INTERVAL_MS;
    const started = Date.now();
    const fallbackMs =
      getUserOpLifecycleTimeoutMs(chainId) + ASYNC_WITHDRAW_CLAIM_GRACE_MS;
    let deadlineMs = nextWithdrawCompleteDeadline(
      started,
      undefined,
      undefined,
      {
        explicitTimeoutMs: options?.timeoutMs,
        graceMs: ASYNC_WITHDRAW_CLAIM_GRACE_MS,
        fallbackMs,
      },
    );

    while (true) {
      const status = await this.getWithdrawStatus(withdrawalId);

      if (status.status === "completed") {
        return status;
      }
      if (status.status === "failed") {
        throw new Error(
          `Withdraw ${withdrawalId} failed: ${status.lastError ?? "unknown"}`,
        );
      }

      deadlineMs = nextWithdrawCompleteDeadline(
        started,
        deadlineMs,
        status.estimatedClaimAt,
        {
          explicitTimeoutMs: options?.timeoutMs,
          graceMs: ASYNC_WITHDRAW_CLAIM_GRACE_MS,
          fallbackMs,
        },
      );
      if (Date.now() >= deadlineMs) {
        break;
      }

      const intervalMs =
        status.status === "async_cooldown"
          ? cooldownIntervalMs
          : fastIntervalMs;
      await sleep(intervalMs);
    }

    throw new WithdrawCompleteTimeoutError(withdrawalId);
  }

  /**
   * Withdraw funds from Safe smart wallet
   * Initiates a withdrawal request to the Zyfai API
   * Note: The withdrawal is processed asynchronously, so txHash may not be immediately available
   * Funds are always withdrawn to the Safe owner's address (userAddress)
   *
   * **Delayed withdrawals.** Positions held under the `"yieldmaxxing"`
   * strategy sit in protocols that cannot be exited on demand. For those the
   * backend transfers the immediately available portion, then queues a
   * redemption for the rest and forwards the funds to the EOA once the
   * protocol releases them — about a day on Ipor, three on Superform. No
   * further call is needed, but the returned `txHash` only covers the
   * immediate portion. Track the remainder through
   * `getPortfolio().portfolio.pendingAsyncWithdrawals`, whose entries carry a
   * `status` and an `estimatedClaimAt`.
   *
   * When every source is an async pool nothing settles on-chain at that point,
   * so `txHash` is `undefined` on a successful call.
   *
   * **One redemption per pool at a time.** While an entry for a pool is
   * `REQUESTED` or `CLAIMABLE`, the backend drops a further withdrawal aimed at
   * that same pool — the protocols behind it (ERC-7540) hold a single request
   * slot per user. This method throws rather than reporting that no-op as a
   * success. It only throws when nothing the call could reach is withdrawable:
   * another pool, another asset or an idle Safe balance still goes through.
   *
   * Once requested, that amount can no longer be withdrawn: it is gone from
   * both the position snapshot and the Safe balance, so a second call silently
   * returns only what is left. Validate user-entered amounts against
   * `portfolioByAssetType`, not against the total that includes in-flight
   * funds — see `getPortfolio`.
   *
   * @param userAddress - User's address (owner of the Safe)
   * @param chainId - Target chain ID
   * @param amount - Optional amount in least units (partial withdrawal); omit for full withdraw
   * @param tokenSymbol - Optional asset symbol when withdrawing a specific token
   * @returns Withdraw response with message and optional transaction hash
   *
   * @group Deposits and withdrawals
   *
   * @throws If `userAddress` or `chainId` is invalid, or the execution API rejects the request
   *
   * @example
   * ```typescript
   * // Full withdrawal
   * const result = await sdk.withdrawFunds("0xUser...", 8453);
   * console.log(result.message); // "Withdrawal request sent"
   *
   * // Partial withdrawal of 50 USDC (6 decimals)
   * const result = await sdk.withdrawFunds(
   *   "0xUser...",
   *   8453,
   *   "50000000" // 50 USDC = 50 * 10^6
   * );
   * ```
   */
  async withdrawFunds(
    userAddress: string,
    chainId: SupportedChainId,
    amount?: string,
    tokenSymbol?: string,
  ): Promise<WithdrawResponse> {
    try {
      if (!userAddress) {
        throw new Error("User address is required");
      }

      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      const chainConfig = getChainConfig(chainId, this.rpcUrls);

      // Resolve the Safe address (predeployed wallets use the backend-assigned
      // address and are never derived locally).
      const safeAddress = await this.getSafeAddressFor(userAddress, chainId);
      if (!safeAddress) {
        throw new Error("Smart wallet address is not available");
      }

      // Check if Safe is deployed
      const isDeployed = await isSafeDeployed(
        safeAddress,
        chainConfig.publicClient,
      );

      if (!isDeployed) {
        throw new Error(
          `Safe not deployed for ${userAddress}. Please deploy the Safe first using deploySafe().`,
        );
      }

      // Ensure SIWE auth token is present
      await this.authenticateUser();
      this.assertConnectedUser(userAddress);

      await this.assertAsyncRedemptionSlotFree(
        userAddress,
        chainId,
        tokenSymbol,
      );

      type WithdrawApiResponse = {
        success?: boolean;
        message?: string;
        txHash?: string;
        transactionHash?: string;
        id?: string;
        statusUrl?: string;
      };

      let response: WithdrawApiResponse = {};

      if (amount) {
        // Partial withdrawal
        response = await this.httpClient.post(ENDPOINTS.PARTIAL_WITHDRAW, {
          chainId,
          amount,
          tokenSymbol,
        });
      } else {
        // Full withdrawal - ask backend to trigger automatic withdrawal flow
        response = await this.httpClient.get(ENDPOINTS.USER_WITHDRAW, {
          params: { chainId, tokenSymbol },
        });
      }

      const success = response?.success ?? true;
      const message = response?.message || "Withdrawal request sent";
      const txHash = response?.txHash || response?.transactionHash;
      const lifecycleId = response?.id;
      const lifecycle =
        lifecycleId && response?.statusUrl
          ? {
              id: lifecycleId,
              status: "accepted" as const,
              chainId,
              tokenSymbol: tokenSymbol ?? null,
              syncSettled: false,
              asyncLegs: [],
              failedAsyncIds: [],
              statusUrl: response.statusUrl,
            }
          : undefined;

      return {
        success,
        message,
        txHash,
        type: amount ? "partial" : "full",
        amount: amount || "all",
        lifecycle,
      };
    } catch (error) {
      throw new Error(`Withdrawal failed: ${(error as Error).message}`);
    }
  }

  /**
   * Turn a withdrawal the backend would silently drop — one aimed only at
   * async pools that already hold an in-flight redemption — into an error, so
   * the caller gets an answer rather than a `success: true` no-op.
   *
   * @internal
   */
  private async assertAsyncRedemptionSlotFree(
    userAddress: string,
    chainId: SupportedChainId,
    tokenSymbol?: string,
  ): Promise<void> {
    let portfolio: PortfolioDetailed;
    try {
      ({ portfolio } = await this.getPortfolio(userAddress));
    } catch {
      // Best-effort check: never fail a withdrawal over the pre-flight read.
      return;
    }

    const blocking = findBlockingAsyncRedemption(
      portfolio,
      chainId,
      tokenSymbol,
    );
    if (!blocking) return;

    const eta = blocking.estimatedClaimAt
      ? ` Estimated settlement: ${blocking.estimatedClaimAt}.`
      : "";
    throw new Error(
      `A redemption is already in flight for ${
        blocking.token?.symbol ?? "this asset"
      } ` +
        `on ${blocking.pool ?? "the pool"} (status ${
          blocking.status
        }), and async pools ` +
        `allow only one at a time. Wait for it to reach CLAIMED before withdrawing the rest.${eta}`,
    );
  }

  /**
   * Get available DeFi protocols and pools for a specific chain.
   *
   * @group Portfolio and execution
   *
   * @remarks Execution API. Partner API key only.
   *
   * @param chainId - Target chain ID
   * @returns List of available protocols with their pools and APY data
   *
   * @throws If `chainId` is unsupported
   *
   * @example
   * ```typescript
   * const protocols = await sdk.getAvailableProtocols(8453);
   * protocols.forEach(protocol => {
   *   console.log(`${protocol.name}: ${protocol.minApy}% - ${protocol.maxApy}% APY`);
   * });
   * ```
   */
  async getAvailableProtocols(
    chainId: SupportedChainId,
  ): Promise<ProtocolsResponse> {
    try {
      if (!isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      const response = await this.httpClient.get<any[]>(
        ENDPOINTS.PROTOCOLS(chainId),
      );

      return {
        success: true,
        chainId,
        protocols: response,
      };
    } catch (error) {
      throw new Error(
        `Failed to get available protocols: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get active DeFi positions for a user.
   *
   * @group Portfolio and execution
   *
   * @remarks Execution API (`/data/position`). Pass the **EOA**; the SDK resolves the Safe.
   *
   * @param userAddress - User's EOA address
   * @param chainId - Chain used to resolve the Safe (defaults to Base `8453`)
   * @returns User's positions across protocols
   *
   * @example
   * ```typescript
   * // Get all positions across all chains
   * const positions = await sdk.getPositions(userAddress);
   *
   * // Get positions on a specific chain
   * const basePositions = await sdk.getPositions(userAddress, 8453);
   * ```
   */
  async getPositions(
    userAddress: string,
    chainId?: SupportedChainId,
  ): Promise<PortfolioResponse> {
    try {
      if (!userAddress) {
        throw new Error("User address is required");
      }

      if (chainId && !isSupportedChain(chainId)) {
        throw new Error(`Unsupported chain ID: ${chainId}`);
      }

      // Base is enough for address resolution: pool wallets share one address
      // across chains. Do not CREATE2-derive if the API has no agent.
      const targetChainId = (chainId ?? 8453) as SupportedChainId;
      const smartWallet = await this.getSafeAddressFor(
        userAddress,
        targetChainId,
        false,
      );

      if (!smartWallet) {
        return {
          success: true,
          userAddress,
          portfolio: {},
        };
      }

      // Use the /data/position endpoint with smart wallet address
      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_POSITION(smartWallet),
      );

      // Convert strategy field in position data from backend format to public format
      const convertedPosition = response
        ? convertStrategyToPublic(response)
        : undefined;

      return {
        success: true,
        userAddress,
        portfolio: convertedPosition,
      };
    } catch (error) {
      throw new Error(`Failed to get positions: ${(error as Error).message}`);
    }
  }

  /**
   * Get portfolio positions and balances for a user, enriched with
   * net-of-pending-fee fields (`balanceWithFee`, `underlyingAmountWithFee`)
   * and net APY (`pool_apy_withFee` = `pool_apy × 0.9`).
   *
   * Pending fee is derived from onchain `current` earnings × fee rate.
   * Gross balances are unchanged. If earnings cannot be fetched, `*WithFee`
   * equals the gross value so the response shape stays stable.
   *
   * Note: portfolio balances are live; earnings used for the fee may be from
   * a snapshot, so net values can differ slightly from a fully live calc.
   *
   * **Total balance.** `portfolioByAssetType` sums deployed positions and idle
   * Safe balances, and nothing else. Under the `"yieldmaxxing"` strategy a
   * redemption in flight has already left its position and has not landed in
   * the Safe yet, so its funds appear in no balance field at all. That makes
   * two distinct numbers:
   *
   * ```
   * total       = portfolioByAssetType[assetType].balance
   *             + sum(pendingAsyncWithdrawals where REQUESTED or CLAIMABLE)
   *
   * requestable = portfolioByAssetType[assetType].balance
   * ```
   *
   * An in-flight amount is no longer withdrawable: `withdrawFunds` only reaches
   * the current positions and idle balances, so calling it again neither speeds
   * those funds up nor errors. They reach the EOA on their own. Cap any
   * user-entered withdrawal amount at `requestable`, never at `total`.
   *
   * Do not add `staleBalances` on top — those are the same idle balances
   * `portfolioByAssetType` already counts, exposed as a per-chain view.
   * Do not add `CLAIMED` withdrawals either (the array keeps them for 24
   * hours); their funds are back in the Safe and already counted.
   *
   * @group Portfolio and execution
   *
   * @remarks Data API portfolio endpoint. See {@link PortfolioDetailed.pendingAsyncWithdrawals}
   * when using {@link Strategy | yieldmaxxing}.
   *
   * @param userAddress - User's EOA address
   * @returns Portfolio with optional fee-adjusted balance fields
   *
   * @throws If `userAddress` is missing
   *
   * @example
   * ```typescript
   * const { portfolio } = await sdk.getPortfolio(userAddress);
   * console.log(portfolio.portfolioByAssetType?.usdc?.balanceWithFee);
   *
   * // Funds still locked in an async redemption
   * const inFlight = (portfolio.pendingAsyncWithdrawals ?? []).filter(
   *   (w) => w.status === "REQUESTED" || w.status === "CLAIMABLE"
   * );
   * ```
   */
  async getPortfolio(userAddress: string): Promise<PortfolioDetailedResponse> {
    try {
      if (!userAddress) {
        throw new Error("User address is required");
      }

      const smartWallet = await this.getSafeAddressFor(
        userAddress,
        8453 as SupportedChainId,
        false,
      );

      if (!smartWallet) {
        return {
          success: true,
          userAddress,
          portfolio: {},
        };
      }

      const [response, earningsResult] = await Promise.all([
        this.httpClient.get<PortfolioDetailed>(
          ENDPOINTS.DATA_PORTFOLIO(smartWallet),
        ),
        this.httpClient
          .dataGet<any>(DATA_ENDPOINTS.ONCHAIN_EARNINGS(smartWallet))
          .catch(() => null),
      ]);

      const convertedResponse = removeUnusedFields(response as any);
      const earningsData = earningsResult?.data || earningsResult;
      const currentEarningsByChain =
        earningsData?.current_earnings_by_chain ?? null;

      const portfolio = enrichPortfolioWithFees(
        convertedResponse,
        currentEarningsByChain,
      );

      return {
        success: true,
        userAddress,
        portfolio,
      };
    } catch (error) {
      throw new Error(`Failed to get portfolio: ${(error as Error).message}`);
    }
  }

  // ============================================================================
  // User Details Methods
  // ============================================================================

  /**
   * Get the authenticated user's profile for an asset.
   *
   * @group Portfolio and execution
   *
   * @remarks Execution API. Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @param asset - Asset slice of the profile to return
   * @defaultValue `"USDC"`
   * @returns User details including smart wallet, chains, and protocols
   *
   * @example
   * ```typescript
   * await sdk.connectAccount(privateKey, chainId);
   * const user = await sdk.getUserDetails();
   * console.log("Smart Wallet:", user.user.smartWallet);
   * console.log("Chains:", user.user.chains);
   * ```
   */
  async getUserDetails(
    asset: SupportedAsset = "USDC",
  ): Promise<UpdateUserProfileResponse> {
    try {
      await this.authenticateUser();

      const response = await this.httpClient.get<any>(ENDPOINTS.USER_ME);

      const internalAsset = convertAssetInternally(asset);
      // Convert strategy from backend format to public format
      const convertedResponse = convertStrategyToPublic(response);

      return {
        success: true,
        agentName: convertedResponse.agentName,
        smartWallet: convertedResponse.smartWallet,
        chains:
          convertedResponse.assetTypeSettings?.[internalAsset]?.chains || [],
        hasActiveSessionKey: convertedResponse.hasActiveSessionKey || false,
        omniAccount: convertedResponse.omniAccount,
        asset: asset,
        autoSelectProtocols:
          convertedResponse.assetTypeSettings?.[internalAsset]
            ?.autoSelectProtocols,
        // `convertStrategyToPublic` only touches the root `strategy` field;
        // the per-asset one is nested and has to be converted here.
        strategy: toPublicStrategyOrUndefined(
          convertedResponse.assetTypeSettings?.[internalAsset]
            ?.rebalanceStrategy,
        ),
        autocompounding:
          convertedResponse.assetTypeSettings?.[internalAsset]?.autocompounding,
        crosschainStrategy:
          convertedResponse.assetTypeSettings?.[internalAsset]
            ?.crosschainStrategy,
        splitting:
          convertedResponse.assetTypeSettings?.[internalAsset]?.splitting,
        minSplits:
          convertedResponse.assetTypeSettings?.[internalAsset]?.minSplits || 0,
        protocols:
          convertedResponse.assetTypeSettings?.[internalAsset]?.protocols || [],
        customization: convertedResponse.customization,
      };
    } catch (error) {
      throw new Error(
        `Failed to get user details: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // TVL & Volume Methods
  // ============================================================================

  /**
   * Get Zyfai's Merkl incentive campaigns on Base with their current APR.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only; SIWE not required.
   *
   * @returns One entry per campaign slot (rZFI, new TVL, season campaign)
   *
   * @example
   * ```typescript
   * const campaigns = await sdk.getBaseMerklCampaigns();
   * for (const c of campaigns.filter((c) => c.isActive)) {
   *   console.log(c.name, `${(c.apr * 100).toFixed(2)}%`);
   * }
   * ```
   */
  async getBaseMerklCampaigns(): Promise<MerklCampaign[]> {
    const ids: BaseMerklCampaignId[] = ["base/rzfi", "base-new-tvl", "base"];
    try {
      const now = Date.now();
      return await Promise.all(
        ids.map(async (id) => {
          const { campaign, currentStats } = await this.httpClient.dataGet<{
            campaign: {
              name: string;
              startDate: string;
              endDate: string;
              totalRewards: number;
              rewardToken: Address;
              dailyRewardAmount: number;
            };
            currentStats: {
              totalTVL: number;
              currentAPR: string;
              activeWallets: number;
            };
          }>(DATA_ENDPOINTS.MERKL_CAMPAIGN_INFO(id));
          return {
            id,
            name: campaign.name,
            apr: Number(currentStats.currentAPR),
            tvlUsd: currentStats.totalTVL,
            activeWallets: currentStats.activeWallets,
            rewardToken: campaign.rewardToken,
            totalRewards: campaign.totalRewards,
            dailyRewardAmount: campaign.dailyRewardAmount,
            startDate: campaign.startDate,
            endDate: campaign.endDate,
            isActive:
              now >= Date.parse(campaign.startDate) &&
              now < Date.parse(campaign.endDate),
          };
        }),
      );
    } catch (error) {
      throw new Error(
        `Failed to get Base Merkl campaigns: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get total value locked (TVL) across all Zyfai accounts.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only; SIWE not required.
   *
   * @returns Total TVL in USD
   *
   * @example
   * ```typescript
   * const tvl = await sdk.getTVL();
   * console.log("Total TVL:", tvl.totalTvl);
   * ```
   */
  async getTVL(): Promise<TVLResponse> {
    try {
      const response = await this.httpClient.get<any>(ENDPOINTS.DATA_TVL);

      return {
        success: true,
        totalTvl: response.total || 0,
      };
    } catch (error) {
      throw new Error(`Failed to get TVL: ${(error as Error).message}`);
    }
  }

  // ============================================================================
  // APY Per Strategy Methods
  // ============================================================================

  /**
   * Get APY per strategy for a specific chain.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param crossChain - Whether to get cross-chain APY (true = omni account, false = simple account)
   * @param days - Time period: 7, 14, or 30
   * @param strategy - Strategy type: "conservative" (default), "aggressive" or "yieldmaxxing"
   * @param chainId - Optional chain ID filter
   * @param tokenSymbol - Optional token symbol filter (e.g. "USDC", "WETH", "WBTC")
   * @returns APY per strategy for a specific chain
   *
   * @example
   * ```typescript
   * const apyPerStrategy = await sdk.getAPYPerStrategy(false, 7, "conservative", 8453, "USDC");
   * console.log("APY per strategy per chain:", apyPerStrategy.data);
   * ```
   */
  async getAPYPerStrategy(
    crossChain: boolean = false,
    days: number = 7,
    strategy: Strategy = "conservative",
    chainId?: number,
    tokenSymbol?: string,
  ): Promise<APYPerStrategyResponse> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.APY_PER_STRATEGY({
          isCrossChain: crossChain,
          days,
          strategy: toDataStrategy(strategy),
          chainId,
          tokenSymbol,
        }),
      );

      // Convert strategy field in each data item from backend format to public format
      const convertedData = convertStrategiesToPublicAndNaming(
        response.data || [],
      ) as any;

      return {
        success: true,
        count: response.count || 0,
        data: convertedData,
      };
    } catch (error) {
      throw new Error(
        `Failed to get APY per strategy: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get total volume across all Zyfai accounts.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param assetType - `"usdc"` (default), `"eth"`, `"eurc"`, or `"usdt"`
   * @returns Cumulative deposit volume, summed in the asset's own units
   * (dollars for `usdc` and `usdt`)
   *
   * @example
   * ```typescript
   * const volume = await sdk.getVolume();
   * const usdtVolume = await sdk.getVolume("usdt");
   * console.log("Total Volume:", volume.volumeInUSD);
   * ```
   */
  async getVolume(
    assetType: VolumeAssetType = "usdc",
  ): Promise<VolumeResponse> {
    try {
      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_VOLUME(assetType),
      );

      return {
        success: true,
        volumeInUSD: response.volumeInUSD || "0",
      };
    } catch (error) {
      throw new Error(`Failed to get volume: ${(error as Error).message}`);
    }
  }

  // ============================================================================
  // Active Wallets Methods
  // ============================================================================

  /**
   * Get active wallets for a specific chain.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param chainId - Chain ID to filter wallets
   * @returns List of active wallets on the specified chain
   *
   * @example
   * ```typescript
   * const wallets = await sdk.getActiveWallets(8453); // Base
   * console.log("Active wallets:", wallets.count);
   * ```
   */
  async getActiveWallets(chainId: number): Promise<ActiveWalletsResponse> {
    try {
      if (!chainId) {
        throw new Error("Chain ID is required");
      }

      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_ACTIVE_WALLETS(chainId),
      );

      const wallets = Array.isArray(response)
        ? response
        : response.wallets || [];

      return {
        success: true,
        chainId,
        wallets: wallets.map((w: any) => ({
          smartWallet: w.smartWallet || w,
          chains: w.chains || [chainId],
          hasBalance: w.hasBalance ?? true,
        })),
        count: wallets.length,
      };
    } catch (error) {
      throw new Error(
        `Failed to get active wallets: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get smart wallets associated with an EOA address.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param eoaAddress - EOA (externally owned account) address
   * @returns List of smart wallets owned by the EOA
   *
   * @example
   * ```typescript
   * const result = await sdk.getSmartWalletByEOA("0x...");
   * console.log("Smart wallets:", result.smartWallets);
   * ```
   */
  async getSmartWalletByEOA(
    eoaAddress: string,
  ): Promise<SmartWalletByEOAResponse> {
    try {
      if (!eoaAddress) {
        throw new Error("EOA address is required");
      }

      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_BY_EOA(eoaAddress),
      );

      // API returns: { agent: "0x...", chains: [...] }
      // Parse smartWallet from different possible field names
      const smartWallet: Address | null = (response.agent as Address) || null;
      const chains: number[] = response.chains || [];

      return {
        success: true,
        eoa: eoaAddress,
        smartWallet,
        chains,
      };
    } catch (error) {
      throw new Error(
        `Failed to get smart wallets by EOA: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // First Topup & History Methods
  // ============================================================================

  /**
   * Get the first topup (deposit) information for a wallet.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param walletAddress - Smart wallet address
   * @param chainId - Chain ID
   * @returns First topup date and details
   *
   * @example
   * ```typescript
   * const firstTopup = await sdk.getFirstTopup("0x...", 8453);
   * console.log("First deposit date:", firstTopup.date);
   * ```
   */
  async getFirstTopup(
    walletAddress: string,
    chainId: number,
  ): Promise<FirstTopupResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }
      if (!chainId) {
        throw new Error("Chain ID is required");
      }

      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_FIRST_TOPUP(walletAddress, chainId),
      );

      return {
        success: true,
        walletAddress,
        date: response.date || response.firstTopup?.date || "",
        amount: response.amount,
        chainId: response.chainId || chainId,
      };
    } catch (error) {
      throw new Error(`Failed to get first topup: ${(error as Error).message}`);
    }
  }

  /**
   * Get transaction history for a wallet.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param walletAddress - Smart wallet address
   * @param chainId - Chain ID
   * @param options - Optional pagination, date, and assetType filters
   * @returns Transaction history
   *
   * @example
   * ```typescript
   * const history = await sdk.getHistory("0x...", 8453, {
   *   limit: 50,
   *   assetType: "eth",
   * });
   * history.data.forEach(tx => console.log(tx.type, tx.amount));
   * ```
   */
  async getHistory(
    walletAddress: string,
    chainId: SupportedChainId,
    options?: {
      limit?: number;
      offset?: number;
      fromDate?: string;
      toDate?: string;
      assetType?: HistoryAssetType;
      /** Mark async rebalance request, claim, and redeploy rows as rebalance. */
      rebalanceLegs?: boolean;
    },
  ): Promise<HistoryResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }
      if (!chainId) {
        throw new Error("Chain ID is required");
      }

      let endpoint = ENDPOINTS.DATA_HISTORY(
        walletAddress,
        chainId,
        options?.assetType,
      );
      if (options?.limit) endpoint += `&limit=${options.limit}`;
      if (options?.offset) endpoint += `&offset=${options.offset}`;
      if (options?.fromDate) endpoint += `&fromDate=${options.fromDate}`;
      if (options?.toDate) endpoint += `&toDate=${options.toDate}`;
      if (options?.rebalanceLegs) endpoint += `&rebalanceLegs=true`;

      const response = await this.httpClient.get<any>(endpoint);

      // Convert strategy field in each history entry from backend format to public format
      const convertedData = convertStrategiesToPublic<HistoryEntry>(
        response.data || [],
      ).map((entry) =>
        entry.rebalanceLog
          ? {
              ...entry,
              rebalanceLog: enrichRebalanceLog(entry.rebalanceLog),
            }
          : entry,
      );

      return {
        success: true,
        walletAddress,
        data: convertedData,
        total: response.total || 0,
      };
    } catch (error) {
      throw new Error(`Failed to get history: ${(error as Error).message}`);
    }
  }

  // ============================================================================
  // Onchain Earnings Methods (Data API v2)
  // ============================================================================

  /**
   * Get onchain earnings for a wallet.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * Includes gross totals plus net-of-fee totals:
   * `totalEarningsByTokenWithFee = (lifetime + unrealized + current) × (1 - feeRate)`.
   * Ledger buckets are gross, so the keep-rate applies to all three.
   *
   * @param walletAddress - Smart wallet address
   * @returns Onchain earnings data with per-token breakdowns
   *
   * @example
   * ```typescript
   * const earnings = await sdk.getOnchainEarnings("0x...");
   * console.log("Total USDC:", earnings.data.totalEarningsByToken["USDC"]);
   * console.log("Net USDC:", earnings.data.totalEarningsByTokenWithFee["USDC"]);
   * console.log("Total on Arbitrum:", earnings.data.totalEarningsByChain?.["42161"]);
   * ```
   */
  async getOnchainEarnings(
    walletAddress: string,
  ): Promise<OnchainEarningsResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }

      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.ONCHAIN_EARNINGS(walletAddress),
      );

      const data = response.data || response;
      const withFee = enrichOnchainEarningsTotals(data);

      return {
        success: true,
        data: {
          walletAddress,
          totalEarningsByToken: data.total_earnings_by_token || {},
          totalEarningsByChain: data.total_earnings_by_chain || {},
          totalEarningsByTokenWithFee: withFee.totalEarningsByTokenWithFee,
          totalEarningsByChainWithFee: withFee.totalEarningsByChainWithFee,
          lastCheckTimestamp: data.last_check_timestamp,
          lastLogDate: data.last_log_date,
        },
      };
    } catch (error) {
      throw new Error(
        `Failed to get onchain earnings: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Calculate/refresh onchain earnings for a wallet
   * This triggers a recalculation of earnings on the backend.
   * Response shape matches `getOnchainEarnings` (includes `*WithFee` nets).
   *
   * @param walletAddress - Smart wallet address
   * @returns Updated onchain earnings data with per-token breakdowns
   *
   * @example
   * ```typescript
   * const earnings = await sdk.calculateOnchainEarnings("0x...");
   * console.log("Total USDC:", earnings.data.totalEarningsByToken["USDC"]);
   * console.log("Net USDC:", earnings.data.totalEarningsByTokenWithFee["USDC"]);
   * ```
   */
  async calculateOnchainEarnings(
    walletAddress: string,
  ): Promise<OnchainEarningsResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }

      const response = await this.httpClient.dataPost<any>(
        DATA_ENDPOINTS.CALCULATE_ONCHAIN_EARNINGS(walletAddress),
        {},
      );

      const data = response.data || response;
      const withFee = enrichOnchainEarningsTotals(data);

      return {
        success: true,
        data: {
          walletAddress,
          totalEarningsByToken: data.total_earnings_by_token || {},
          totalEarningsByChain: data.total_earnings_by_chain || {},
          totalEarningsByTokenWithFee: withFee.totalEarningsByTokenWithFee,
          totalEarningsByChainWithFee: withFee.totalEarningsByChainWithFee,
          lastCheckTimestamp: data.last_check_timestamp,
          lastLogDate: data.last_log_date,
        },
      };
    } catch (error) {
      throw new Error(
        `Failed to calculate onchain earnings: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get daily earnings for a wallet within a date range (V2)
   *
   * Reads from `user_onchain_daily_earnings_v2`. Each entry exposes
   * per-chain per-token maps for current / lifetime / unrealized / total
   * earnings plus a daily total delta (gross and fee-exclusive).
   *
   * `daily_total_delta_by_token_withoutFee` is computed by the SDK, not the
   * API: it is `daily_total_delta_by_token × (1 - feeRate)`.
   *
   * @param walletAddress - Smart wallet address
   * @param startDate - Start date (YYYY-MM-DD format)
   * @param endDate - End date (YYYY-MM-DD format)
   * @returns Daily earnings breakdown
   *
   * @example
   * ```typescript
   * const daily = await sdk.getDailyEarnings("0x...", "2024-01-01", "2024-01-31");
   * daily.data.forEach(d => {
   *   // d.total_earnings_by_token = { "8453": { "USDC": "143.10" } }
   *   console.log(d.snapshot_date, d.total_earnings_by_token);
   *   console.log("Delta without fee:", d.daily_total_delta_by_token_withoutFee);
   * });
   * ```
   */
  async getDailyEarnings(
    walletAddress: string,
    startDate?: string,
    endDate?: string,
  ): Promise<DailyEarningsResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }

      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.DAILY_EARNINGS(walletAddress, startDate, endDate),
      );

      const data = (response.data || []).map((entry: any) =>
        enrichDailyEarningWithoutFee({
          snapshot_date: entry.snapshot_date,
          current_earnings_by_token: entry.current_earnings_by_token || {},
          lifetime_earnings_by_token: entry.lifetime_earnings_by_token || {},
          unrealized_earnings_by_token:
            entry.unrealized_earnings_by_token || {},
          total_earnings_by_token: entry.total_earnings_by_token || {},
          daily_total_delta_by_token: entry.daily_total_delta_by_token || {},
          created_at: entry.created_at,
        } as DailyEarning),
      );

      return {
        success: true,
        walletAddress,
        data,
        count: response.count || 0,
        filters: {
          startDate: startDate || null,
          endDate: endDate || null,
        },
      };
    } catch (error) {
      throw new Error(
        `Failed to get daily earnings: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // Opportunities Methods (Data API v2)
  // ============================================================================

  /**
   * Get conservative (low-risk) yield opportunities.
   *
   * Omitting `status` requests live pools only. Pass `"not_live"` for retired pools.
   *
   * @group Analytics and opportunities
   *
   * @remarks Data API. Partner API key only.
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns List of conservative yield opportunities
   *
   * @example
   * ```typescript
   * const opportunities = await sdk.getConservativeOpportunities(8453, "USDC");
   * opportunities.data.forEach(o => console.log(o.protocolName, o.apy));
   * ```
   */
  async getConservativeOpportunities(
    chainId?: number,
    asset?: string,
    status?: "live" | "not_live",
  ): Promise<OpportunitiesResponse> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_SAFE(chainId, asset, status),
      );

      const data = response.data || response || [];

      return {
        success: true,
        chainId,
        strategyType: "conservative",
        data: Array.isArray(data)
          ? data.map((o: any) => ({
              id: o.id,
              protocolId: o.protocol_id || o.protocolId,
              protocolName: o.protocol_name || o.protocolName,
              poolName: o.pool_name || o.poolName,
              chainId: o.chain_id || o.chainId,
              apy: o.combined_apy || 0,
              tvl: o.tvl || o.zyfiTvl,
              asset: o.asset || o.underlying_token,
              risk: o.risk,
              strategyType: "conservative",
              status: o.status,
            }))
          : [],
      };
    } catch (error) {
      throw new Error(
        `Failed to get safe opportunities: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get balanced (high-risk, high-reward) yield opportunities.
   *
   * Omitting `status` requests live pools only. Pass `"not_live"` for retired pools.
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns List of balanced opportunities
   *
   * @example
   * ```typescript
   * const opportunities = await sdk.getBalancedOpportunities(8453, "WETH");
   * opportunities.data.forEach(o => console.log(o.protocolName, o.apy));
   * ```
   */
  async getBalancedOpportunities(
    chainId?: number,
    asset?: string,
    status?: "live" | "not_live",
  ): Promise<OpportunitiesResponse> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_DEGEN(chainId, asset, status),
      );

      const data = response.data || response || [];

      return {
        success: true,
        chainId,
        strategyType: "balanced",
        data: Array.isArray(data)
          ? data.map((o: any) => ({
              id: o.id,
              protocolId: o.protocol_id || o.protocolId,
              protocolName: o.protocol_name || o.protocolName,
              poolName: o.pool_name || o.poolName,
              chainId: o.chain_id || o.chainId,
              apy: o.combined_apy || 0,
              tvl: o.tvl || o.zyfiTvl,
              asset: o.asset || o.underlying_token,
              risk: o.risk,
              strategyType: "balanced",
              status: o.status,
            }))
          : [],
      };
    } catch (error) {
      throw new Error(
        `Failed to get balanced opportunities: ${(error as Error).message}`,
      );
    }
  }

  /**
   * @deprecated Use {@link getBalancedOpportunities} instead. Retains the
   *   pre-rename `getAggressiveOpportunities` entry point; same HTTP request as
   *   balanced, with legacy `strategyType: "aggressive"` on the response and rows.
   */
  async getAggressiveOpportunities(
    chainId?: number,
    asset?: string,
    status?: "live" | "not_live",
  ): Promise<OpportunitiesResponse> {
    const result = await this.getBalancedOpportunities(chainId, asset, status);
    return {
      ...result,
      strategyType: "aggressive",
      data: result.data.map((o) => ({ ...o, strategyType: "aggressive" })),
    };
  }

  /**
   * Get advanced yield opportunities — pools reachable only with the
   * `"advanced"` strategy, including protocols whose withdrawals are
   * asynchronous (Ipor, Superform). Exiting these pools takes about a day
   * on Ipor and three on Superform; track the redemption through
   * `getPortfolio().portfolio.pendingAsyncWithdrawals`.
   *
   * Omitting `status` requests live pools only. Pass `"not_live"` for retired pools.
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH")
   * @returns List of advanced opportunities
   *
   * @example
   * ```typescript
   * const opportunities = await sdk.getAdvancedOpportunities(8453);
   * opportunities.data.forEach(o => console.log(o.protocolName, o.apy));
   * ```
   */
  async getAdvancedOpportunities(
    chainId?: number,
    asset?: string,
    status?: "live" | "not_live",
  ): Promise<OpportunitiesResponse> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_ASYNC(chainId, asset, status),
      );

      const data = response.data || response || [];

      return {
        success: true,
        chainId,
        strategyType: "advanced",
        data: Array.isArray(data)
          ? data.map((o: any) => ({
              id: o.id,
              protocolId: o.protocol_id || o.protocolId,
              protocolName: o.protocol_name || o.protocolName,
              poolName: o.pool_name || o.poolName,
              chainId: o.chain_id || o.chainId,
              apy: o.combined_apy || 0,
              tvl: o.tvl || o.zyfiTvl,
              asset: o.asset || o.underlying_token,
              risk: o.risk,
              strategyType: "advanced",
              status: o.status,
            }))
          : [],
      };
    } catch (error) {
      throw new Error(
        `Failed to get advanced opportunities: ${(error as Error).message}`,
      );
    }
  }

  /**
   * @deprecated Use {@link getAdvancedOpportunities} instead. Retains the
   *   pre-rename `getAsyncOpportunities` entry point; same HTTP request as
   *   advanced, with legacy `strategyType: "yieldmaxxing"` on the response and rows.
   */
  async getAsyncOpportunities(
    chainId?: number,
    asset?: string,
    status?: "live" | "not_live",
  ): Promise<OpportunitiesResponse> {
    const result = await this.getAdvancedOpportunities(chainId, asset, status);
    return {
      ...result,
      strategyType: "yieldmaxxing",
      data: result.data.map((o) => ({ ...o, strategyType: "yieldmaxxing" })),
    };
  }

  /**
   * Get active conservative opportunities (status = "live") with risk and utilization data
   * Returns pool info, liquidity depth (true if > 1M), utilization rate, stability metrics, avg APY, and collateral
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns Active conservative opportunities with risk data
   *
   * @example
   * ```typescript
   * const opps = await sdk.getActiveConservativeOppsRisk(8453);
   * console.log(JSON.stringify(opps, null, 2));
   * ```
   */
  async getActiveConservativeOppsRisk(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_SAFE(chainId, asset),
      );

      const data = response.data || response || [];
      const active = Array.isArray(data)
        ? data
            .filter((o: any) => o.status === "live")
            .map((o: any) => {
              const tvl = o.tvl || 0;
              const liquidity = o.liquidity || 0;
              const utilizationRate = tvl > 0 ? (tvl - liquidity) / tvl : 0;

              return {
                poolName: o.pool_name,
                protocolName: o.protocol_name,
                chainId: o.chain_id,
                liquidityDepth:
                  liquidity > 10_000_000
                    ? "deep"
                    : liquidity > 1_000_000
                    ? "moderate"
                    : "shallow",
                utilizationRate: Math.round(utilizationRate * 10000) / 100,
                tvlStability: o.isTvlStable ?? null,
                apyStability: o.isApyStable30Days ?? null,
                tvlApyCombinedRisk: o.isApyTvlStable ?? null,
                avgCombinedApy7d: o.averageCombinedApy7Days ?? null,
                avgCombinedApy15d: o.averageCombinedApy15Days ?? null,
                avgCombinedApy30d: o.averageCombinedApy30Days ?? null,
                collateralSymbols: o.collateral_symbols || [],
                tvlUsd: tvl,
                strategyType: "safe" as const,
              };
            })
        : [];

      return active;
    } catch (error) {
      throw new Error(
        `Failed to get active conservative opportunities risk: ${
          (error as Error).message
        }`,
      );
    }
  }

  /**
   * Get active aggressive opportunities (status = "live") with risk and utilization data
   * Returns pool info, liquidity depth (true if > 1M), utilization rate, stability metrics, avg APY, and collateral
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns Active aggressive opportunities with risk data
   *
   * @example
   * ```typescript
   * const opps = await sdk.getActiveAggressiveOppsRisk(8453);
   * console.log(JSON.stringify(opps, null, 2));
   * ```
   */
  async getActiveAggressiveOppsRisk(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_DEGEN(chainId, asset),
      );

      const data = response.data || response || [];
      const active = Array.isArray(data)
        ? data
            .filter((o: any) => o.status === "live")
            .map((o: any) => {
              const tvl = o.tvl || 0;
              const liquidity = o.liquidity || 0;
              const utilizationRate = tvl > 0 ? (tvl - liquidity) / tvl : 0;

              return {
                poolName: o.pool_name,
                protocolName: o.protocol_name,
                chainId: o.chain_id,
                liquidityDepth:
                  liquidity > 10_000_000
                    ? "deep"
                    : liquidity > 1_000_000
                    ? "moderate"
                    : "shallow",
                utilizationRate: Math.round(utilizationRate * 10000) / 100,
                tvlStability: o.isTvlStable ?? null,
                apyStability: o.isApyStable30Days ?? null,
                tvlApyCombinedRisk: o.isApyTvlStable ?? null,
                avgCombinedApy7d: o.averageCombinedApy7Days ?? null,
                avgCombinedApy15d: o.averageCombinedApy15Days ?? null,
                avgCombinedApy30d: o.averageCombinedApy30Days ?? null,
                collateralSymbols: o.collateral_symbols || [],
                tvlUsd: tvl,
                strategyType: "degen" as const,
              };
            })
        : [];

      return active;
    } catch (error) {
      throw new Error(
        `Failed to get active aggressive opportunities risk: ${
          (error as Error).message
        }`,
      );
    }
  }

  /**
   * Get conservative pool status with derived health, risk, APY trend, and yield consistency
   * Builds on getActiveConservativeOppsRisk and computes higher-level status indicators
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns Conservative pools with status data
   */
  async getConservativePoolStatus(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    const pools = await this.getActiveConservativeOppsRisk(chainId, asset);
    return this.withAssessment(pools);
  }

  /**
   * Get aggressive pool status with derived health, risk, APY trend, and yield consistency
   * Builds on getActiveAggressiveOppsRisk and computes higher-level status indicators
   *
   * @param chainId - Optional chain ID filter
   * @param asset - Optional asset filter (e.g. "USDC", "WETH", "WBTC")
   * @returns Aggressive pools with status data
   */
  async getAggressivePoolStatus(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    const pools = await this.getActiveAggressiveOppsRisk(chainId, asset);
    return this.withAssessment(pools);
  }

  private derivePoolStatus(p: any) {
    // Risk level: count negative signals
    let riskSignals = 0;
    if (p.tvlStability === false) riskSignals++;
    if (p.apyStability === false) riskSignals++;
    if (p.tvlApyCombinedRisk === false) riskSignals++;
    if (p.liquidityDepth === "shallow") riskSignals++;
    if (p.utilizationRate > 90) riskSignals++;

    const riskLevel =
      riskSignals >= 3 ? "high" : riskSignals >= 1 ? "medium" : "low";

    // Health score: combine stability flags + liquidity
    const stabilityScore =
      (p.tvlStability === true ? 1 : 0) +
      (p.apyStability === true ? 1 : 0) +
      (p.tvlApyCombinedRisk === true ? 1 : 0);
    const liquidityBonus =
      p.liquidityDepth === "deep"
        ? 1
        : p.liquidityDepth === "moderate"
        ? 0.5
        : 0;
    const healthTotal = stabilityScore + liquidityBonus;

    const healthScore =
      healthTotal >= 3 ? "healthy" : healthTotal >= 1.5 ? "moderate" : "risky";

    // APY trend: compare 7d vs 30d
    const apy7d = p.avgCombinedApy7d;
    const apy30d = p.avgCombinedApy30d;
    let apyTrend: string = "stable";
    if (apy7d != null && apy30d != null && apy30d !== 0) {
      const change = (apy7d - apy30d) / apy30d;
      if (change > 0.1) apyTrend = "rising";
      else if (change < -0.1) apyTrend = "falling";
    }

    // Yield consistency: spread between 7d and 30d
    let yieldConsistency: string = "consistent";
    if (apy7d != null && apy30d != null && apy30d !== 0) {
      const spread = Math.abs(apy7d - apy30d) / apy30d;
      if (spread > 0.3) yieldConsistency = "volatile";
      else if (spread > 0.1) yieldConsistency = "mixed";
    }

    return {
      poolName: p.poolName,
      protocolName: p.protocolName,
      chainId: p.chainId,
      healthScore,
      riskLevel,
      apyTrend,
      yieldConsistency,
      liquidityDepth: p.liquidityDepth,
      avgCombinedApy7d: p.avgCombinedApy7d,
    };
  }

  private async withAssessment(pools: any[]): Promise<any[]> {
    const statuses = await this.getCollateralStatuses();
    return pools.map((pool) => ({
      ...this.derivePoolStatus(pool),
      assessment: assessPool(pool, statuses),
    }));
  }

  /**
   * Active advanced (async) pools with the same risk fields as the other tiers.
   */
  async getActiveAdvancedOppsRisk(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    try {
      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.OPPORTUNITIES_ASYNC(chainId, asset),
      );
      const data = response.data || response || [];
      if (!Array.isArray(data)) return [];
      return data
        .filter((o: any) => o.status === "live")
        .map((o: any) => {
          const tvl = o.tvl || 0;
          const liquidity = o.liquidity || 0;
          const utilizationRate = tvl > 0 ? (tvl - liquidity) / tvl : 0;
          return {
            poolName: o.pool_name,
            protocolName: o.protocol_name,
            chainId: o.chain_id,
            liquidityDepth:
              liquidity > 10_000_000
                ? "deep"
                : liquidity > 1_000_000
                ? "moderate"
                : "shallow",
            utilizationRate: Math.round(utilizationRate * 10000) / 100,
            tvlStability: o.isTvlStable ?? null,
            apyStability: o.isApyStable30Days ?? null,
            tvlApyCombinedRisk: o.isApyTvlStable ?? null,
            avgCombinedApy7d: o.averageCombinedApy7Days ?? null,
            avgCombinedApy15d: o.averageCombinedApy15Days ?? null,
            avgCombinedApy30d: o.averageCombinedApy30Days ?? null,
            collateralSymbols: o.collateral_symbols || [],
            tvlUsd: tvl,
            strategyType: "async" as const,
          };
        });
    } catch (error) {
      throw new Error(
        `Failed to get active advanced opportunities risk: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Advanced pool status, including the dashboard-style assessment.
   */
  async getAdvancedPoolStatus(
    chainId?: number,
    asset?: string,
  ): Promise<any> {
    const pools = await this.getActiveAdvancedOppsRisk(chainId, asset);
    return this.withAssessment(pools);
  }

  /**
   * Collateral review tiers from defi-api, keyed by upper-case ticker.
   */
  async getCollateralStatuses(): Promise<Record<string, CollateralTier>> {
    const response = await this.httpClient.dataGet<any>(
      DATA_ENDPOINTS.COLLATERAL_STATUS,
    );
    const rows = Array.isArray(response?.data) ? response.data : [];
    const statuses: Record<string, CollateralTier> = {};
    for (const row of rows) {
      if (typeof row?.symbol !== "string" || typeof row?.status !== "string") {
        continue;
      }
      statuses[row.symbol.toUpperCase()] = row.status as CollateralTier;
    }
    return statuses;
  }

  /**
   * Fleet pool-risk rows (collateral drift and Hexens failures).
   */
  async getPoolRisk(options?: {
    chainId?: number;
    strategy?: "safe" | "degen";
    driftOnly?: boolean;
  }): Promise<any> {
    return this.httpClient.dataGet(
      DATA_ENDPOINTS.POOL_RISK(options),
    );
  }

  /**
   * Strategy Sharpe snapshots. Does not refresh them.
   */
  async getStrategyRiskMetrics(
    days = 30,
    riskFreeRate = 0.05,
  ): Promise<any> {
    return this.httpClient.dataGet(
      DATA_ENDPOINTS.RISK_METRICS_STRATEGIES(days, riskFreeRate),
    );
  }

  /**
   * Volatility, max drawdown, and Sharpe for one pool, without time series.
   * The upstream GETs read a JSON body; this sends that body.
   */
  async getPoolRiskMetrics(params: {
    chainId: number;
    protocolName: string;
    poolName: string;
  }): Promise<{
    volatility: unknown;
    maxDrawdown: unknown;
    sharpeRatio: unknown;
  }> {
    const body = {
      chainId: params.chainId,
      protocolName: params.protocolName,
      poolName: params.poolName,
    };
    const [volatility, maxDrawdown, sharpeRatio] = await Promise.all([
      this.httpClient.dataGet(DATA_ENDPOINTS.RISK_METRICS_VOLATILITY, { data: body }),
      this.httpClient.dataGet(DATA_ENDPOINTS.RISK_METRICS_MAX_DRAWDOWN, { data: body }),
      this.httpClient.dataGet(DATA_ENDPOINTS.RISK_METRICS_SHARPE, { data: body }),
    ]);
    return {
      volatility: stripRiskMetricSeries(volatility),
      maxDrawdown: stripRiskMetricSeries(maxDrawdown),
      sharpeRatio: stripRiskMetricSeries(sharpeRatio),
    };
  }

  /**
   * Recent depeg and liquidity events. `degraded` is true when the buffer is down.
   */
  async getRecentRiskEvents(options?: {
    since?: string;
    type?: string;
  }): Promise<any> {
    return this.httpClient.dataGet(DATA_ENDPOINTS.RISK_EVENTS(options));
  }

  // ============================================================================
  // APY History Methods (Data API v2)
  // ============================================================================

  /**
   * Get daily APY history with weighted average for a wallet
   *
   * @param walletAddress - Smart wallet address
   * @param days - Period: "7D", "14D", "30D", "60D", "120D", or "180D" (default: "7D")
   * @returns Daily APY history with per-position breakdowns and weighted averages
   *
   * @example
   * ```typescript
   * const apyHistory = await sdk.getDailyApyHistory("0x...", "30D");
   * console.log("Weighted APY after fee:", apyHistory.weightedApyAfterFee); // { "USDC": 4.64, "WETH": 1.94 }
   * ```
   */
  async getDailyApyHistory(
    walletAddress: string,
    days: DailyApyHistoryPeriod = "7D",
  ): Promise<DailyApyHistoryResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }

      const response = await this.httpClient.dataGet<any>(
        DATA_ENDPOINTS.DAILY_APY_HISTORY_WEIGHTED(walletAddress, days),
      );

      const data = response.data || response;
      const rawHistory = data.history || {};
      const history = Object.fromEntries(
        Object.entries(rawHistory).map(([date, entry]) => {
          const day = entry as DailyApyEntry;
          return [
            date,
            {
              ...day,
              positions: (day.positions || []).map(enrichApyPosition),
            },
          ];
        }),
      );

      return {
        success: true,
        walletAddress,
        history,
        totalDays: data.total_days || data.totalDays || 0,
        requestedDays: data.requested_days || data.requestedDays,
        weightedApyWithRzfiAfterFee:
          data.average_final_weighted_apy_after_fee_with_rzfi,
        weightedApyAfterFee: data.average_final_weighted_apy_after_fee,
        averageRzfiMerklApr: data.average_rzfi_merkl_apr,
        weightedApyAfterFeeByChain:
          data.average_final_weighted_apy_after_fee_by_chain,
        weightedApyWithRzfiAfterFeeByChain:
          data.average_final_weighted_apy_after_fee_with_rzfi_by_chain,
      };
    } catch (error) {
      throw new Error(
        `Failed to get daily APY history: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // Rebalance Methods
  // ============================================================================

  /**
   * Get rebalance frequency/tier for a wallet
   * Determines how often the wallet can be rebalanced based on tier
   *
   * @param walletAddress - Smart wallet address
   * @returns Rebalance frequency tier and details
   *
   * @example
   * ```typescript
   * const frequency = await sdk.getRebalanceFrequency("0x...");
   * console.log("Tier:", frequency.tier);
   * console.log("Max rebalances/day:", frequency.frequency);
   * ```
   */
  async getRebalanceFrequency(
    walletAddress: string,
  ): Promise<RebalanceFrequencyResponse> {
    try {
      if (!walletAddress) {
        throw new Error("Wallet address is required");
      }

      const response = await this.httpClient.get<any>(
        ENDPOINTS.DATA_REBALANCE_FREQUENCY(walletAddress),
      );

      return {
        success: true,
        walletAddress,
        tier: response.tier || "standard",
        frequency: response.frequency || response.rebalanceFrequency || 1,
        description: response.description,
      };
    } catch (error) {
      throw new Error(
        `Failed to get rebalance frequency: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // SDK Key Methods
  // ============================================================================

  /**
   * Get allowed wallets for the current SDK API key
   * Returns the list of smart wallet addresses created via this SDK key
   *
   * @returns List of allowed wallet addresses with metadata
   *
   * @example
   * ```typescript
   * const result = await sdk.getSdkAllowedWallets();
   * console.log("Allowed wallets:", result.allowedWallets);
   * console.log("Total count:", result.metadata.walletsCount);
   * ```
   */
  async getSdkAllowedWallets(): Promise<{
    success: boolean;
    allowedWallets: Address[];
    metadata: {
      sdkKeyId: string;
      clientName: string;
      walletsCount: number;
    };
  }> {
    try {
      const response = await this.httpClient.get<any>(
        ENDPOINTS.SDK_ALLOWED_WALLETS,
      );

      return {
        success: response.success || true,
        allowedWallets: response.allowedWallets || [],
        metadata: response.metadata || {
          sdkKeyId: "",
          clientName: "",
          walletsCount: 0,
        },
      };
    } catch (error) {
      throw new Error(
        `Failed to get SDK allowed wallets: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get total TVL for all wallets under the current SDK API key
   * This method calculates the total value locked across all wallets created via this SDK key
   *
   * @returns SDK key TVL information including allowed wallets and their individual/total TVL
   *
   * @example
   * ```typescript
   * const sdkTvl = await sdk.getSdkKeyTVL();
   * console.log("Total TVL across all SDK wallets:", sdkTvl.totalTvl);
   * console.log("Number of wallets:", sdkTvl.allowedWallets.length);
   * console.log("TVL by wallet:", sdkTvl.tvlByWallet);
   * ```
   */
  async getSdkKeyTVL(): Promise<SdkKeyTVLResponse> {
    try {
      const response = await this.httpClient.get<any>(ENDPOINTS.SDK_TVL);

      return {
        success: response.success || true,
        allowedWallets: response.allowedWallets || [],
        totalTvl: response.totalTvl || 0,
        totalVolume: response.totalVolume || 0,
        tvlByWallet: response.tvlByWallet || [],
        metadata: response.metadata || {
          sdkKeyId: "",
          clientName: "",
          walletsCount: 0,
        },
      };
    } catch (error) {
      throw new Error(`Failed to get SDK key TVL: ${(error as Error).message}`);
    }
  }

  // ============================================================================
  // Protocol/Pool Customization
  // ============================================================================

  /**
   * Configure protocol and pool customizations in batch.
   *
   * Allows granular control over which pools to use for each protocol on each chain.
   * This is useful for advanced users who want to target specific pools with desired APY/risk profiles.
   *
   * @group Customization and simulation
   *
   * @remarks Execution API. Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @param customizations - Array of customization configurations
   * @returns Response indicating success
   *
   * @example
   * ```typescript
   * // Configure multiple protocols across different chains
   * await sdk.customizeBatch([
   *   {
   *     protocolId: "protocol-uuid-1",
   *     pools: ["USDC Pool", "WETH Pool"],
   *     chainId: 8453,  // Base
   *     autoselect: false
   *   },
   *   {
   *     protocolId: "protocol-uuid-1",
   *     pools: ["USDC Vault"],
   *     chainId: 42161,  // Arbitrum
   *     autoselect: false
   *   },
   *   {
   *     protocolId: "protocol-uuid-2",
   *     pools: [],  // Empty array when autoselect is true
   *     chainId: 8453,
   *     autoselect: true  // Let engine auto-select best pools
   *   }
   * ]);
   * ```
   */
  /**
   * Get persisted per-asset-type management settings (strategy, chains, protocols).
   *
   * @group Agent management
   */
  async getAssetTypeSettings(): Promise<AssetTypeSettingsRow[]> {
    await this.authenticateUser();
    return this.httpClient.get(ENDPOINTS.USER_ASSET_TYPE_SETTINGS);
  }

  /** Discover indicative Base cbBTC/USDC carry routes. Partner key only; not a promise of execution. */
  async getCarryOpportunities(params: { ltv: number; strategy: CarryStrategy }): Promise<CarryOption[]> {
    const response = await this.httpClient.dataGet<{ data: CarryOption[] }>(carryOptionsPath(params.ltv, params.strategy));
    if (!Array.isArray(response.data)) throw new Error("Unexpected carry opportunities response");
    return response.data;
  }

  private async assertCarryOwner(userAddress: string): Promise<void> {
    await this.authenticateUser();
    if (!this.sessionEoa || !isAddressEqual(getAddress(userAddress), this.sessionEoa)) {
      throw new Error("Carry requires the authenticated owner address");
    }
    if (this.sessionChannel === "agent") {
      throw new Error("Carry requires owner authentication; use the Zyfai carry page");
    }
  }

  /** Read the owner's carry book separately from normal yield positions. */
  async getCarryPosition(userAddress: string): Promise<CarrySettings> {
    await this.assertCarryOwner(userAddress);
    const response = await this.httpClient.get<{ cbbtc_carry: CarrySettings }>(ENDPOINTS.USER_CARRY);
    if (!response.cbbtc_carry) throw new Error("Unexpected carry settings response");
    return response.cbbtc_carry;
  }

  /**
   * Reserve a Base cbBTC carry deposit and build unsigned transfer calldata.
   * The integrator must persist the reference before signing, and use registerCarryDeposit
   * after confirmation. Never send this transfer through the ordinary deposit path.
   * Requires a ready agent wallet and explicit consent to borrowing and liquidation risk.
   */
  async prepareCarryDeposit(params: {
    userAddress: string;
    amount: string;
    ltv: number;
    acknowledgeLiquidationRisk: true;
  }): Promise<PreparedCarryDeposit> {
    assertCarryAmount(params.amount);
    assertCarryLtv(params.ltv);
    if (params.acknowledgeLiquidationRisk !== true) throw new Error("Explicit carry risk acknowledgement is required");
    await this.assertCarryOwner(params.userAddress);
    const userAddress = getAddress(params.userAddress);
    const me = await this.httpClient.get<{ smartWallet?: Address; hasActiveSessionKey?: boolean }>(ENDPOINTS.USER_ME);
    if (!me.smartWallet || !me.hasActiveSessionKey) throw new Error("A ready agent wallet and active session are required");
    const safeAddress = getAddress(me.smartWallet);
    const chain = getChainConfig(CARRY_CHAIN_ID, this.rpcUrls);
    if (!(await isSafeDeployed(safeAddress, chain.publicClient))) throw new Error("Agent wallet must be deployed on Base");
    const current = await this.getCarryPosition(userAddress);
    if (current.position) throw new Error("A carry book already exists; resume or redeem it before creating another");
    const position = await this.httpClient.post<CarryPosition>(ENDPOINTS.USER_CARRY, { amount: params.amount, ltv: params.ltv });
    const reference: CarryDepositReference = {
      userAddress, chainId: CARRY_CHAIN_ID, carryPositionId: position.id,
      amount: params.amount, safeAddress, tokenAddress: CARRY_TOKEN_ADDRESS,
    };
    assertCarryReference(reference, position);
    if (position.status !== "awaiting_funds") throw new Error("Carry reservation is not awaiting funds");
    return {
      position, reference,
      transfer: {
        to: CARRY_TOKEN_ADDRESS,
        data: encodeFunctionData({ abi: ERC20_ABI, functionName: "transfer", args: [safeAddress, BigInt(params.amount)] }),
        value: "0",
      },
    };
  }

  /**
   * Register a confirmed owner-signed transfer with its original carry reservation.
   * Retry the same reference and hash on failure; never broadcast another transfer.
   * The response tracks custody credit, not completion of the carry investment.
   */
  async registerCarryDeposit(reference: CarryDepositReference, txHash: string): Promise<CarryDepositRegistration> {
    assertCarryAmount(reference.amount);
    if (reference.chainId !== CARRY_CHAIN_ID || !isAddressEqual(reference.tokenAddress, CARRY_TOKEN_ADDRESS) ||
        !reference.carryPositionId || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new Error("Invalid carry deposit reference or transaction hash");
    await this.assertCarryOwner(reference.userAddress);
    const me = await this.httpClient.get<{ smartWallet?: Address }>(ENDPOINTS.USER_ME);
    if (!me.smartWallet || !isAddressEqual(me.smartWallet, reference.safeAddress)) throw new Error("Carry reference does not match the owner's agent wallet");
    // Verify the exact owner-to-agent transfer before registration. A Safe
    // transaction hash must be the executed chain transaction, not safeTxHash.
    const receipt = await getChainConfig(CARRY_CHAIN_ID, this.rpcUrls).publicClient.getTransactionReceipt({ hash: txHash as Hex });
    if (receipt.status !== "success") throw new Error("Carry transfer did not succeed");
    const transfers = parseEventLogs({ abi: parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]), eventName: "Transfer", logs: receipt.logs, strict: true });
    const matches = transfers.filter((log) => isAddressEqual(log.address, CARRY_TOKEN_ADDRESS) &&
      isAddressEqual(log.args.from, reference.userAddress) &&
      isAddressEqual(log.args.to, reference.safeAddress) && log.args.value === BigInt(reference.amount));
    if (matches.length !== 1) throw new Error("Expected exactly one confirmed cbBTC transfer matching the carry reference");
    return this.httpClient.post<CarryDepositRegistration>(ENDPOINTS.LOG_DEPOSIT, {
      chainId: CARRY_CHAIN_ID, transaction: txHash, token: CARRY_TOKEN_ADDRESS,
      amount: reference.amount, carryPositionId: reference.carryPositionId,
    });
  }

  /**
   * Request a full carry redemption to the owner, or cancel an unfunded reservation.
   * A successful response only acknowledges the request; poll getCarryPosition.
   * Never cancel a reservation if a transfer has been broadcast or may still land.
   */
  async redeemCarryPosition(params: { userAddress: string; carryPositionId: string; confirm: true }): Promise<{ success: boolean; message: string }> {
    if (params.confirm !== true) throw new Error("Explicit carry redemption confirmation is required");
    const settings = await this.getCarryPosition(params.userAddress);
    if (!settings.position || settings.position.id !== params.carryPositionId) throw new Error("Carry position changed; refresh before redeeming");
    if (settings.position.status === "awaiting_funds") throw new Error("Unfunded reservations must be cancelled on the carry page after checking for pending transfers");
    if (settings.position.status !== "open") throw new Error("Carry position is not open; wait for settlement");
    return this.httpClient.post<{ success: boolean; message: string }>(ENDPOINTS.USER_CARRY_REDEEM, {});
  }


  /**
   * Point one asset at chosen vaults and percentages, per chain, and turn
   * opportunity rebalancing off for that asset's whole balance.
   *
   * Percentages are basis points and sum to 10000 on each chain. A suspended
   * vault stays idle until the next save. There is no amount field: the switch
   * covers the asset.
   *
   * @group Agent management
   *
   * @remarks Execution API. Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   */
  async setManualAllocation(
    request: SetManualAllocationRequest,
  ): Promise<{ success: true }> {
    await this.authenticateUser();
    const targets = request.targets.map((target) => ({
      chainId: target.chainId,
      protocolId: target.protocolId,
      pool: target.pool,
      weightBps: target.weightBps,
    }));
    assertManualAllocationTargets(targets);
    return this.httpClient.post(ENDPOINTS.USER_MANUAL_ALLOCATION, {
      assetType: request.assetType,
      targets,
    });
  }

  /**
   * Turn opportunity rebalancing back on for one asset and drop its manual targets.
   *
   * @group Agent management
   *
   * @remarks Execution API. Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   */
  async resumeOpportunityRebalance(
    request: ResumeOpportunityRebalanceRequest,
  ): Promise<{ success: true }> {
    await this.authenticateUser();
    return this.httpClient.post(ENDPOINTS.USER_MANUAL_ALLOCATION_RESUME, {
      assetType: request.assetType,
    });
  }

  /**
   * Reserve a one-time action id before the user signs an ERC-20 transfer.
   *
   * @group Agent management
   */
  async createAgentDepositIntent(
    request: CreateAgentDepositIntentRequest,
  ): Promise<{ data: AgentDepositIntent }> {
    await this.authenticateUser();
    return this.httpClient.post<{ data: AgentDepositIntent }>(
      ENDPOINTS.USER_AGENT_DEPOSIT_INTENTS,
      request,
    );
  }

  /**
   * Consume a one-time action id when registering the signed deposit.
   *
   * @group Agent management
   */
  async consumeAgentDepositIntent(
    actionId: string,
    request: ConsumeAgentDepositIntentRequest,
  ): Promise<{ data: AgentDepositIntentStatus }> {
    await this.authenticateUser();
    return this.httpClient.post<{ data: AgentDepositIntentStatus }>(
      ENDPOINTS.USER_AGENT_DEPOSIT_INTENT_CONSUME(actionId),
      request,
    );
  }

  /**
   * Poll MCP deposit-intent status (agent delegated session).
   *
   * @group Agent management
   */
  async getAgentDepositIntentStatus(
    actionId: string,
  ): Promise<{ data: AgentDepositIntentStatus }> {
    await this.authenticateUser();
    return this.httpClient.get<{ data: AgentDepositIntentStatus }>(
      ENDPOINTS.USER_AGENT_DEPOSIT_INTENT(actionId),
    );
  }

  /**
   * Poll MCP deposit-intent status until the signing page registers the transfer.
   *
   * @group Agent management
   *
   * @throws `AgentDepositIntentTimeoutError` when the intent stays pending past `timeoutMs`
   * @throws When the intent expires before completion
   */
  async waitForAgentDepositIntent(
    actionId: string,
    options?: WaitForAgentDepositIntentOptions,
  ): Promise<AgentDepositIntentStatus> {
    if (!actionId) {
      throw new Error("actionId is required");
    }

    const intervalMs =
      options?.intervalMs ?? AGENT_DEPOSIT_INTENT_INTERVAL_MS;
    const timeoutMs =
      options?.timeoutMs ?? AGENT_DEPOSIT_INTENT_TIMEOUT_MS;
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const { data } = await this.getAgentDepositIntentStatus(actionId);

      if (data.status === "completed") {
        return data;
      }

      if (data.status === "expired") {
        throw new Error(`Agent deposit intent ${actionId} expired`);
      }

      if (Date.now() - started >= timeoutMs) {
        break;
      }

      await sleep(intervalMs);
    }

    throw new AgentDepositIntentTimeoutError(actionId);
  }

  /**
   * Wait for MCP signing completion, then optionally through custody credit.
   *
   * Pair with {@link ZyfaiSDK.prepareDeposit} and a browser `signingUrl` from
   * `createAgentDepositIntent`. Start this poll as soon as the user has the link.
   *
   * @group Agent management
   */
  async waitForAgentDepositHandover(
    actionId: string,
    chainId: SupportedChainId,
    options?: WaitForAgentDepositHandoverOptions,
  ): Promise<{
    intent: AgentDepositIntentStatus;
    credited?: DepositLifecycleResponse;
  }> {
    const intent = await this.waitForAgentDepositIntent(actionId, options);

    if (options?.waitForCredit === false || !intent.depositId) {
      return { intent };
    }

    const credited = await this.waitForDepositCredit(
      intent.depositId,
      chainId,
      options?.credit,
    );
    return { intent, credited };
  }

  /**
   * Mark intent complete after the user signed on zyf.ai (SIWE session).
   *
   * @group Agent management
   */
  async completeAgentDepositIntent(
    actionId: string,
    request: CompleteAgentDepositIntentRequest,
  ): Promise<{ data: AgentDepositIntentStatus }> {
    await this.authenticateUser();
    return this.httpClient.post<{ data: AgentDepositIntentStatus }>(
      ENDPOINTS.USER_AGENT_DEPOSIT_INTENT_COMPLETE(actionId),
      request,
    );
  }

  /**
   * Resolve a signing ticket from prepare_deposit (no user auth).
   *
   * @group Agent management
   */
  async resolveAgentDepositIntentTicket(
    ticket: string,
  ): Promise<{ data: ResolvedAgentDepositIntent }> {
    const query = `?ticket=${encodeURIComponent(ticket)}`;
    return this.httpClient.get<{ data: ResolvedAgentDepositIntent }>(
      `${ENDPOINTS.AGENT_DEPOSIT_INTENT_RESOLVE}${query}`,
    );
  }

  async customizeBatch(
    customizations: CustomizationConfig[],
  ): Promise<CustomizeBatchResponse> {
    try {
      // Authenticate user first to get JWT token
      await this.authenticateUser();

      const response = await this.httpClient.post<CustomizeBatchResponse>(
        ENDPOINTS.CUSTOMIZE_BATCH,
        customizations,
      );

      return response;
    } catch (error) {
      throw new Error(
        `Failed to save customizations: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get available pools for a protocol.
   *
   * Returns the list of pools available for a given protocol, optionally filtered by strategy.
   *
   * @group Customization and simulation
   *
   * @remarks Execution API. Partner API key only.
   *
   * @param protocolId - The protocol UUID
   * @param strategy - Optional {@link Strategy} filter
   * @param options - `liveOnly` omits not-live pools. `includeStatus` adds each pool's status. Both default off.
   * @returns List of available pool names
   *
   * @example
   * ```typescript
   * // Get all available pools for a protocol
   * const pools = await sdk.getAvailablePools("protocol-uuid");
   * console.log("Available pools:", pools.pools);
   *
   * // Get pools for conservative strategy only
   * const conservativePools = await sdk.getAvailablePools(
   *   "protocol-uuid",
   *   "conservative"
   * );
   * ```
   */
  async getAvailablePools(
    protocolId: string,
    strategy?: Strategy,
    options?: GetAvailablePoolsOptions,
  ): Promise<GetPoolsResponse> {
    try {
      // Map public strategy to internal if provided
      let internalStrategy: string | undefined;
      if (strategy) {
        if (!isValidPublicStrategy(strategy)) {
          throw new Error(
            `Invalid strategy: ${strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
          );
        }
        internalStrategy = toInternalStrategy(strategy);
      }

      const response = await this.httpClient.get<GetPoolsResponse>(
        ENDPOINTS.CUSTOMIZATION_POOLS(
          protocolId,
          internalStrategy,
          options,
        ),
      );

      return response;
    } catch (error) {
      throw new Error(
        `Failed to get available pools: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // Simulation
  // ============================================================================

  /**
   * Simulate the best yield positions for a given amount, splitting it across
   * the top-ranked pools (up to minSplit positions) for the requested chains/strategy.
   *
   * Returns ready-to-execute calldata (approve + deposit) per position. The deposit
   * calldata contains a "<RECEIVER>" placeholder that must be replaced with the
   * actual receiving address (e.g. the user's Safe) before sending the transaction.
   *
   * @group Customization and simulation
   *
   * @remarks Data API simulation endpoint. Partner API key only.
   *
   * @param params - {@link SimulateBestPositionsParams}
   * @returns Chain-keyed map of simulated positions with calldata
   *
   * @example
   * ```typescript
   * const result = await sdk.simulateBestPositions({
   *   amount: 3000,
   *   token: "USDC",
   *   networks: 8453,
   *   strategy: "conservative",
   *   minSplit: 3,
   *   protocols: ["aave", "compound", "morpho"],
   * });
   * console.log(result.data["8453"]);
   * ```
   */
  async simulateBestPositions(
    params: SimulateBestPositionsParams,
  ): Promise<SimulateBestPositionsResponse> {
    try {
      if (!isValidPublicStrategy(params.strategy)) {
        throw new Error(
          `Invalid strategy: ${params.strategy}. Must be "conservative", "aggressive" or "yieldmaxxing".`,
        );
      }
      const internalStrategy = toInternalStrategy(params.strategy);

      const response = await this.httpClient.get<SimulateBestPositionsResponse>(
        ENDPOINTS.SIMULATE_BEST_POSITIONS({
          ...params,
          strategy: internalStrategy,
        }),
      );

      return response;
    } catch (error) {
      throw new Error(
        `Failed to simulate best positions: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get currently selected pools for a protocol on a specific chain.
   *
   * Returns the pools that are currently configured for the authenticated user
   * for a given protocol and chain combination.
   *
   * @group Customization and simulation
   *
   * @remarks Execution API. Requires {@link ZyfaiSDK.connectAccount} (SIWE).
   *
   * @param protocolId - The protocol UUID
   * @param chainId - The chain ID
   * @returns Currently selected pools and autoselect status
   *
   * @example
   * ```typescript
   * const selected = await sdk.getSelectedPools(
   *   "protocol-uuid",
   *   8453  // Base
   * );
   *
   * console.log("Selected pools:", selected.pools);
   * console.log("Autoselect enabled:", selected.autoselect);
   * ```
   */
  async getSelectedPools(
    protocolId: string,
    chainId: number,
  ): Promise<GetSelectedPoolsResponse> {
    try {
      // Authenticate user first to get JWT token
      await this.authenticateUser();

      const response = await this.httpClient.get<GetSelectedPoolsResponse>(
        ENDPOINTS.CUSTOMIZATION_SELECTED_POOLS(protocolId, chainId),
      );

      return response;
    } catch (error) {
      throw new Error(
        `Failed to get selected pools: ${(error as Error).message}`,
      );
    }
  }

  // ============================================================================
  // Agent Identity Registry
  // ============================================================================

  /**
   * Supported chain IDs for the Identity Registry (ERC-8004)
   */
  private static readonly IDENTITY_REGISTRY_CHAIN_IDS = [8453, 42161] as const;

  /**
   * Check if a chain ID supports the Identity Registry
   */
  private isSupportedIdentityRegistryChain(
    chainId: number,
  ): chainId is 8453 | 42161 {
    return (ZyfaiSDK.IDENTITY_REGISTRY_CHAIN_IDS as readonly number[]).includes(
      chainId,
    );
  }

  /**
   * Register an agent on the Identity Registry (ERC-8004)
   *
   * Fetches a tokenUri from the Zyfai API for the given smart wallet,
   * then calls `register(tokenUri)` on the Identity Registry contract.
   *
   * @param smartWallet - The smart wallet address to register as an agent
   * @param chainId - Chain ID to register on (only Base 8453 and Arbitrum 42161 supported)
   * @returns Response with transaction hash and registration details
   *
   * @example
   * ```typescript
   * const sdk = new ZyfaiSDK({ apiKey: "your-api-key" });
   * await sdk.connectAccount(privateKey, 8453);
   *
   * const result = await sdk.registerAgentOnIdentityRegistry("0xSmartWallet", 8453);
   * console.log("Tx hash:", result.txHash);
   * ```
   */
  async registerAgentOnIdentityRegistry(
    smartWallet: string,
    chainId: SupportedChainId,
  ): Promise<RegisterAgentResponse> {
    if (!smartWallet) {
      throw new Error("Smart wallet address is required");
    }

    if (!this.isSupportedIdentityRegistryChain(chainId)) {
      throw new Error(
        `Chain ${chainId} is not supported for Identity Registry. Supported chains: Base (8453), Arbitrum (42161)`,
      );
    }

    try {
      // Step 1: Get tokenUri from the API
      const tokenUriResponse =
        await this.httpClient.post<AgentTokenUriResponse>(
          ENDPOINTS.AGENT_TOKEN_URI,
          { smartWallet },
        );

      if (!tokenUriResponse.tokenUri) {
        throw new Error("API did not return a tokenUri");
      }

      // Step 2: Encode the register(tokenUri) call
      const callData = encodeFunctionData({
        abi: IDENTITY_REGISTRY_ABI,
        functionName: "register",
        args: [tokenUriResponse.tokenUri],
      });

      // Step 3: Send the transaction from the connected wallet
      const walletClient = this.getWalletClient(chainId);
      const chainConfig = getChainConfig(chainId, this.rpcUrls);

      const txHash = await walletClient.sendTransaction({
        to: IDENTITY_REGISTRY_ADDRESS,
        data: callData,
        chain: chainConfig.chain,
        account: walletClient.account!,
      });

      // Step 4: Wait for confirmation
      const receipt = await chainConfig.publicClient.waitForTransactionReceipt({
        hash: txHash,
      });

      if (receipt.status !== "success") {
        throw new Error("Identity Registry registration transaction failed");
      }

      return {
        success: true,
        txHash,
        chainId,
        smartWallet,
      };
    } catch (error) {
      throw new Error(
        `Failed to register agent on Identity Registry: ${
          (error as Error).message
        }`,
      );
    }
  }

  // ============================================
  // Vault Methods (Base only)
  // ============================================

  /**
   * Deposit assets into the Zyfai Vault (USDC on Base by default).
   *
   * @group Vault
   *
   * @remarks On-chain vault flow via connected wallet. Requires {@link ZyfaiSDK.connectAccount}.
   *
   * @param amount - Human-readable amount (e.g. `"100"` USDC)
   * @param asset - Asset to deposit (default: "USDC")
   * @returns Deposit transaction result
   *
   * @example
   * ```typescript
   * const result = await sdk.vaultDeposit("100", "USDC");
   * console.log("Deposited:", result.txHash);
   * ```
   */
  async vaultDeposit(
    amount: string,
    asset: VaultAsset = "USDC",
    chainId: SupportedChainId = 8453,
  ): Promise<VaultDepositResponse> {
    if (!this.walletClient?.account) {
      throw new Error("Wallet not connected. Call connectAccount first.");
    }

    if (Number(amount) <= 2) {
      throw new Error("Minimum deposit amount is 2.00 USDC");
    }

    const userAddress = this.walletClient.account.address;
    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    // Get token address for the asset
    const tokenAddress = getDefaultTokenAddress(chainId, asset) as Address;
    const decimals = 6; // USDC has 6 decimals

    // Parse amount to smallest unit
    const parsedAmount = BigInt(
      Math.floor(parseFloat(amount) * 10 ** decimals),
    );

    try {
      // Step 1: Check current allowance
      const allowance = await chainConfig.publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [userAddress, VAULT_ADDRESS],
      });

      // Step 2: Approve if needed
      if (allowance < parsedAmount) {
        const approveTx = await this.walletClient.writeContract({
          address: tokenAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [VAULT_ADDRESS, parsedAmount],
          chain: chainConfig.chain,
          account: this.walletClient.account,
        });

        await chainConfig.publicClient.waitForTransactionReceipt({
          hash: approveTx,
        });
      }

      // Step 3: Deposit into vault
      const depositTx = await this.walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "deposit",
        args: [parsedAmount, userAddress],
        chain: chainConfig.chain,
        account: this.walletClient.account,
      });

      const receipt = await chainConfig.publicClient.waitForTransactionReceipt({
        hash: depositTx,
      });

      if (receipt.status !== "success") {
        throw new Error("Vault deposit transaction failed");
      }

      return {
        success: true,
        txHash: depositTx,
        amount,
        asset,
        vaultAddress: VAULT_ADDRESS,
      };
    } catch (error) {
      throw new Error(`Vault deposit failed: ${(error as Error).message}`);
    }
  }

  /**
   * Request withdrawal from the Zyfai Vault
   * Withdrawals are async - use getVaultWithdrawStatus and vaultClaim after
   *
   * @param shares - Amount of shares to redeem (optional, defaults to all shares)
   * @returns Withdraw request result with withdrawKey
   *
   * @example
   * ```typescript
   * const result = await sdk.vaultWithdraw();
   * console.log("Withdraw key:", result.withdrawKey);
   * // Later, check status and claim
   * ```
   */
  async vaultWithdraw(
    shares?: string,
    chainId: SupportedChainId = 8453,
  ): Promise<VaultWithdrawResponse> {
    if (!this.walletClient?.account) {
      throw new Error("Wallet not connected. Call connectAccount first.");
    }

    const userAddress = this.walletClient.account.address;
    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    try {
      // Get max redeemable shares if not specified
      let sharesToRedeem: bigint;

      if (shares) {
        sharesToRedeem = BigInt(shares);
      } else {
        const maxShares = await chainConfig.publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "maxRequestRedeem",
          args: [userAddress],
        });

        if (maxShares === 0n) {
          throw new Error(
            "No shares available to redeem or withdrawals are paused",
          );
        }

        sharesToRedeem = maxShares as bigint;
      }

      // Request redeem
      const redeemTx = await this.walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "requestRedeem",
        args: [sharesToRedeem, userAddress, userAddress],
        chain: chainConfig.chain,
        account: this.walletClient.account,
      });

      await chainConfig.publicClient.waitForTransactionReceipt({
        hash: redeemTx,
      });

      // Get the withdraw key - nonce is incremented after requestRedeem
      const nonceResult = await chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "nonces",
        args: [userAddress],
      });
      const nonce = BigInt(nonceResult as bigint);

      if (nonce === 0n) {
        throw new Error("Nonce is 0 after requestRedeem - unexpected state");
      }

      const withdrawKey = await chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "getWithdrawKey",
        args: [userAddress, nonce - 1n],
      });

      // Check if already claimable
      const isClaimable = await chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "isClaimable",
        args: [withdrawKey],
      });

      return {
        success: true,
        txHash: redeemTx,
        withdrawKey: withdrawKey as Hex,
        status: isClaimable ? "claimable" : "pending",
      };
    } catch (error) {
      throw new Error(
        `Vault withdraw request failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get the status of a pending withdrawal
   *
   * @param withdrawKey - The withdraw key to check (optional, gets latest if not provided)
   * @returns Withdraw status
   *
   * @example
   * ```typescript
   * const status = await sdk.getVaultWithdrawStatus();
   * if (status.isClaimable) {
   *   await sdk.vaultClaim(status.withdrawKey);
   * }
   * ```
   */
  async getVaultWithdrawStatus(
    withdrawKey?: Hex,
    chainId: SupportedChainId = 8453,
  ): Promise<VaultWithdrawStatusResponse> {
    if (!this.walletClient?.account) {
      throw new Error("Wallet not connected. Call connectAccount first.");
    }

    const userAddress = this.walletClient.account.address;
    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    try {
      // Get nonce to find latest withdraw key
      const nonceResult = await chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "nonces",
        args: [userAddress],
      });
      const nonce = BigInt(nonceResult as bigint);

      if (nonce === 0n) {
        return {
          success: true,
          withdrawKey: null,
          isClaimable: false,
          isPending: false,
          nonce: 0n,
        };
      }

      // Use provided key or get latest
      let keyToCheck = withdrawKey;
      if (!keyToCheck) {
        keyToCheck = (await chainConfig.publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "getWithdrawKey",
          args: [userAddress, nonce - 1n],
        })) as Hex;
      }

      // Check status
      const [isClaimable, isClaimed] = await Promise.all([
        chainConfig.publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "isClaimable",
          args: [keyToCheck],
        }),
        chainConfig.publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "isClaimed",
          args: [keyToCheck],
        }),
      ]);

      // If already claimed, no pending withdrawal
      if (isClaimed) {
        return {
          success: true,
          withdrawKey: null,
          isClaimable: false,
          isPending: false,
          nonce,
        };
      }

      return {
        success: true,
        withdrawKey: keyToCheck,
        isClaimable: isClaimable as boolean,
        isPending: !isClaimable,
        nonce,
      };
    } catch (error) {
      throw new Error(
        `Failed to get withdraw status: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Claim a completed withdrawal from the Zyfai Vault
   *
   * @param withdrawKey - The withdraw key to claim
   * @returns Claim transaction result
   *
   * @example
   * ```typescript
   * const status = await sdk.getVaultWithdrawStatus();
   * if (status.isClaimable) {
   *   const claim = await sdk.vaultClaim(status.withdrawKey);
   *   console.log("Claimed:", claim.txHash);
   * }
   * ```
   */
  async vaultClaim(
    withdrawKey: Hex,
    chainId: SupportedChainId = 8453,
  ): Promise<VaultClaimResponse> {
    if (!this.walletClient?.account) {
      throw new Error("Wallet not connected. Call connectAccount first.");
    }

    if (!withdrawKey) {
      throw new Error("Withdraw key is required");
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    try {
      // Check if claimable first
      const isClaimable = await chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "isClaimable",
        args: [withdrawKey],
      });

      if (!isClaimable) {
        const isClaimed = await chainConfig.publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "isClaimed",
          args: [withdrawKey],
        });

        if (isClaimed) {
          throw new Error("This withdrawal has already been claimed");
        }

        throw new Error(
          "Withdrawal is not yet claimable. Please wait for processing.",
        );
      }

      // Claim
      const claimTx = await this.walletClient.writeContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "claim",
        args: [withdrawKey],
        chain: chainConfig.chain,
        account: this.walletClient.account,
      });

      const receipt = await chainConfig.publicClient.waitForTransactionReceipt({
        hash: claimTx,
      });

      if (receipt.status !== "success") {
        throw new Error("Vault claim transaction failed");
      }

      return {
        success: true,
        txHash: claimTx,
        claimed: true,
      };
    } catch (error) {
      throw new Error(`Vault claim failed: ${(error as Error).message}`);
    }
  }

  /**
   * Get vault shares info for the connected wallet
   *
   * @param userAddress - Optional user address (defaults to connected wallet)
   * @returns Vault shares balance and token symbol
   *
   * @example
   * ```typescript
   * const { shares, symbol } = await sdk.getVaultShares();
   * console.log(`Balance: ${shares} ${symbol}`);
   * ```
   */
  async getVaultShares(
    userAddress?: string,
    chainId: SupportedChainId = 8453,
  ): Promise<VaultSharesResponse> {
    const address = userAddress || this.walletClient?.account?.address;

    if (!address) {
      throw new Error(
        "User address required. Provide address or connect wallet first.",
      );
    }

    const chainConfig = getChainConfig(chainId, this.rpcUrls);

    const [shareBalance, tokenSymbol] = await Promise.all([
      chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "balanceOf",
        args: [address as Address],
      }),
      chainConfig.publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_ABI,
        functionName: "symbol",
      }),
    ]);

    return {
      success: true,
      shares: shareBalance as bigint,
      symbol: tokenSymbol as string,
    };
  }

  // ============================================================================
  // WebSocket Event Stream
  // ============================================================================

  /**
   * Subscribe to real-time Zyfai risk and liquidity events via WebSocket.
   *
   * Events: depeg, liquidity_trap, liquidity_restored, pool_status_change,
   * new_collateral_detected, liquidity_drop.
   *
   * @group Realtime events
   *
   * @remarks Connects to defi-api WebSocket (`WS_ENDPOINT`). Auto-reconnects every 3s until
   * the returned cleanup function is called.
   *
   * @param handlers - {@link ZyfaiEventHandlers}
   * @param filters - Optional {@link ZyfaiEventFilters} sent on subscribe
   * @returns Cleanup function — call it to close the connection and stop reconnecting
   *
   * @example
   * ```typescript
   * const unsubscribe = sdk.subscribeToEvents(
   *   {
   *     onDepeg: (data) => console.log("Depeg detected:", data.token, data.severity),
   *     onLiquidityDrop: (data) => console.log("Liquidity drop:", data.pool, data.dropPercent),
   *   },
   *   { protocols: ["morpho"], pools: ["gauntlet usdc core"] }
   * );
   *
   * // Later, close the connection:
   * unsubscribe();
   * ```
   */
  subscribeToEvents(
    handlers: ZyfaiEventHandlers,
    filters?: ZyfaiEventFilters,
  ): () => void {
    let ws: any = null;
    let closed = false;

    const connect = () => {
      ws = new (globalThis as any).WebSocket(WS_ENDPOINT);

      ws.onopen = () => {
        const msg: any = { type: "subscribe" };
        if (
          filters &&
          (filters.chains?.length ||
            filters.protocols?.length ||
            filters.pools?.length)
        ) {
          msg.filters = filters;
        }
        ws.send(JSON.stringify(msg));
      };

      ws.onmessage = (event: any) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type !== "event") return;

          switch (msg.eventType) {
            case "depeg":
              handlers.onDepeg?.(msg.data);
              break;
            case "new_collateral_detected":
              handlers.onNewCollateralDetected?.(msg.data);
              break;
            case "liquidity_drop":
              handlers.onLiquidityDrop?.(msg.data);
              break;
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = (error: any) => {
        handlers.onError?.(error);
      };

      ws.onclose = () => {
        if (!closed) {
          setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      ws?.close();
    };
  }
}

const MANUAL_ALLOCATION_CHAIN_IDS = [1, 8453, 42161];

function assertManualAllocationTargets(
  targets: { chainId: number; weightBps: number }[],
): void {
  if (targets.length === 0) {
    throw new Error("at least one target is required");
  }
  const byChain = new Map<number, number>();
  for (const target of targets) {
    if (!MANUAL_ALLOCATION_CHAIN_IDS.includes(target.chainId)) {
      throw new Error(`chain ${target.chainId} is not an execution chain`);
    }
    if (!Number.isInteger(target.weightBps) || target.weightBps <= 0) {
      throw new Error("weightBps must be a positive integer");
    }
    byChain.set(
      target.chainId,
      (byChain.get(target.chainId) ?? 0) + target.weightBps,
    );
  }
  for (const [chainId, sum] of byChain) {
    if (sum !== 10_000) {
      throw new Error(`chain ${chainId} weights sum to ${sum}`);
    }
  }
}
