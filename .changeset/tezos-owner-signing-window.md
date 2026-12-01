---
"@zyfai/sdk": patch
---

Export `PIMLICO_SPONSORSHIP_VALID_FOR_SECONDS` and `OWNER_SIGNED_PAYMASTER_CONTEXT`
for partner multisig setup: pass `validForSeconds: 3600` in Pimlico
`paymasterContext` when preparing owner-signed deploy/setup user operations
(default sponsorship is 10 minutes).