/**
 * Verify an owner-signed user operation before signing it.
 *
 *   npx tsx examples/verify-user-operation.ts <userop.json> [walletMessage] [chainId]
 *
 * userop.json is the JSON the app shows before the wallet prompt.
 * walletMessage is the `message - 0x…` your wallet asks you to sign.
 * chainId defaults to 8453 (Base).
 */
import { readFileSync } from "node:fs";
import { decodeAbiParameters } from "viem";
import {
  decodeUserOperationCalls,
  hashUserOperationV07,
  parseUserOperationJson,
  type DecodedUserOperationCall,
} from "../dist/index";

type Policy = { policy: string };
type Session = {
  sessionValidator: string;
  sessionValidatorInitData: `0x${string}`;
  userOpPolicies: Policy[];
  actions: { actionTarget: string; actionTargetSelector: string; actionPolicies: Policy[] }[];
  permitERC4337Paymaster: boolean;
};

function sessionSigners(initData: `0x${string}`): string {
  try {
    const [threshold, owners] = decodeAbiParameters([{ type: "uint256" }, { type: "address[]" }], initData);
    return `${owners.join(", ")} (${threshold} of ${owners.length})`;
  } catch {
    return `undecoded init data ${initData}`;
  }
}

function print(call: DecodedUserOperationCall, indent = ""): void {
  const value = call.value > 0n ? ` value=${call.value}` : "";
  console.log(`${indent}${call.functionName ?? `unknown selector ${call.selector}`} on ${call.target}${value}`);
  const args = call.args ?? [];
  if (call.functionName === "setupSafe") {
    const [init] = args as [{ owners: string[]; threshold: bigint; validators: { module: string }[] }];
    console.log(`${indent}  Safe owners: ${init.owners.join(", ")} (threshold ${init.threshold})`);
    console.log(`${indent}  validators: ${init.validators.map((v) => v.module).join(", ")}`);
  } else if (call.functionName === "setRegistry") {
    console.log(`${indent}  registry=${args[0]} attesters=[${(args[1] as string[]).join(", ")}] threshold=${args[2]}`);
  } else if (call.functionName === "installModule") {
    console.log(`${indent}  module type ${args[0]}: ${args[1]}`);
  } else if (call.functionName === "enableSessions") {
    for (const session of args[0] as Session[]) {
      console.log(`${indent}  session signers: ${sessionSigners(session.sessionValidatorInitData)}`);
      console.log(`${indent}  session validator: ${session.sessionValidator}`);
      console.log(`${indent}  userOp policies: ${session.userOpPolicies.map((p) => p.policy).join(", ") || "none"}`);
      for (const action of session.actions) {
        console.log(`${indent}  allowed action: ${action.actionTargetSelector} on ${action.actionTarget}`);
      }
    }
  }
  for (const nested of call.calls ?? []) print(nested, `${indent}  `);
}

const [file, walletMessage, chainId = "8453"] = process.argv.slice(2);
if (!file) {
  console.error("Usage: npx tsx examples/verify-user-operation.ts <userop.json> [walletMessage] [chainId]");
  process.exit(1);
}

const userOp = parseUserOperationJson(readFileSync(file, "utf8"));
const hash = hashUserOperationV07(userOp, BigInt(chainId));

console.log(`chain        ${chainId}`);
console.log(`account      ${userOp.sender}`);
console.log(`deploys      ${userOp.factory ? `yes (factory ${userOp.factory})` : "no"}`);
console.log(`hash         ${hash}`);
if (walletMessage) {
  const match = walletMessage.toLowerCase() === hash.toLowerCase();
  console.log(`wallet       ${walletMessage}  ${match ? "MATCH" : "MISMATCH - do not sign"}`);
}
console.log("\ncalls");
print(decodeUserOperationCalls(userOp), "  ");
