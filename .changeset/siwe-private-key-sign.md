---
"@zyfai/sdk": patch
---

Sign SIWE with the connected local account when connectAccount is given a private key, so Node and integration tests do not call personal_sign on a public RPC.
