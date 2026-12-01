import {
  concat,
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  isAddress,
  isHex,
  keccak256,
  numberToHex,
  parseAbi,
  size,
  slice,
  type Address,
  type Hex,
} from "viem";

/** ERC-4337 EntryPoint v0.7, the one Zyfai smart accounts use. */
export const ENTRY_POINT_V07_ADDRESS: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";

/**
 * Unpacked ERC-4337 v0.7 user operation, as held by the app before signing.
 * The signature is not part of the hash and is ignored.
 */
export interface VerifiableUserOperation {
  sender: Address;
  nonce: bigint;
  factory?: Address;
  factoryData?: Hex;
  callData: Hex;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  paymaster?: Address;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  paymasterData?: Hex;
}

/** One call found inside a user operation's `callData`, nested calls included. */
export interface DecodedUserOperationCall {
  target: Address;
  value: bigint;
  selector: Hex;
  /** Set when the selector is one of the account, module or session functions this helper knows. */
  functionName?: "setupSafe" | "execute" | "setRegistry" | "installModule" | "enableSessions";
  args?: readonly unknown[];
  /** Calls executed by `setupSafe` or `execute`. */
  calls?: DecodedUserOperationCall[];
}

const KNOWN_CALLS_ABI = parseAbi([
  "function setupSafe((address singleton, address[] owners, uint256 threshold, address setupTo, bytes setupData, address safe7579, (address module, bytes initData)[] validators, bytes callData) initData)",
  "function execute(bytes32 mode, bytes executionCalldata)",
  "function setRegistry(address registry, address[] attesters, uint8 threshold)",
  "function installModule(uint256 moduleTypeId, address module, bytes initData)",
  "function enableSessions((address sessionValidator, bytes sessionValidatorInitData, bytes32 salt, (address policy, bytes initData)[] userOpPolicies, ((bytes32 appDomainSeparator, string[] contentName)[] allowedERC7739Content, (address policy, bytes initData)[] erc1271Policies) erc7739Policies, (bytes4 actionTargetSelector, address actionTarget, (address policy, bytes initData)[] actionPolicies)[] actions, bool permitERC4337Paymaster)[] sessions)",
]);

const ERC7579_CALLTYPE_SINGLE = "0x00";
const ERC7579_CALLTYPE_BATCH = "0x01";

const INTEGER_FIELDS = [
  "nonce", "callGasLimit", "verificationGasLimit", "preVerificationGas", "maxFeePerGas",
  "maxPriorityFeePerGas", "paymasterVerificationGasLimit", "paymasterPostOpGasLimit",
] as const;

/**
 * Parse a user operation exported as JSON by the app that asks for the signature.
 *
 * @remarks
 * Integer fields must be strings, decimal (`"71473"`) or hex (`"0x11731"`), so large nonces keep
 * their precision. Addresses and bytes are hex strings. Unknown fields, such as `signature`, are ignored.
 *
 * @param json - The user operation JSON.
 * @returns The parsed {@link VerifiableUserOperation}.
 * @throws `Invalid user operation JSON` when a field is missing or malformed.
 */
export function parseUserOperationJson(json: string): VerifiableUserOperation {
  const raw: unknown = JSON.parse(json);
  const fail = (): never => { throw new Error("Invalid user operation JSON"); };
  if (!raw || typeof raw !== "object") fail();
  const input = raw as Record<string, unknown>;
  const integer = (v: unknown) => (typeof v === "string" && /^(0|[1-9][0-9]*|0x[0-9a-fA-F]+)$/.test(v) ? BigInt(v) : fail());
  const bytes = (v: unknown) => (typeof v === "string" && isHex(v, { strict: true }) && v.length % 2 === 0 ? (v as Hex) : fail());
  const address = (v: unknown) => (typeof v === "string" && isAddress(v, { strict: false }) ? (v as Address) : fail());

  const op: VerifiableUserOperation = {
    sender: address(input.sender),
    nonce: integer(input.nonce),
    callData: bytes(input.callData),
    callGasLimit: integer(input.callGasLimit),
    verificationGasLimit: integer(input.verificationGasLimit),
    preVerificationGas: integer(input.preVerificationGas),
    maxFeePerGas: integer(input.maxFeePerGas),
    maxPriorityFeePerGas: integer(input.maxPriorityFeePerGas),
  };
  if (input.factory !== undefined && input.factory !== null) {
    op.factory = address(input.factory);
    op.factoryData = bytes(input.factoryData ?? "0x");
  }
  if (input.paymaster !== undefined && input.paymaster !== null) {
    op.paymaster = address(input.paymaster);
    op.paymasterVerificationGasLimit = integer(input.paymasterVerificationGasLimit ?? "0");
    op.paymasterPostOpGasLimit = integer(input.paymasterPostOpGasLimit ?? "0");
    op.paymasterData = bytes(input.paymasterData ?? "0x");
  }
  for (const field of INTEGER_FIELDS) {
    const value = op[field];
    if (value !== undefined && value >= 2n ** 256n) fail();
  }
  return op;
}

const uint128 = (value: bigint) => numberToHex(value, { size: 16 });

/**
 * Recompute the ERC-4337 v0.7 user operation hash, the 32 bytes a wallet shows as `message - 0x…`.
 *
 * @remarks
 * Offline and dependency-free: this is `EntryPoint.getUserOpHash` written out field by field, so a
 * reviewer can check it against the EntryPoint source. Zyfai's owner-signed operations (account
 * deployment, module install, session enable) are signed with `personal_sign` over this hash.
 *
 * @param userOp - The exact user operation the app will submit, after gas and paymaster fields are filled.
 * @param chainId - The chain the operation runs on, for example `8453` for Base.
 * @param entryPoint - Defaults to {@link ENTRY_POINT_V07_ADDRESS}.
 * @returns The user operation hash.
 */
export function hashUserOperationV07(
  userOp: VerifiableUserOperation,
  chainId: number | bigint,
  entryPoint: Address = ENTRY_POINT_V07_ADDRESS,
): Hex {
  const initCode = userOp.factory ? concat([userOp.factory, userOp.factoryData ?? "0x"]) : "0x";
  const paymasterAndData = userOp.paymaster
    ? concat([
        userOp.paymaster,
        uint128(userOp.paymasterVerificationGasLimit ?? 0n),
        uint128(userOp.paymasterPostOpGasLimit ?? 0n),
        userOp.paymasterData ?? "0x",
      ])
    : "0x";
  const packed = encodeAbiParameters(
    [
      { type: "address" }, { type: "uint256" }, { type: "bytes32" }, { type: "bytes32" },
      { type: "bytes32" }, { type: "uint256" }, { type: "bytes32" }, { type: "bytes32" },
    ],
    [
      userOp.sender,
      userOp.nonce,
      keccak256(initCode),
      keccak256(userOp.callData),
      concat([uint128(userOp.verificationGasLimit), uint128(userOp.callGasLimit)]),
      userOp.preVerificationGas,
      concat([uint128(userOp.maxPriorityFeePerGas), uint128(userOp.maxFeePerGas)]),
      keccak256(paymasterAndData),
    ],
  );
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
      [keccak256(packed), entryPoint, BigInt(chainId)],
    ),
  );
}

function decodeCall(target: Address, value: bigint, data: Hex): DecodedUserOperationCall {
  const call: DecodedUserOperationCall = { target, value, selector: size(data) >= 4 ? slice(data, 0, 4) : "0x" };
  let decoded: { functionName: NonNullable<DecodedUserOperationCall["functionName"]>; args: readonly unknown[] };
  try {
    decoded = decodeFunctionData({ abi: KNOWN_CALLS_ABI, data }) as typeof decoded;
  } catch {
    return call;
  }
  call.functionName = decoded.functionName;
  call.args = decoded.args;
  if (decoded.functionName === "setupSafe") {
    const [initData] = decoded.args as [{ callData: Hex }];
    call.calls = [decodeCall(target, 0n, initData.callData)];
  } else if (decoded.functionName === "execute") {
    const [mode, executionCalldata] = decoded.args as [Hex, Hex];
    const callType = slice(mode, 0, 1);
    if (callType === ERC7579_CALLTYPE_BATCH) {
      const [executions] = decodeAbiParameters(
        [{ type: "tuple[]", components: [{ type: "address", name: "target" }, { type: "uint256", name: "value" }, { type: "bytes", name: "callData" }] }],
        executionCalldata,
      );
      call.calls = executions.map((e) => decodeCall(e.target, e.value, e.callData));
    } else if (callType === ERC7579_CALLTYPE_SINGLE) {
      call.calls = [decodeCall(
        slice(executionCalldata, 0, 20),
        BigInt(slice(executionCalldata, 20, 52)),
        size(executionCalldata) > 52 ? slice(executionCalldata, 52) : "0x",
      )];
    }
  }
  return call;
}

/**
 * Decode what a user operation will execute on the smart account.
 *
 * @remarks
 * Understands the Safe7579 first-deploy `setupSafe`, ERC-7579 `execute` (single and batch),
 * `setRegistry`, `installModule` and Smart Sessions `enableSessions`. Any other call is returned
 * with its target, value and selector only: decode it yourself before signing. Decoding does not
 * judge whether a module, policy or session signer is safe.
 *
 * @param userOp - The user operation, as parsed by {@link parseUserOperationJson}.
 * @returns The top-level call on the account, with nested calls under `calls`.
 */
export function decodeUserOperationCalls(userOp: Pick<VerifiableUserOperation, "sender" | "callData">): DecodedUserOperationCall {
  return decodeCall(userOp.sender, 0n, userOp.callData);
}
