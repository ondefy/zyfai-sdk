/**
 * Mainnet portfolio minimum waived for partner integration test wallets.
 *
 * POC: EOA 0x2db791F63C8b12BDe9A3fe31aFA8ad491F47d60F,
 *      Safe 0xAe72CB0F7d604a8FF742D96031104506186638E3
 * Owney (nested Safe, 2-of-2): parent 0x7EE3f9fEc0308F83f0f4319ea1515e80ABc3F05c,
 *      child 0x29Ed9c1D69406dDB0f6D65084A9167FeDc471839
 * Nested Safe: parent 0x0347d2b77E401895A26DC1125721e4A63914912A,
 *      child 0x3Cd0ECecF970862a746d6e3977635B878f3FBC33
 *
 * Other addresses keep MIN_PORTFOLIO_BALANCE / MIN_PORTFOLIO_USD.
 */
const MAINNET_MIN_PORTFOLIO_EXEMPT_ADDRESSES = new Set([
  "0x2db791f63c8b12bde9a3fe31afa8ad491f47d60f",
  "0xae72cb0f7d604a8ff742d96031104506186638e3",
  "0x7ee3f9fec0308f83f0f4319ea1515e80abc3f05c",
  "0x29ed9c1d69406ddb0f6d65084a9167fedc471839",
  "0x0347d2b77e401895a26dc1125721e4a63914912a",
  "0x3cd0ececf970862a746d6e3977635b878f3fbc33",
]);

export function isMainnetMinPortfolioExempt(
  chainId: number,
  ...addresses: Array<string | null | undefined>
): boolean {
  if (chainId !== 1) {
    return false;
  }
  return addresses.some(
    (address) =>
      typeof address === "string" &&
      MAINNET_MIN_PORTFOLIO_EXEMPT_ADDRESSES.has(address.toLowerCase()),
  );
}