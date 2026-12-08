import { getAddress, isAddressEqual } from "viem";
import type { CarryDepositReference, CarryPosition, CarryStrategy } from "../types/carry";

export const CARRY_CHAIN_ID = 8453 as const;
export const CARRY_TOKEN_ADDRESS = getAddress("0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf");
export const CARRY_MIN_LTV = 0.2;
export const CARRY_MAX_LTV = 0.8;

export function assertCarryLtv(ltv: number): void {
  if (!Number.isFinite(ltv) || ltv < CARRY_MIN_LTV || ltv > CARRY_MAX_LTV) {
    throw new Error("Carry LTV must be a fraction from 0.2 to 0.8; market caps may be lower");
  }
}

export function assertCarryAmount(amount: string): void {
  if (!/^[1-9]\d*$/.test(amount)) throw new Error("Carry amount must be positive raw cbBTC units");
}

export function carryOptionsPath(ltv: number, strategy: CarryStrategy): string {
  assertCarryLtv(ltv);
  if (!["safe", "degen", "async"].includes(strategy)) throw new Error("Unsupported carry strategy");
  return `/carry-trade/${strategy}?${new URLSearchParams({
    chainId: String(CARRY_CHAIN_ID), collateralAsset: "CBBTC", borrowAsset: "USDC", ltv: String(ltv),
  })}`;
}

export function assertCarryReference(reference: CarryDepositReference, position: CarryPosition): void {
  assertCarryAmount(reference.amount);
  if (reference.chainId !== CARRY_CHAIN_ID || position.chainId !== CARRY_CHAIN_ID ||
      !isAddressEqual(reference.tokenAddress, CARRY_TOKEN_ADDRESS) ||
      !isAddressEqual(position.collateralTokenAddress, CARRY_TOKEN_ADDRESS) ||
      position.id !== reference.carryPositionId || position.principalAmount !== reference.amount ||
      position.productType !== "carry") {
    throw new Error("Carry deposit reference does not match the reservation");
  }
}
