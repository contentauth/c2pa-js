---
'@contentauth/c2pa-node': patch
'@contentauth/c2pa-web': patch
'@contentauth/c2pa-wasm': patch
---

Add `Builder.derive()` to restore an independent builder from a working-store archive while preserving the original context, deferred intent, and export options. Add `Builder.removeAssertions(label)` to remove all exact-label matches without changing other assertions. Derivation preserves referenced thumbnails; unreferenced live resources are not carried over.
