# @contentauth/c2pa-node

## 0.12.6

### Patch Changes

- 1531f61: Add `ocspResponses` to `JsCallbackSignerConfig` and `LocalSigner.newSigner` to staple pre-fetched OCSP responses for the signing certificate chain into signatures.

## 0.12.5

### Patch Changes

- cf5b22c: chore: Bump c2pa-rs version to v0.92.9

## 0.12.4

### Patch Changes

- d5ec32b: Add `Builder.derive()` to restore an independent builder from a working-store archive while preserving the original context, deferred intent, and export options. Add `Builder.removeAssertions(label)` to remove all exact-label matches without changing other assertions. Derivation preserves referenced thumbnails; unreferenced live resources are not carried over.

## 0.12.3

### Patch Changes

- 9572a42: chore: Bump c2pa-rs version to v0.92.4
- Updated dependencies [b97a0bc]
  - @contentauth/c2pa-utilities@0.5.3

## 0.12.2

### Patch Changes

- 0389036: Reuse native C2PA context handles across Node readers and builders for each Context's identical resolved settings, avoiding repeated settings transfer and parsing.

  Successful settings resolution remains memoized within each JavaScript Context. Create a new Context to resolve updated trust resources; existing Readers and Builders retain their construction-time settings.

## 0.12.1

### Patch Changes

- 4bae64f: chore: Bump c2pa-rs version to v0.92.0
- f333df7: fix: Switch locking order in watermarking/image load
- 214677a: fix: Update trust handling
- Updated dependencies [214677a]
  - @contentauth/c2pa-utilities@0.5.2

## 0.12.0

### Minor Changes

- 705cc17: Upgrade to TrustMark 0.5 and expose opt-in P/Q watermark removal with separately downloaded removal models. Preserve dimensions and alpha in the returned PNG, enforce input and decoded-image limits, and reject removal when its model was not loaded. Document that output does not preserve image metadata or embedded C2PA manifests.

### Patch Changes

- 0b59c97: feat: Add COSE handler forwarding to node

## 0.11.0

### Minor Changes

- 5c1a8c6: Remove deprecated raw-settings SDK creation paths in favor of Context.

  - Node: remove synchronous `Builder.new`/`Builder.withJson`, raw settings factory arguments, and the `C2paSettings`, `SettingsContext`, `TrustConfig` and `VerifyConfig` types. Use `newAsync`/`withJsonAsync` and pass a Context to Reader/Builder factories. Omitted contexts use shared defaults; explicit null is no longer accepted.
  - Web, including `/inline`: remove `Config.settings`, `c2pa.reader`/`c2pa.builder` and their factory types. Pass a Context to the static Reader/Builder methods.
  - Re-export the single utilities Context class from Node and both web entry points without bundling a separate copy. Context subclasses retain constructor identity and compatible types across packages resolving the same utilities version.

  The current Settings configuration types and low-level helpers remain available for constructing Context configuration. Native/WASM settings serialization is unchanged.

- ca4bf52: Update the JavaScript bindings and generated types to the published c2pa-rs 0.92.0 crate.

  Forward the signing Context through identity-signer timestamp requests, remove the unsupported Role export, and update validation and byte-string expectations for the upstream release.

### Patch Changes

- Updated dependencies [ca4bf52]
  - @contentauth/c2pa-types@0.8.0
  - @contentauth/c2pa-utilities@0.5.1

## 0.10.1

### Patch Changes

- Updated dependencies [e1dd252]
- Updated dependencies [9973341]
  - @contentauth/c2pa-utilities@0.5.0

## 0.10.0

### Minor Changes

- 1406314: Add `encodeSignerPayload` and the `SignerPayloadInput` type to encode a CAWG SignerPayload as canonical CBOR (synchronous in Node, asynchronous via the `C2pa` instance's worker in Web).

## 0.9.12

### Patch Changes

- 78bed7a: Release channels in node to avoid keeping process alive
- f6bd783: c2pa-rs version bump to c2pa-rs v0.90.10
- f929896: Adds support for resolving trust-anchor URLs from `Context` settings before creating Node Readers and Builders via `Context`-based async constructors. This is an additive change; previously, the `Context` path only merged defaults and serialized settings without considering trust-anchor URLs.
- 66d9e48: Fix `CallbackSigner` silently ignoring `tsaUrl` and `tsaHeaders` when signing with `Builder.signAsync`, `signConfigAsync` or `identitySignAsync`. Since 0.9.8, manifests were signed without an RFC 3161 time-stamp and the TSA was never contacted.
- 61f9345: Add SdkConfig, a second Context constructor argument for SDK-side configuration, starting with maxSizeInBytes. Each SDK keeps its existing asset size limit as the default, so behavior is unchanged.
- 6d22046: Add update manifest attribute API, make sure it supports strings too
- Updated dependencies [f6bd783]
- Updated dependencies [61f9345]
  - @contentauth/c2pa-types@0.7.8
  - @contentauth/c2pa-utilities@0.4.0

## 0.9.11

### Patch Changes

- f0ceda3: Update to c2pa-rs 0.91.7, including patched native TLS certificate verification and roots for the eMudhra incident. JavaScript HTTPS paths still require a patched Node.js runtime or browser independently of the Rust SDK.
- Updated dependencies [f0ceda3]
  - @contentauth/c2pa-types@0.7.7
  - @contentauth/c2pa-utilities@0.3.3

## 0.9.10

### Patch Changes

- 29520c7: Update to c2pa-rs v0.91.3.
- Updated dependencies [29520c7]
  - @contentauth/c2pa-utilities@0.3.2
  - @contentauth/c2pa-types@0.7.6

## 0.9.9

### Patch Changes

- e29811b: Add ability to modify assertions
- a0057f8: Update to Trustmark version 0.4.0.
- b862120: Bump Trustmark crate dependency to v0.3.0 for c2pa-node.

## 0.9.8

### Patch Changes

- e454a78: Update to c2pa-rs v0.91.0.
- abe6b75: Support optional (empty) mime types for Readers. Prefer supplying the mime type explicitly whenever it's known — omitting it falls back to slower, less reliable byte-based format detection in the native library.
- f5141d9: Fix typings errors and avoid potential udnerflow
- Updated dependencies [e454a78]
  - @contentauth/c2pa-utilities@0.3.1
  - @contentauth/c2pa-types@0.7.5

## 0.9.7

### Patch Changes

- c0aa55c: Add credential holder for CAWG to c2pa-web.
  Swap c2pa_cbor for ciborium in c2pa-node.

## 0.9.6

### Patch Changes

- 4aa0a07: Use Context as the new way to construct and configure Reader and Builder objects. Deprecate Settings-based workflows.
- Updated dependencies [92a1619]
  - @contentauth/c2pa-utilities@0.3.0

## 0.9.5

### Patch Changes

- 8d8536f: c2pa-rs version bump to v0.90.22

## 0.9.4

### Patch Changes

- 843c2d0: c2pa-rs version bump to v0.90.20

## 0.9.3

### Patch Changes

- 4abe0a1: Switch fs-extra import from namespace import to default import.

## 0.9.2

### Patch Changes

- afccc92: Update c2pa-rs from 0.90.15->0.90.16
- f9553a7: Remove redundant archive-metadata assertion filtering
- Updated dependencies [afccc92]
  - @contentauth/c2pa-types@0.7.4
  - @contentauth/c2pa-utilities@0.2.2

## 0.9.1

### Patch Changes

- 9c87188: Republish to fix `@contentauth/c2pa-utilities` dependency, which resolved to `0.2.0` — the broken version published with an unresolved `workspace:*` dependency of its own (see the `c2pa-utilities` patch in this same release). This release has no source changes; it exists to pick up the corrected `c2pa-utilities` version once published.
- Updated dependencies [a62320c]
  - @contentauth/c2pa-utilities@0.2.1

## 0.9.0

### Minor Changes

- b3b3196: Introduce new c2pa-utilities package, and update c2pa-web and c2pa-node to use it.
- f2f6ada: Move the Reader asset size check into `c2pa-utilities`, shared by both `c2pa-web` and `c2pa-node`. `c2pa-node`'s Reader now validates asset size before reading, using its own server-appropriate limit.

  `validateAssetSize` treats a `maxSizeInBytes` of `0` as a request to use the new `DEFAULT_MAX_SIZE_IN_BYTES`, and throws a `RangeError` for non-finite or negative size/limit values.

### Patch Changes

- 2de9ba5: c2pa-rs bump
- facb1f0: Bump c2pa-rs version to 0.90.14
- 1102535: Bump c2pa-rs version to v0.90.10
- 4c8ad00: c2pa-rs version bump to v0.90.12
- b82e854: Bump c2pa-rs to v0.90.15
- 0f42fe8: Consolidate the `SigningAlg` type into `@contentauth/c2pa-utilities` (derived from `@contentauth/c2pa-types`'s schema-generated type). Re-use `ManifestAssertionKind` from `@contentauth/c2pa-types` instead of a duplicate hand-written copy. Fix `c2pa-node`'s `package.json` to list `@contentauth/c2pa-types` as a `dependency` rather than a `devDependency`, matching `c2pa-web`.
- Updated dependencies [f038dc1]
- Updated dependencies [b3b3196]
- Updated dependencies [f2f6ada]
- Updated dependencies [0f42fe8]
  - @contentauth/c2pa-utilities@0.2.0

## 0.8.3

### Patch Changes

- bd63c58: Add updateActions builder methods

## 0.8.2

### Patch Changes

- dc1f034: Bump c2pa-rs version to v0.90.5

## 0.8.1

### Patch Changes

- b558be8: feat: incorporate c2pa builder filter_actions_and_ingredients
- a5a904b: Update c2pa to 0.90.4

## 0.8.0

### Minor Changes

- 684942a: Strip archive metadata assertion when constructing builder from archive

### Patch Changes

- 219c3df: Fix node binary download

## 0.7.0

### Minor Changes

- fc4f6e3: Include new experimental builder reduction methods

## 0.6.4

### Patch Changes

- 2cf74c2: Update ts-deepmerge to 8.0.0

## 0.6.3

### Patch Changes

- 1a492a3: Fix prebuilt native binary distribution.

  - Release workflow now looks up the GitHub release by its real changesets tag
    (`@contentauth/c2pa-node@<version>`) instead of `v<version>`, so binary assets
    actually attach to the release. Previously the tag lookup returned `null`, the
    upload silently POSTed to `/releases/null/assets` and 404'd while the job stayed
    green.
  - Resolve the published version from the c2pa-node entry in `publishedPackages`
    rather than index `[0]`, which is unreliable in multi-package changesets runs.
  - Add `--fail` to the release-id and upload curls so a broken upload fails the job
    instead of passing silently.
  - `postinstall` now downloads from the same scoped tag, so the client fetches the
    correct asset URL.

## 0.6.2

### Patch Changes

- a18cf0e: Update C2PA version to 0.90.0.

## 0.6.1

### Patch Changes

- c5dd375: Update for c2pa 0.89.3

## 0.6.0

### Minor Changes

- 40d779d: Release v0.6.0 from c2pa-node's new home in the c2pa-js monorepo.

> **Note:** As of v0.6.0, development has moved to the
> [contentauth/c2pa-js](https://github.com/contentauth/c2pa-js) monorepo
> under `packages/c2pa-node`. History prior to that migration was preserved
> from [contentauth/c2pa-node-v2](https://github.com/contentauth/c2pa-node-v2)
> (now archived).

## 0.5.5

### Patch Changes

- 1bdc7bf: Update trustmark model url
- f40b882: Fix x86 mac release. Allow custom index.node
- 4ed8b65: Add method for adding redactions to builder

## 0.5.4

### Patch Changes

- c5e18ed: Allow partial verify settings

## 0.5.3

### Patch Changes

- c94044e: export Ingredient from c2pa-types

## 0.5.2

### Patch Changes

- ec86837: Update c2pa crate to 0.77.0

## 0.5.1

### Patch Changes

- df6a49c: Add context to additional methods. Update c2pa crate.

## 0.5.0

### Minor Changes

- 70a7ee3: Add settings to Builder and Reader constructors, remove global settings

## 0.4.2

### Patch Changes

- 26f0c35: Fix settings on tasks. Fix Builder toArchive

## 0.4.1

### Patch Changes

- c6defcc: Add addIngredientFromReader method

## 0.4.0

### Minor Changes

- 9e2fb33: Integrate postCawgValidate into Reader.

### Patch Changes

- 8a87c6d: Make asset in Builder.addIngredient optional. Add Builder.addAction

## 0.3.0

### Minor Changes

- 595304e: Implement AsyncRawSigner so that the rust SDK will handle COSE signing if directCoseHandling is true.

### Patch Changes

- 58defa2: Add setIntent
- fcf2f0f: CAWG reader validation improvements

## 0.2.3

### Patch Changes

- 395019e: Convert package to ES Module
- 945ddb0: Add necessary dev dependencies

## 0.2.2

### Patch Changes

- a483012: Fix postinstall

## 0.2.1

### Patch Changes

- 75515d2: Change github workflow
