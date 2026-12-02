---
"@zyfai/sdk": patch
---

Fix the nested Safe owner signature chain so a Safe-owned wallet can deploy and enable its agent session.

Three signatures were built for the wrong verifier. The deploy userOp sent a bare ECDSA where the
OwnableValidator holds the parent Safe as owner, which only accepts the Safe `v == 0` contract
signature, so the userOp failed with `AA24`. The session signature was routed to the session's own
validator instead of the OwnableValidator installed on the child Safe. And it signed the bare
EIP-712 digest, while OwnableValidator checks that digest through `toEthSignedMessageHash`, so
`session-keys/add` rejected it as an invalid signature.

Do not wrap an EIP-7702 delegated EOA as a Safe contract signature. `eth_getCode` is set for those
accounts, and they still sign as an EOA.

A later deposit from a Safe whose child is already deployed signs any remaining v1 enable userOp.
Login can report an active session before that permission is on, and skipping the enable leaves
withdrawal reverting with `AA23`.
