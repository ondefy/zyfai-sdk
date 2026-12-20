# @zyfai/sdk

## 1.14.0

### Minor Changes

- [#143](https://github.com/ondefy/zyfai-sdk/pull/143) [`228c286`](https://github.com/ondefy/zyfai-sdk/commit/228c286bb7978cb21ac11b464f8fa7f5453c5be2) Thanks [@joepegler](https://github.com/joepegler)! - Expose authenticated read-only Bip chat via `sdk.bip.chat`, sharing the backend crew with in-app Bip; include a capability version for independent MCP adapters. Existing specialist and transaction methods are unchanged.

### Patch Changes

- [#131](https://github.com/ondefy/zyfai-sdk/pull/131) [`f9bcdf5`](https://github.com/ondefy/zyfai-sdk/commit/f9bcdf5dbc8bd01c2195e879d4548ef7ae36fbf4) Thanks [@joepegler](https://github.com/joepegler)! - Sign SIWE with the connected private key instead of asking the public RPC for personal_sign, and cover a real USDC manual allocation move.

## 1.13.0

### Minor Changes

- [#139](https://github.com/ondefy/zyfai-sdk/pull/139) [`a4bf734`](https://github.com/ondefy/zyfai-sdk/commit/a4bf7349ff63e1183bec7d8e5d2614655c69bd13) Thanks [@joepegler](https://github.com/joepegler)! - Expose authenticated read-only Bip specialist discovery, consultation and full-crew thesis review through `sdk.bip`, with typed completed and unavailable review responses.

## 1.12.0

### Minor Changes

- [#134](https://github.com/ondefy/zyfai-sdk/pull/134) [`669ea34`](https://github.com/ondefy/zyfai-sdk/commit/669ea341908e3d197c9e5d2fc0e0755307d6b400) Thanks [@joepegler](https://github.com/joepegler)! - Expose waiting_for_gas as a nonterminal deposit and withdrawal lifecycle state. Short allocation and settlement polls return queued states without throwing; document automatic retries, strict completion polling and Safe cash in partner TVL.

- [#133](https://github.com/ondefy/zyfai-sdk/pull/133) [`fa22232`](https://github.com/ondefy/zyfai-sdk/commit/fa22232feba8a8549ef6a88a0412ae4b9b1e1027) Thanks [@joepegler](https://github.com/joepegler)! - Add pool risk, collateral tiers, strategy and pool risk metrics, recent risk events, and an advanced pool status that includes the dashboard assessment.

### Patch Changes

- [#132](https://github.com/ondefy/zyfai-sdk/pull/132) [`d58784a`](https://github.com/ondefy/zyfai-sdk/commit/d58784a6514f3010e5d5ded4ea36e87843b00721) Thanks [@joepegler](https://github.com/joepegler)! - Sync agent-secrets `.cursorignore` (no runtime API change).

- [#137](https://github.com/ondefy/zyfai-sdk/pull/137) [`4701c50`](https://github.com/ondefy/zyfai-sdk/commit/4701c50848c26560a4ade64d9ab17bf0effd0880) Thanks [@joepegler](https://github.com/joepegler)! - Add an opt-in carry integration test for local discovery and owner position reads (run zyfai-defi-api on the default local data port when testing carry routes).

- [#129](https://github.com/ondefy/zyfai-sdk/pull/129) [`9cff9cc`](https://github.com/ondefy/zyfai-sdk/commit/9cff9cc8fbdfb1586510e97f803835be0104452a) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Waive the Ethereum mainnet minimum portfolio balance for the nested Safe integration test treasury (parent `0x0347d2b77E401895A26DC1125721e4A63914912A`, child `0x3Cd0ECecF970862a746d6e3977635B878f3FBC33`).

- [#136](https://github.com/ondefy/zyfai-sdk/pull/136) [`abfa2b5`](https://github.com/ondefy/zyfai-sdk/commit/abfa2b5bdb7b712897632d7fcaa3489c76e4211e) Thanks [@joepegler](https://github.com/joepegler)! - Sign SIWE with the connected local account when connectAccount is given a private key, so Node and integration tests do not call personal_sign on a public RPC.

## 1.11.1

### Patch Changes

- [#130](https://github.com/ondefy/zyfai-sdk/pull/130) [`2713e94`](https://github.com/ondefy/zyfai-sdk/commit/2713e94ab23f3a7d43cfa62d43399f5d053f7232) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Waive the Ethereum mainnet minimum portfolio balance for the nested Safe integration test treasury (parent `0x0347d2b77E401895A26DC1125721e4A63914912A`, child `0x3Cd0ECecF970862a746d6e3977635B878f3FBC33`).

## 1.11.0

### Minor Changes

- [#126](https://github.com/ondefy/zyfai-sdk/pull/126) [`435de34`](https://github.com/ondefy/zyfai-sdk/commit/435de34ec641e1aa9548d730122cfd0c33a7a679) Thanks [@joepegler](https://github.com/joepegler)! - Add dedicated Base cbBTC carry discovery, owner position reads, unsigned deposit reservation and registration, and full redemption helpers. Keep borrowing products separate from ordinary yield.

- [#127](https://github.com/ondefy/zyfai-sdk/pull/127) [`db099c3`](https://github.com/ondefy/zyfai-sdk/commit/db099c33505a8eb0164514e7ba1bc2cfb8d50558) Thanks [@joepegler](https://github.com/joepegler)! - Add `setManualAllocation` and `resumeOpportunityRebalance`, and return manual allocation targets from `getAssetTypeSettings`.

### Patch Changes

- [#69](https://github.com/ondefy/zyfai-sdk/pull/69) [`c6e06ea`](https://github.com/ondefy/zyfai-sdk/commit/c6e06ea9aa182626ebb6c63df3e832ea66b049a7) Thanks [@joepegler](https://github.com/joepegler)! - Automate SDK versioning and npm publishing when pull requests merge into release, and require a release changeset for every pull request into main.

## 1.10.2

### Patch Changes

- [#125](https://github.com/ondefy/zyfai-sdk/pull/125) [`a5f38d5`](https://github.com/ondefy/zyfai-sdk/commit/a5f38d59c7ae8e6e1ca2362ef6ff08ea0625e6b2) Thanks [@joepegler](https://github.com/joepegler)! - Waive the Ethereum mainnet minimum portfolio balance for Owney's nested Safe integration test treasury (parent `0x7EE3f9fEc0308F83f0f4319ea1515e80ABc3F05c`, child `0x29Ed9c1D69406dDB0f6D65084A9167FeDc471839`).

## 1.10.1

### Patch Changes

- [#123](https://github.com/ondefy/zyfai-sdk/pull/123) [`8505682`](https://github.com/ondefy/zyfai-sdk/commit/8505682a7f6c6465c346d59bf4a5b24fa77b2486) Thanks [@joepegler](https://github.com/joepegler)! - Nested Safe `deploySafe` always registers the agent session after deploy. `getNestedSafeOnboardingStatus` no longer returns a `register` suggested step.

## 1.10.0

### Minor Changes

- [#120](https://github.com/ondefy/zyfai-sdk/pull/120) [`c8e253b`](https://github.com/ondefy/zyfai-sdk/commit/c8e253ba12287d10898cdfb98a34565f16fa3d9f) Thanks [@joepegler](https://github.com/joepegler)! - Expose a serializable nested deposit proposal reference and exact resume method; never match a prior deposit by amount.

- [#122](https://github.com/ondefy/zyfai-sdk/pull/122) [`2581a8b`](https://github.com/ondefy/zyfai-sdk/commit/2581a8beb387432c005cb2a60aaceea5f9512dd9) Thanks [@joepegler](https://github.com/joepegler)! - Add `getNestedSafeOnboardingStatus` and nested onboarding helpers for parent Safe deploy, session, and portfolio state. Session readiness uses per-chain safe-deploy state, not only the account-level session flag.

### Patch Changes

- [#119](https://github.com/ondefy/zyfai-sdk/pull/119) [`2693a76`](https://github.com/ondefy/zyfai-sdk/commit/2693a76a772332d0158a0a4e0075e04aded94e35) Thanks [@joepegler](https://github.com/joepegler)! - Refresh signing clients when the connector or chain changes and reject mismatched authenticated write addresses.

- [#118](https://github.com/ondefy/zyfai-sdk/pull/118) [`520a740`](https://github.com/ondefy/zyfai-sdk/commit/520a740955f0f9b8bc0c7415a3ee59940fa4e227) Thanks [@joepegler](https://github.com/joepegler)! - Check nested session permissions and register the requested chain independently of the login session flag.

- [#117](https://github.com/ondefy/zyfai-sdk/pull/117) [`a44e3f9`](https://github.com/ondefy/zyfai-sdk/commit/a44e3f9f28077ba3b78154aa78e9aa25a4d43b1e) Thanks [@joepegler](https://github.com/joepegler)! - Resolve the backend-assigned child after onboarding an unregistered parent Safe on its first direct deposit.

## 1.9.2

### Patch Changes

- [#115](https://github.com/ondefy/zyfai-sdk/pull/115) [`95a33ca`](https://github.com/ondefy/zyfai-sdk/commit/95a33ca1e1930e582bddda1efb3755e752751262) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Wait up to 180 seconds for the typed-data Safe deploy, which the execution API answers only after the intent executes on-chain.

## 1.9.1

### Patch Changes

- [#113](https://github.com/ondefy/zyfai-sdk/pull/113) [`31f017b`](https://github.com/ondefy/zyfai-sdk/commit/31f017b49eba77b51500ceae78b75e76b0315f59) Thanks [@joepegler](https://github.com/joepegler)! - Treat a viem WalletClient as a wallet client in connectAccount, instead of calling eth_requestAccounts on its request method.

## 1.9.0

### Minor Changes

- [#113](https://github.com/ondefy/zyfai-sdk/pull/113) [`021f53c`](https://github.com/ondefy/zyfai-sdk/commit/021f53cfe5cd4e4fd00b315d6219fd99a469f159) Thanks [@joepegler](https://github.com/joepegler)! - Sign nested Safe deploy as EIP-712 typed data from the execution API, and register the intent session with chain id only. `createSafeOwnerProvider` is no longer a public export; the private-key threshold-1 fixture stays in the integration tests.

## 1.8.3

### Patch Changes

- [#111](https://github.com/ondefy/zyfai-sdk/pull/111) [`fed86f2`](https://github.com/ondefy/zyfai-sdk/commit/fed86f28ea4fa20b573a9bd33e6df6a7fe845dea) Thanks [@joepegler](https://github.com/joepegler)! - Nested deposits on an already deployed child Safe sign a pending enable without rewriting protocol selections.

## 1.8.2

### Patch Changes

- [#109](https://github.com/ondefy/zyfai-sdk/pull/109) [`af94fbe`](https://github.com/ondefy/zyfai-sdk/commit/af94fbecc9e814e19244d39a92adb2f349123eeb) Thanks [@joepegler](https://github.com/joepegler)! - A later deposit from a Safe whose child is already deployed signs any remaining v1 enable userOp. Login can report an active session before that permission is on, and skipping the enable leaves withdrawal reverting with AA23.

## 1.8.1

### Patch Changes

- [#107](https://github.com/ondefy/zyfai-sdk/pull/107) [`d8c52cf`](https://github.com/ondefy/zyfai-sdk/commit/d8c52cf62d7bf98bf01b421a10769a50e0022d0a) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Fix the nested Safe owner signature chain so a Safe-owned wallet can deploy and enable its agent session.

  Three signatures were built for the wrong verifier. The deploy userOp sent a bare ECDSA where the
  OwnableValidator holds the parent Safe as owner, which only accepts the Safe `v == 0` contract
  signature, so the userOp failed with `AA24`. The session signature was routed to the session's own
  validator instead of the OwnableValidator installed on the child Safe. And it signed the bare
  EIP-712 digest, while OwnableValidator checks that digest through `toEthSignedMessageHash`, so
  `session-keys/add` rejected it as an invalid signature.

  Do not wrap an EIP-7702 delegated EOA as a Safe contract signature. `eth_getCode` is set for those
  accounts, and they still sign as an EOA.

## 1.8.0

### Minor Changes

- Add createSafeOwnerProvider so a threshold-1 Safe can connect from one owner key.

## 1.7.0

### Minor Changes

- [#104](https://github.com/ondefy/zyfai-sdk/pull/104) [`cd0b7c4`](https://github.com/ondefy/zyfai-sdk/commit/cd0b7c49ed56cd532e9828c906a5cd4e55f4da06) Thanks [@joepegler](https://github.com/joepegler)! - Add nested Safe owner onboarding: EIP-712 session signatures, child Safe deploy via `safe-deploy`, Safe Transaction Service deposit polling, and chain guard when the parent Safe has no code on the target chain.

## 1.6.0

### Minor Changes

- [#101](https://github.com/ondefy/zyfai-sdk/pull/101) [`ff540ab`](https://github.com/ondefy/zyfai-sdk/commit/ff540ab6661df1dd9bec6293aba7d03e4571e321) Thanks [@joepegler](https://github.com/joepegler)! - Add an offline helper to recompute Smart Sessions v1 enable hashes.

- [#101](https://github.com/ondefy/zyfai-sdk/pull/101) [`ff540ab`](https://github.com/ondefy/zyfai-sdk/commit/ff540ab6661df1dd9bec6293aba7d03e4571e321) Thanks [@joepegler](https://github.com/joepegler)! - Add offline helpers to recompute an ERC-4337 v0.7 user operation hash and decode its account, module and session calls, so owners can check what they sign.

## 1.4.0

### Minor Changes

- [#98](https://github.com/ondefy/zyfai-sdk/pull/98) [`40b9b74`](https://github.com/ondefy/zyfai-sdk/commit/40b9b74605896e95a4ad5534abd0e99ebc9f21b8) Thanks [@joepegler](https://github.com/joepegler)! - Add optional getAvailablePools liveOnly and includeStatus flags, and getHistory rebalanceLegs. Defaults are unchanged.

## 1.3.2

### Patch Changes

- [#96](https://github.com/ondefy/zyfai-sdk/pull/96) [`079d400`](https://github.com/ondefy/zyfai-sdk/commit/079d400854a202ed421eecc49158f746d7cdbb8c) Thanks [@joepegler](https://github.com/joepegler)! - Allow USDT deposits on Arbitrum. The token address is the Arbitrum USDT contract used by the live Aave V3 reserve.

## 1.3.1

### Patch Changes

- [#97](https://github.com/ondefy/zyfai-sdk/pull/97) [`da9ddd8`](https://github.com/ondefy/zyfai-sdk/commit/da9ddd8d1982b37646945ba6062190953a48b42d) Thanks [@joepegler](https://github.com/joepegler)! - getAPYPerStrategy sends yieldmaxxing to the data API as async

## 1.3.0

### Minor Changes

- [#95](https://github.com/ondefy/zyfai-sdk/pull/95) [`cea2970`](https://github.com/ondefy/zyfai-sdk/commit/cea297098e7f50559d04a0fb08d4c7d958077ba4) Thanks [@ihebabidi24](https://github.com/ihebabidi24)! - Add WBTC as a managed deposit asset on Ethereum Mainnet and Arbitrum (8 decimals). Like WETH, its minimum portfolio balance is quoted in USD ($10,000 on Mainnet, $10 on Arbitrum) and converted from the live Data API `wbtc` price at deposit time. WBTC joins the first-deposit protocol setup, `pauseAgent`/`resumeAgent`, and `setStrategyWithProtocols` through `getManagedAssets()`. cbBTC on Base is a separate asset and is not aliased to WBTC.

  `getVolume` now accepts `"usdt"`, and `getHistory`'s `assetType` filter accepts every supported asset (`usdt`, `pyusd`, `nvdac`, `wbtc` in addition to `usdc`, `eth`, `eurc`). New exported types: `VolumeAssetType`, `HistoryAssetType`.

## 1.2.0

### Patch Changes

- [#91](https://github.com/ondefy/zyfai-sdk/pull/91) [`a7dadb3`](https://github.com/ondefy/zyfai-sdk/commit/a7dadb3c49ca7ddd1a74d3968f71075884eed656) Thanks [@joepegler](https://github.com/joepegler)! - Turn on auto-selection of later vaults when a strategy is chosen, including conservative, and on a first deposit that has no profile yet.

- [#86](https://github.com/ondefy/zyfai-sdk/pull/86) [`262732b`](https://github.com/ondefy/zyfai-sdk/commit/262732bfb348bd9001c7525232430cb8dcdfbbba) Thanks [@joepegler](https://github.com/joepegler)! - Opportunity reads request live pools unless the caller passes `not_live`.

## 1.1.0

### Minor Changes

- [#88](https://github.com/ondefy/zyfai-sdk/pull/88) [`c700e5a`](https://github.com/ondefy/zyfai-sdk/commit/c700e5a1a8b48a0db5d735c39938785274b9ae97) Thanks [@joepegler](https://github.com/joepegler)! - Use a sponsored ERC-2612 permit for eligible direct first deposits. Add a status method to recover a first-deposit intent after an interrupted submission.

- [#87](https://github.com/ondefy/zyfai-sdk/pull/87) [`8c5f7d7`](https://github.com/ondefy/zyfai-sdk/commit/8c5f7d793f148eb6e5edfbadbdf15bde6e5e6dc5) Thanks [@joepegler](https://github.com/joepegler)! - Add `getBalancedOpportunities` and `getAdvancedOpportunities` as the preferred opportunity readers for the balanced and advanced strategy tiers (`conservative` | `balanced` | `advanced`). `getAggressiveOpportunities` and `getAsyncOpportunities` remain as deprecated aliases with identical HTTP behaviour and legacy `strategyType` labels (`aggressive`, `yieldmaxxing`).

### Patch Changes

- [#88](https://github.com/ondefy/zyfai-sdk/pull/88) [`c700e5a`](https://github.com/ondefy/zyfai-sdk/commit/c700e5a1a8b48a0db5d735c39938785274b9ae97) Thanks [@joepegler](https://github.com/joepegler)! - Fall back to ERC-20 transfer on any 404 from the first-permit-deposit availability endpoint, not only when the error message matches a legacy Express shape.

## 1.0.0

### Major Changes

- [`a3a65e5`](https://github.com/ondefy/zyfai-sdk/commit/a3a65e5be26ee50cc5de6061c9182a84f8c65538) Thanks [@joepegler](https://github.com/joepegler)! - Public strategy tokens are `conservative`, `balanced`, and `advanced`. `aggressive` and `yieldmaxxing` are no longer accepted.

## 0.13.0

### Minor Changes

- [#84](https://github.com/ondefy/zyfai-sdk/pull/84) [`547e53a`](https://github.com/ondefy/zyfai-sdk/commit/547e53a144145bd8db0464e8a325a9d2dc515db7) Thanks [@ihebabidi24](https://github.com/ihebabidi24)! - Add `buildRzfiClaimTransaction`: the rZFI claim as unsigned `{ to, data, value }` for the owner EOA to sign and send.

## 0.12.0

### Minor Changes

- [#83](https://github.com/ondefy/zyfai-sdk/pull/83) [`3d69227`](https://github.com/ondefy/zyfai-sdk/commit/3d6922735ed733fdf148a6fd6c6db33820ea3f47) Thanks [@ihebabidi24](https://github.com/ihebabidi24)! - Add `getBaseMerklCampaigns()`: current APR, TVL and dates for Zyfai's Merkl incentive campaigns on Base.

- [#83](https://github.com/ondefy/zyfai-sdk/pull/83) [`3d69227`](https://github.com/ondefy/zyfai-sdk/commit/3d6922735ed733fdf148a6fd6c6db33820ea3f47) Thanks [@ihebabidi24](https://github.com/ihebabidi24)! - Add `prepareRzfiClaim` / `submitRzfiClaim`: a gas-sponsored rZFI claim where the integrator signs the userOp hash in its own pipeline (the SDK never signs).

## 0.11.2

### Patch Changes

- [#79](https://github.com/ondefy/zyfai-sdk/pull/79) [`9b5fb4d`](https://github.com/ondefy/zyfai-sdk/commit/9b5fb4d29d3a913444de64698869ac9d2fe30fae) Thanks [@joepegler](https://github.com/joepegler)! - Fix agent-channel `setStrategyWithProtocols` so strategy changes on assets that already include the target chain persist via `PATCH /users/me` instead of a silent `agent-deposit-setup` no-op. Treat `applied: false` from deposit-setup as an error.

- [#79](https://github.com/ondefy/zyfai-sdk/pull/79) [`9b5fb4d`](https://github.com/ondefy/zyfai-sdk/commit/9b5fb4d29d3a913444de64698869ac9d2fe30fae) Thanks [@joepegler](https://github.com/joepegler)! - Run `ensureFirstDepositSetup` and `prepareDeposit` profile setup when an asset has chains configured but `protocols` is empty, so deposits can allocate instead of skipping setup.

## 0.11.1

### Patch Changes

- [#81](https://github.com/ondefy/zyfai-sdk/pull/81) [`b4caaac`](https://github.com/ondefy/zyfai-sdk/commit/b4caaaca12446e7c222f4495b48c9d8b3646b359) Thanks [@joepegler](https://github.com/joepegler)! - Accept optional slippageBps on swap deposits. The default stays 200 basis points, with a maximum of 500, and the value is fixed when the funding order is created.

## 0.11.0

### Minor Changes

- [#81](https://github.com/ondefy/zyfai-sdk/pull/81) [`3174262`](https://github.com/ondefy/zyfai-sdk/commit/3174262be97868161fc9251dc490755a9a7e7a3a) Thanks [@joepegler](https://github.com/joepegler)! - Add sendDirectDeposit and sendSwapDeposit. sendDeposit still transfers a collateral the wallet already holds, and swaps any other spend token into that collateral through Relay.

### Patch Changes

- [#81](https://github.com/ondefy/zyfai-sdk/pull/81) [`3174262`](https://github.com/ondefy/zyfai-sdk/commit/3174262be97868161fc9251dc490755a9a7e7a3a) Thanks [@joepegler](https://github.com/joepegler)! - sendSwapDeposit rejects a reused orderId when the caller origin or destination does not match the stored funding order.

- [#81](https://github.com/ondefy/zyfai-sdk/pull/81) [`3174262`](https://github.com/ondefy/zyfai-sdk/commit/3174262be97868161fc9251dc490755a9a7e7a3a) Thanks [@joepegler](https://github.com/joepegler)! - Use the refreshed Relay quote's destination minimum for the portfolio floor when a funding order has no stored minimum.

## 0.10.0

### Minor Changes

- [#74](https://github.com/ondefy/zyfai-sdk/pull/74) [`d4891e1`](https://github.com/ondefy/zyfai-sdk/commit/d4891e1c89b8fe03622ffda3e8366f35ce958e4c) Thanks [@joepegler](https://github.com/joepegler)! - Add deposit position and withdraw lifecycle polling helpers (`waitForDepositPosition`, `getWithdrawStatus`, `waitForWithdrawSettlement`, `waitForWithdrawComplete`) with chain-specific intervals. Treat `async_claiming` as a terminal short-poll state so resume/retry does not spuriously time out.

- [#75](https://github.com/ondefy/zyfai-sdk/pull/75) [`0dadf89`](https://github.com/ondefy/zyfai-sdk/commit/0dadf8912031193224a8eccf4360ad33fbdf099a) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Waive the Ethereum mainnet minimum portfolio balance for one POC wallet (EOA `0x2db791F63C8b12BDe9A3fe31aFA8ad491F47d60F` and Safe `0xAe72CB0F7d604a8FF742D96031104506186638E3`). `prepareDeposit` and `sendDeposit` still enforce the 10,000 unit and $10,000 floors for every other address.

## 0.8.0

### Minor Changes

- [#72](https://github.com/ondefy/zyfai-sdk/pull/72) [`e234c44`](https://github.com/ondefy/zyfai-sdk/commit/e234c44202311071d6a086dbbaba90b120e86a01) Thanks [@joepegler](https://github.com/joepegler)! - Add USDT and PYUSD as Ethereum mainnet managed deposit assets (10,000 unit minimum on mainnet, same as USDC/EURC). USDT is no longer aliased under the USDC asset config. `sendDeposit` uses a no-return `transfer` ABI for USDT so mainnet simulation succeeds.

  `convertAssetInternally()` now maps USDT and PYUSD via `ASSET_CONFIGS`, so managed-asset flows (`pauseAgent`, `resumeAgent`, `setStrategyWithProtocols` without `asset`, and strict first-deposit protocol setup) no longer throw when iterating past USDC/WETH/EURC.

## 0.6.0

### Patch Changes

- Pre-validate managed assets and chains in `setStrategyWithProtocols` before any profile writes.

- Split validation in setStrategyWithProtocols

### Minor Changes

- [#70](https://github.com/ondefy/zyfai-sdk/pull/70) [`445067a`](https://github.com/ondefy/zyfai-sdk/commit/445067aa423092794c8c9184a787856cc6587c1c) Thanks [@joepegler](https://github.com/joepegler)! - Add `getManagedAssets()` and `ZyfaiSDK.setStrategyWithProtocols()` for bulk strategy changes with auto-selected protocols.

## 0.5.0

### Minor Changes

- [#67](https://github.com/ondefy/zyfai-sdk/pull/67) [`2d3c22a`](https://github.com/ondefy/zyfai-sdk/commit/2d3c22af135b8d3e87d94d0bbe2654b46aa48042) Thanks [@joepegler](https://github.com/joepegler)! - Add `waitForAgentDepositIntent` and `waitForAgentDepositHandover` so MCP agents can poll signing completion and custody credit during browser deposit handoff.

- [#67](https://github.com/ondefy/zyfai-sdk/pull/67) [`2d3c22a`](https://github.com/ondefy/zyfai-sdk/commit/2d3c22af135b8d3e87d94d0bbe2654b46aa48042) Thanks [@joepegler](https://github.com/joepegler)! - Add agent deposit intent helpers for MCP prepare/enter flows, rename enter-intent APIs to deposit intents, and align consume with deposit proof fields.

## 0.4.1

### Patch Changes

- [#62](https://github.com/ondefy/zyfai-sdk/pull/62) [`7415c5a`](https://github.com/ondefy/zyfai-sdk/commit/7415c5aa06808be9073edf34044a3a4e22b5a790) Thanks [@joepegler](https://github.com/joepegler)! - Align the npm package description and discovery keywords with Zyfai's current self-custodial yield-agent positioning and supported execution chains.

- [#63](https://github.com/ondefy/zyfai-sdk/pull/63) [`8a8d831`](https://github.com/ondefy/zyfai-sdk/commit/8a8d831ddb5ef55bd0c0de28b0658f3ef56bb7d7) Thanks [@joepegler](https://github.com/joepegler)! - Lower L2 minimum portfolio balances to 10 USDC/EURC and $10 of WETH or NVDAc so small deposits pass client-side checks. Mainnet floors stay at 10,000 units and $10,000 of WETH.

## 0.4.0

### Minor Changes

- [#60](https://github.com/ondefy/zyfai-sdk/pull/60) [`63b0cc4`](https://github.com/ondefy/zyfai-sdk/commit/63b0cc425db4afcc6f14890b7d60572ff099bd41) Thanks [@joepegler](https://github.com/joepegler)! - Add agent deposit-setup endpoint support for MCP prepare flows; scope first-deposit profile to prepare asset and chain when `channel` is `agent`.

- [#60](https://github.com/ondefy/zyfai-sdk/pull/60) [`4d179c1`](https://github.com/ondefy/zyfai-sdk/commit/4d179c1b561477e7e544748c71fb8f35fa9159b4) Thanks [@joepegler](https://github.com/joepegler)! - Agent enter-intent consume now requires `txHash` and `depositId` after `log_deposit`, returns intent status, and resolve includes `ownerAddress` for signing-page wallet checks.

- [#60](https://github.com/ondefy/zyfai-sdk/pull/60) [`63b0cc4`](https://github.com/ondefy/zyfai-sdk/commit/63b0cc425db4afcc6f14890b7d60572ff099bd41) Thanks [@joepegler](https://github.com/joepegler)! - Add agent enter-intent status, complete, and signing-ticket resolve helpers for MCP external signing

- [#59](https://github.com/ondefy/zyfai-sdk/pull/59) [`9927e31`](https://github.com/ondefy/zyfai-sdk/commit/9927e31a9857f070e48eaa447d765ed90fad0a51) Thanks [@joepegler](https://github.com/joepegler)! - Add forUser sessions, prepareDeposit, getAssetTypeSettings, and agent deposit-intent APIs for MCP agents

### Patch Changes

- [#61](https://github.com/ondefy/zyfai-sdk/pull/61) [`a7e596e`](https://github.com/ondefy/zyfai-sdk/commit/a7e596e890f3865e2cbfa52dc49edbbc45a7897f) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Net onchain earnings now apply the 10% fee to lifetime and unrealized as well as current. Those ledger buckets are gross, so the previous net total included fees already paid.

- [#58](https://github.com/ondefy/zyfai-sdk/pull/58) [`29ded4c`](https://github.com/ondefy/zyfai-sdk/commit/29ded4c56ce037c433ab32ee7415ca5e075a1571) Thanks [@joepegler](https://github.com/joepegler)! - Improved integration test flows for smoke tests

- Add MCP support

## 0.3.0

### Minor Changes

- [#50](https://github.com/ondefy/zyfai-sdk/pull/50) [`f6afa9f`](https://github.com/ondefy/zyfai-sdk/commit/f6afa9fad2e502da1871cf3f45ed0ab8b68be346) Thanks [@joepegler](https://github.com/joepegler)! - Deposit lifecycle helpers

- [#54](https://github.com/ondefy/zyfai-sdk/pull/54) [`80ca377`](https://github.com/ondefy/zyfai-sdk/commit/80ca377859eed9b99e8f2ff10be3a8eeaf53d8e5) Thanks [@PaulDeFi](https://github.com/PaulDeFi)! - Add NVDAc as a Base-only managed asset, with `setAssetStrategy` to switch one asset's strategy and a `withdrawFunds` error when an async redemption is already in flight for the same pool.

## 0.2.57

### Patch Changes

- [#46](https://github.com/ondefy/zyfai-sdk/pull/46) [`a84a61b`](https://github.com/ondefy/zyfai-sdk/commit/a84a61bdd99bbaa169157b417d418fe19dfa0716) Thanks [@joepegler](https://github.com/joepegler)! - Add Changesets for versioning and changelogs (manual npm publish).
