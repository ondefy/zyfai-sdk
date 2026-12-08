import type { Address, Hex, DepositLifecycleResponse } from "./index";

/** Base cbBTC collateral, USDC debt. LTV is a fraction; APY is percent. */
export type CarryStrategy = "safe" | "degen" | "async";
export interface CarryOption {
  id: string;
  chainId: number;
  ltv: number;
  collateral: { asset: string; tokenAddress: string; supplyApy: number; liquidationLtv: number };
  borrow: { asset: string; tokenAddress: string; marketKey: string; marketName: string; venue: { protocol: string }; borrowApy: number; utilization: number | null; liquidityUsd: number; maxBorrowLtv: number; executable: boolean };
  lend: { protocol: string; poolName: string; poolAddress: string | null; depositApy: number; liquidityUsd: number };
  netApy: number;
  userApy: number;
  warnings: string[];
}
export interface CarryPosition {
  id: string;
  productType: "carry";
  collateralAsset: string;
  collateralTokenAddress: Address;
  chainId: number;
  status: "awaiting_funds" | "expired" | "opening" | "open" | "failed" | "closing" | "closed";
  mode: "carry" | "lend" | null;
  /** Target, not actual LTV. */
  ltv: number;
  health: { actualLtv: number; liquidationLtv: number; observedAt: string } | null;
  estimatedNetApy: number | null;
  /** Raw cbBTC units. */
  principalAmount: string;
  collateralAmount: string;
  value: string | null;
  /** Raw borrow-token units at booking, not accrued debt. */
  borrowedAmount: string;
  openedAt: string | null;
  expiresAt: string | null;
  borrowTokenSymbol: string | null;
  borrowMarket: string | null;
  optionId: string | null;
  lentTokenSymbol: string | null;
  lent: { protocol: string; pool: string; amount: string }[];
}
export interface CarrySettings {
  carryStrategy: string;
  chains: number[];
  autoSelectProtocols: boolean;
  emergencyGasBypass: boolean;
  protocols: string[];
  position: CarryPosition | null;
}
export interface CarryDepositReference {
  userAddress: Address;
  chainId: 8453;
  carryPositionId: string;
  amount: string;
  tokenAddress: Address;
  safeAddress: Address;
}
export interface PreparedCarryDeposit {
  position: CarryPosition;
  reference: CarryDepositReference;
  transfer: { to: Address; data: Hex; value: "0" };
}
export type CarryDepositRegistration = DepositLifecycleResponse;
