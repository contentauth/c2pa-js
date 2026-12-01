---
"@contentauth/c2pa-utilities": patch
---

Export `fetchTrustResource` to download raw trust-resource text using Context's existing deadline, retry, size-limit, cancellation, and in-flight deduplication policies. Empty content is preserved; certificate validation and fallback decisions remain with callers.
