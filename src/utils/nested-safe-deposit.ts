/**
 * Nested Safe owner deposits: chain guard and Safe Transaction Service polling.
 */

import {
  type Address,
  type Hex,
  type PublicClient,
  getAddress,
  decodeEventLog,
  parseAbiItem,
} from "viem";

export const NESTED_SAFE_DEPOSIT_TIMEOUT_MS = 20 * 60 * 1000;
export const NESTED_SAFE_DEPOSIT_POLL_MS = 10_000;

/**
 * How far back a retry looks for the transfer it already proposed. A `sendDeposit`
 * that timed out waiting for co-signers is resumed by calling it again; without a
 * bound, an unrelated older transfer of the same amount would be registered.
 */
export const NESTED_SAFE_RESUME_WINDOW_MS = 24 * 60 * 60 * 1000;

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

function safeTxServiceNetworkNameOrThrow(chainId: number): string {
  const networkName = safeTxServiceNetworkName(chainId);
  if (!networkName) {
    throw new Error(
      `Chain ${chainId} has no Safe Transaction Service. A nested Safe deposit cannot be tracked there.`,
    );
  }
  return networkName;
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

export type MultisigTransaction = {
  safeTxHash?: string | null;
  transactionHash?: string | null;
  to?: string | null;
  isExecuted?: boolean;
  isSuccessful?: boolean | null;
  executionDate?: string | null;
  submissionDate?: string | null;
  dataDecoded?: {
    method?: string;
    parameters?: MultisigParameter[];
  };
};

type MultisigApiResponse = {
  results?: MultisigTransaction[];
};

/** A proposal the parent Safe has not executed yet, or its on-chain hash once it has. */
export type SafeTransferProposal = {
  safeTxHash: Hex;
  transactionHash: Hex | null;
  isExecuted: boolean;
};

function sameAddress(left?: string | null, right?: string | null): boolean {
  if (!left || !right) return false;
  try {
    return getAddress(left as Address) === getAddress(right as Address);
  } catch {
    return false;
  }
}

/**
 * An ERC-20 `transfer(childSafe, amount)` on `tokenAddress`. The token is the
 * transaction's `to`; the recipient and amount live in the decoded calldata.
 */
function transferMatches(
  transaction: MultisigTransaction,
  params: { childSafe: Address; tokenAddress: Address; amount?: bigint },
): boolean {
  if (!sameAddress(transaction.to, params.tokenAddress)) return false;
  if (transaction.isSuccessful === false) return false;

  const decoded = transaction.dataDecoded;
  if (decoded?.method?.toLowerCase() !== "transfer") return false;

  const parameters = decoded.parameters;
  if (!parameters) return false;

  const destination = parameters.find(
    (p) =>
      (p.name === "to" || p.name === "dst" || p.name === "_to") &&
      p.type === "address",
  );
  if (!sameAddress(destination?.value, params.childSafe)) return false;

  if (params.amount === undefined) return true;

  const valueParam = parameters.find(
    (p) =>
      (p.name === "value" ||
        p.name === "amount" ||
        p.name === "_value" ||
        p.name === "wad") &&
      p.type.startsWith("uint"),
  );
  if (!valueParam) return false;

  try {
    return BigInt(valueParam.value) === params.amount;
  } catch {
    return false;
  }
}

function isWithinWindow(
  transaction: MultisigTransaction,
  since?: Date,
): boolean {
  if (!since) return true;
  const stamp = transaction.executionDate ?? transaction.submissionDate;
  if (!stamp) return false;
  const at = Date.parse(stamp);
  return Number.isFinite(at) && at >= since.getTime();
}

/** One multisig transaction by its `safeTxHash`. Null when the service does not know it. */
export async function findSafeTransferByHash(params: {
  chainId: number;
  safeTxHash: Hex;
}): Promise<SafeTransferProposal | null> {
  const networkName = safeTxServiceNetworkNameOrThrow(params.chainId);
  const url = `https://api.safe.global/tx-service/${networkName}/api/v2/multisig-transactions/${params.safeTxHash}/`;
  const response = await fetch(url);
  if (!response.ok) return null;

  const transaction = (await response.json()) as MultisigTransaction;
  if (!transaction.safeTxHash) return null;
  if (transaction.isSuccessful === false) {
    throw new Error(
      `Safe transaction ${params.safeTxHash} on chain ${params.chainId} reverted on-chain. No deposit was registered.`,
    );
  }
  return {
    safeTxHash: transaction.safeTxHash as Hex,
    transactionHash: (transaction.transactionHash as Hex | null) ?? null,
    isExecuted: transaction.isExecuted === true && !!transaction.transactionHash,
  };
}

/**
 * The parent's most recent `transfer` of `amount` of `tokenAddress` to `childSafe`,
 * executed or still collecting signatures. `since` bounds the scan so a retry never
 * adopts an unrelated older transfer.
 */
export async function findSafeTransferProposal(params: {
  parentSafe: Address;
  childSafe: Address;
  chainId: number;
  tokenAddress: Address;
  amount?: bigint;
  since?: Date;
}): Promise<SafeTransferProposal | null> {
  const networkName = safeTxServiceNetworkNameOrThrow(params.chainId);
  const url = `https://api.safe.global/tx-service/${networkName}/api/v2/safes/${getAddress(
    params.parentSafe,
  )}/multisig-transactions/?ordering=-nonce`;
  const response = await fetch(url);
  if (!response.ok) return null;

  const body = (await response.json()) as MultisigApiResponse;
  const match = (body.results ?? []).find(
    (transaction) =>
      !!transaction.safeTxHash &&
      isWithinWindow(transaction, params.since) &&
      transferMatches(transaction, {
        childSafe: params.childSafe,
        tokenAddress: params.tokenAddress,
        amount: params.amount,
      }),
  );
  if (!match) return null;

  return {
    safeTxHash: match.safeTxHash as Hex,
    transactionHash: (match.transactionHash as Hex | null) ?? null,
    isExecuted: match.isExecuted === true && !!match.transactionHash,
  };
}

/**
 * Block until co-signers execute the proposal, then return its on-chain hash.
 *
 * `safeTxHash` is what the Safe provider returned for the proposal and makes this
 * exact. Without it, the scan falls back to token, recipient, amount and `since`.
 */
export async function waitForSafeTransferExecution(params: {
  parentSafe: Address;
  childSafe: Address;
  chainId: number;
  tokenAddress: Address;
  amount: bigint;
  safeTxHash?: Hex;
  since?: Date;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<Hex> {
  safeTxServiceNetworkNameOrThrow(params.chainId);
  const timeoutMs = params.timeoutMs ?? NESTED_SAFE_DEPOSIT_TIMEOUT_MS;
  const pollMs = params.pollMs ?? NESTED_SAFE_DEPOSIT_POLL_MS;
  const started = Date.now();

  do {
    const proposal = params.safeTxHash
      ? await findSafeTransferByHash({
          chainId: params.chainId,
          safeTxHash: params.safeTxHash,
        })
      : await findSafeTransferProposal({
          parentSafe: params.parentSafe,
          childSafe: params.childSafe,
          chainId: params.chainId,
          tokenAddress: params.tokenAddress,
          amount: params.amount,
          since: params.since,
        });

    if (proposal?.isExecuted && proposal.transactionHash) {
      return proposal.transactionHash;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  } while (Date.now() - started < timeoutMs);

  throw new Error(
    `Timed out waiting for Safe transfer from parent ${params.parentSafe} to child ${params.childSafe} ` +
      `on chain ${params.chainId} for token ${params.tokenAddress} amount ${params.amount.toString()}` +
      `${params.safeTxHash ? ` (safeTxHash ${params.safeTxHash})` : ""}. ` +
      `Call sendDeposit again once co-signers have executed the proposal; it resumes that transfer instead of proposing another.`,
  );
}

const TRANSFER_EVENT = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

/** Poll exactly the provider-returned proposal/transaction hash; never adopt a similar transfer. */
export async function waitForExactSafeDepositExecution(params: {
  parentSafe: Address;
  childSafe: Address;
  chainId: number;
  tokenAddress: Address;
  amount: bigint;
  proposalHash: Hex;
  publicClient: PublicClient;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<Hex> {
  const started = Date.now();
  const timeoutMs = params.timeoutMs ?? NESTED_SAFE_DEPOSIT_TIMEOUT_MS;
  const pollMs = params.pollMs ?? NESTED_SAFE_DEPOSIT_POLL_MS;
  let hash = params.proposalHash;
  try {
    do {
      // Some Safe providers return an actual chain hash instead of a Safe tx hash.
      const receipt = await params.publicClient.getTransactionReceipt({ hash }).catch(() => undefined);
      if (receipt) {
        if (receipt.status !== "success") throw new Error("Safe transfer reverted");
        const matches = receipt.logs.some((log) => {
          if (!sameAddress(log.address, params.tokenAddress)) return false;
          try {
            const decoded = decodeEventLog({ abi: [TRANSFER_EVENT], data: log.data, topics: log.topics });
            return sameAddress(decoded.args.from, params.parentSafe) &&
              sameAddress(decoded.args.to, params.childSafe) && decoded.args.value === params.amount;
          } catch { return false; }
        });
        if (!matches) throw new Error("Executed transaction does not contain the expected parent-to-child transfer");
        return hash;
      }
      if (safeTxServiceNetworkName(params.chainId) && hash === params.proposalHash) {
        const proposal = await findSafeTransferByHash({ chainId: params.chainId, safeTxHash: params.proposalHash });
        if (proposal?.isExecuted && proposal.transactionHash) {
          hash = proposal.transactionHash;
          continue;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    } while (Date.now() - started < timeoutMs);
    throw new Error("Timed out waiting for Safe transfer execution");
  } catch (error) {
    throw new Error(`Safe deposit proposal ${params.proposalHash}: ${(error as Error).message}. Resume this exact proposal with resumeNestedSafeDeposit; do not send another transfer.`);
  }
}
