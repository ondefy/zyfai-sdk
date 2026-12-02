/**
 * Nested Safe owner deposits: chain guard and Safe Transaction Service polling.
 */

import {
  type Address,
  type Hex,
  type PublicClient,
  getAddress,
} from "viem";

export const NESTED_SAFE_DEPOSIT_TIMEOUT_MS = 20 * 60 * 1000;
export const NESTED_SAFE_DEPOSIT_POLL_MS = 10_000;

const SAFE_TX_SERVICE_NETWORK: Readonly<Record<number, string>> = {
  1: "eth",
  42161: "arb1",
  8453: "base",
  10: "oeth",
  59144: "linea",
  146: "sonic",
  9745: "plasma",
};

export function safeTxServiceNetworkName(chainId: number): string | undefined {
  return SAFE_TX_SERVICE_NETWORK[chainId];
}

export async function assertParentSafeDeployedOnChain(
  parentSafe: Address,
  publicClient: PublicClient,
  chainId: number,
): Promise<void> {
  const code = await publicClient.getCode({ address: getAddress(parentSafe) });
  if (!code || code === "0x") {
    throw new Error(
      `Parent Safe ${parentSafe} has no code on chain ${chainId}. Choose a chain where the Safe is deployed.`,
    );
  }
}

type MultisigParameter = {
  name: string;
  type: string;
  value: string;
};

type MultisigTransaction = {
  transactionHash?: string | null;
  isExecuted?: boolean;
  dataDecoded?: {
    method?: string;
    parameters?: MultisigParameter[];
  };
};

type MultisigApiResponse = {
  results?: MultisigTransaction[];
};

function transferMatchesChild(
  transaction: MultisigTransaction,
  childSafe: Address,
  amount?: bigint,
): boolean {
  const params = transaction.dataDecoded?.parameters;
  if (!params) return false;

  const method = transaction.dataDecoded?.method?.toLowerCase() ?? "";
  if (method !== "transfer" && !params.some((p) => p.name === "transfer")) {
    return false;
  }

  const destination = params.find(
    (p) =>
      (p.name === "to" || p.name === "dst" || p.name === "_to") &&
      p.type === "address",
  );
  if (
    !destination ||
    getAddress(destination.value as Address) !== getAddress(childSafe)
  ) {
    return false;
  }

  if (amount === undefined) {
    return true;
  }

  const valueParam = params.find(
    (p) =>
      (p.name === "value" ||
        p.name === "amount" ||
        p.name === "_value" ||
        p.name === "wad") &&
      (p.type === "uint256" || p.type.startsWith("uint")),
  );
  if (!valueParam) {
    return true;
  }

  try {
    return BigInt(valueParam.value) === amount;
  } catch {
    return false;
  }
}

export async function findExecutedSafeTransferHash(params: {
  parentSafe: Address;
  childSafe: Address;
  chainId: number;
  amount?: bigint;
}): Promise<Hex | null> {
  const networkName = safeTxServiceNetworkName(params.chainId);
  if (!networkName) {
    return null;
  }

  const url = `https://api.safe.global/tx-service/${networkName}/api/v2/safes/${getAddress(params.parentSafe)}/multisig-transactions/?executed=true&ordering=-timestamp`;
  const response = await fetch(url);
  if (!response.ok) {
    return null;
  }

  const body = (await response.json()) as MultisigApiResponse;
  const results = body.results ?? [];
  const match = results.find(
    (tx) =>
      tx.isExecuted !== false &&
      !!tx.transactionHash &&
      transferMatchesChild(tx, params.childSafe, params.amount),
  );
  return match?.transactionHash
    ? (match.transactionHash as Hex)
    : null;
}

export async function waitForSafeTransferExecution(params: {
  parentSafe: Address;
  childSafe: Address;
  chainId: number;
  tokenAddress: Address;
  amount: bigint;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<Hex> {
  const timeoutMs = params.timeoutMs ?? NESTED_SAFE_DEPOSIT_TIMEOUT_MS;
  const pollMs = params.pollMs ?? NESTED_SAFE_DEPOSIT_POLL_MS;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const hash = await findExecutedSafeTransferHash({
      parentSafe: params.parentSafe,
      childSafe: params.childSafe,
      chainId: params.chainId,
      amount: params.amount,
    });
    if (hash) {
      return hash;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }

  throw new Error(
    `Timed out waiting for Safe transfer from parent ${params.parentSafe} to child ${params.childSafe} ` +
      `on chain ${params.chainId} for token ${params.tokenAddress} amount ${params.amount.toString()}. ` +
      `Check Safe Transaction Service or retry once co-signers have executed the proposal.`,
  );
}