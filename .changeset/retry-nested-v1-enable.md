---
"@zyfai/sdk": patch
---

A later deposit from a Safe whose child is already deployed signs any remaining v1 enable userOp. Login can report an active session before that permission is on, and skipping the enable leaves withdrawal reverting with AA23.
