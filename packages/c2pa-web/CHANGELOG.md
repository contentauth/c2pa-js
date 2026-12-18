# @contentauth/c2pa-web

## 0.17.5

### Patch Changes

- cf5b22c: chore: Bump c2pa-rs version to v0.92.9
- Updated dependencies [cf5b22c]
  - @contentauth/c2pa-wasm@0.15.5

## 0.17.4

### Patch Changes

- d5ec32b: Add `Builder.derive()` to restore an independent builder from a working-store archive while preserving the original context, deferred intent, and export options. Add `Builder.removeAssertions(label)` to remove all exact-label matches without changing other assertions. Derivation preserves referenced thumbnails; unreferenced live resources are not carried over.
- Updated dependencies [d5ec32b]
  - @contentauth/c2pa-wasm@0.15.4

## 0.17.3

### Patch Changes

- 9572a42: chore: Bump c2pa-rs version to v0.92.4
- Updated dependencies [b97a0bc]
- Updated dependencies [9572a42]
  - @contentauth/c2pa-utilities@0.5.3
  - @contentauth/c2pa-wasm@0.15.3

## 0.17.2

### Patch Changes

- cf00327: Transfer unchanged settings into WASM once and reuse owned `WasmContext` handles across Reader and Builder operations in each web worker, avoiding repeated JSON transfer and parsing. Bound the worker cache to 16 settings entries and free handles on eviction without invalidating live Readers, Builders or pending reads. Recover evicted in-flight worker IDs before construction. Preserve direct JSON-based WASM entry points without a global WASM registry.

  Successful trust resolution remains memoized within each Context without automatic expiry. Create a new Context to resolve updated trust resources while existing Readers and Builders retain their original settings.

  Only omit settings JSON after the worker acknowledges successful WASM registration, keeping registration failures retryable without discarding contexts when asset or manifest construction fails.

- Updated dependencies [cf00327]
  - @contentauth/c2pa-wasm@0.15.2

## 0.17.1

### Patch Changes

- 4bae64f: chore: Bump c2pa-rs version to v0.92.0
- Updated dependencies [4bae64f]
- Updated dependencies [214677a]
  - @contentauth/c2pa-wasm@0.15.1
  - @contentauth/c2pa-utilities@0.5.2

## 0.17.0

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
  - @contentauth/c2pa-wasm@0.15.0
  - @contentauth/c2pa-types@0.8.0
  - @contentauth/c2pa-utilities@0.5.1

## 0.16.1

### Patch Changes

- b155ff2: Allow `encodeSignerPayload` to accept wrappers that retain the instance's worker capability but replace or omit its reader and builder factories. Ordinary instances remain compatible, and encoding behavior is unchanged.
- Updated dependencies [e1dd252]
- Updated dependencies [9973341]
  - @contentauth/c2pa-utilities@0.5.0

## 0.16.0

### Minor Changes

- 1406314: Add `encodeSignerPayload` and the `SignerPayloadInput` type to encode a CAWG SignerPayload as canonical CBOR (synchronous in Node, asynchronous via the `C2pa` instance's worker in Web).

### Patch Changes

- Updated dependencies [1406314]
  - @contentauth/c2pa-wasm@0.14.0

## 0.15.6

### Patch Changes

- f6bd783: c2pa-rs version bump to c2pa-rs v0.90.10
- 61f9345: Add SdkConfig, a second Context constructor argument for SDK-side configuration, starting with maxSizeInBytes. Each SDK keeps its existing asset size limit as the default, so behavior is unchanged.
- 6d22046: Add update manifest attribute API, make sure it supports strings too
- Updated dependencies [f6bd783]
- Updated dependencies [61f9345]
- Updated dependencies [6d22046]
  - @contentauth/c2pa-types@0.7.8
  - @contentauth/c2pa-utilities@0.4.0
  - @contentauth/c2pa-wasm@0.13.5

## 0.15.5

### Patch Changes

- f0ceda3: Update to c2pa-rs 0.91.7, including patched native TLS certificate verification and roots for the eMudhra incident. JavaScript HTTPS paths still require a patched Node.js runtime or browser independently of the Rust SDK.
- Updated dependencies [f0ceda3]
  - @contentauth/c2pa-wasm@0.13.4
  - @contentauth/c2pa-types@0.7.7
  - @contentauth/c2pa-utilities@0.3.3

## 0.15.4

### Patch Changes

- 29520c7: Update to c2pa-rs v0.91.3.
- Updated dependencies [29520c7]
  - @contentauth/c2pa-utilities@0.3.2
  - @contentauth/c2pa-types@0.7.6
  - @contentauth/c2pa-wasm@0.13.3

## 0.15.3

### Patch Changes

- e29811b: Add ability to modify assertions
- Updated dependencies [e29811b]
  - @contentauth/c2pa-wasm@0.13.2

## 0.15.2

### Patch Changes

- e454a78: Update to c2pa-rs v0.91.0.
- abe6b75: Support optional (empty) mime types for Readers. Prefer supplying the mime type explicitly whenever it's known — omitting it falls back to slower, less reliable byte-based format detection in the native library.
- f5141d9: Fix typings errors and avoid potential udnerflow
- Updated dependencies [e454a78]
- Updated dependencies [f5141d9]
  - @contentauth/c2pa-utilities@0.3.1
  - @contentauth/c2pa-types@0.7.5
  - @contentauth/c2pa-wasm@0.13.1

## 0.15.1

### Patch Changes

- c0aa55c: Add credential holder for CAWG to c2pa-web.
  Swap c2pa_cbor for ciborium in c2pa-node.
- Updated dependencies [a13fbb0]
- Updated dependencies [c0aa55c]
  - @contentauth/c2pa-wasm@0.13.0

## 0.15.0

### Minor Changes

- 1f04ad3: Use Context as the new way to construct and configure Reader and Builder objects. Deprecate thread-local Settings paths and the old Reader and Builder factory pattern.

### Patch Changes

- 92a1619: Introduce Context class as a wrapper around Settings for configuring Readers and Builders. Add temporary shim in c2pa-web.
- Updated dependencies [92a1619]
- Updated dependencies [1f04ad3]
  - @contentauth/c2pa-utilities@0.3.0
  - @contentauth/c2pa-wasm@0.12.0

## 0.14.6

### Patch Changes

- 5fddbfb: Fix sanitization of manifest store.
- 8d8536f: c2pa-rs version bump to v0.90.22
- Updated dependencies [8d8536f]
  - @contentauth/c2pa-wasm@0.11.6

## 0.14.5

### Patch Changes

- cd843e5: Remove supported format checks from c2pa-web, as this is done by the native library.
- 843c2d0: c2pa-rs version bump to v0.90.20
- Updated dependencies [843c2d0]
  - @contentauth/c2pa-wasm@0.11.5

## 0.14.4

### Patch Changes

- afccc92: Update c2pa-rs from 0.90.15->0.90.16
- Updated dependencies [afccc92]
- Updated dependencies [f9553a7]
  - @contentauth/c2pa-types@0.7.4
  - @contentauth/c2pa-utilities@0.2.2
  - @contentauth/c2pa-wasm@0.11.4

## 0.14.3

### Patch Changes

- 6ed087a: Republish `c2pa-web` again. `0.14.0`–`0.14.2` all published with unresolved `workspace:*` dependencies and unmerged `publishConfig`. The actual root cause: `packages/c2pa-web` had a stray, long-committed `package-lock.json`, which caused confusion in CI when determining whether to use `npm` or `pnpm` to publish. No source changes; this release exists solely to get a correctly published package out now that the stray lockfile is gone.

## 0.14.2

### Patch Changes

- 1b3b9ed: Republish again — `0.14.1` still published with unresolved `workspace:*` dependencies, because the serial-publish patch from #194 was applied to a `@changesets/cli` resolution that the release pipeline never actually invoked (see the patch-targeting fix in this same release). No source changes; this release exists solely to get a correctly published package out now that the patch is wired up correctly.

## 0.14.1

### Patch Changes

- 9c87188: Republish to fix `@contentauth/c2pa-types`, `@contentauth/c2pa-utilities`, and `@contentauth/c2pa-wasm` dependencies, which were published as the literal string `workspace:*` instead of resolved versions. This happened because this package's publish ran concurrently with `c2pa-node`'s in the same release, hitting a race in pnpm's workspace-protocol rewrite during `pnpm publish` (now patched to publish serially). No source changes are included; this release exists solely to get a correctly published package out.
- Updated dependencies [a62320c]
  - @contentauth/c2pa-utilities@0.2.1

## 0.14.0

### Minor Changes

- b3b3196: Introduce new c2pa-utilities package, and update c2pa-web and c2pa-node to use it.
- f2f6ada: Move the Reader asset size check into `c2pa-utilities`, shared by both `c2pa-web` and `c2pa-node`. `c2pa-node`'s Reader now validates asset size before reading, using its own server-appropriate limit.

  `validateAssetSize` treats a `maxSizeInBytes` of `0` as a request to use the new `DEFAULT_MAX_SIZE_IN_BYTES`, and throws a `RangeError` for non-finite or negative size/limit values.

### Patch Changes

- 2de9ba5: c2pa-rs bump
- 4b22953: Remove ts-deepmerge from vite.config.ts's external array so that it gets bundled into c2pa-web.
- facb1f0: Bump c2pa-rs version to 0.90.14
- 1102535: Bump c2pa-rs version to v0.90.10
- 4c8ad00: c2pa-rs version bump to v0.90.12
- b82e854: Bump c2pa-rs to v0.90.15
- 0f42fe8: Consolidate the `SigningAlg` type into `@contentauth/c2pa-utilities` (derived from `@contentauth/c2pa-types`'s schema-generated type). Re-use `ManifestAssertionKind` from `@contentauth/c2pa-types` instead of a duplicate hand-written copy. Fix `c2pa-node`'s `package.json` to list `@contentauth/c2pa-types` as a `dependency` rather than a `devDependency`, matching `c2pa-web`.
- Updated dependencies [2de9ba5]
- Updated dependencies [facb1f0]
- Updated dependencies [f038dc1]
- Updated dependencies [b3b3196]
- Updated dependencies [1102535]
- Updated dependencies [4c8ad00]
- Updated dependencies [b82e854]
- Updated dependencies [f2f6ada]
- Updated dependencies [0f42fe8]
  - @contentauth/c2pa-wasm@0.11.3
  - @contentauth/c2pa-utilities@0.2.0

## 0.13.4

### Patch Changes

- bd63c58: Add updateActions builder methods
- Updated dependencies [bd63c58]
  - @contentauth/c2pa-wasm@0.11.2

## 0.13.3

### Patch Changes

- dc1f034: Bump c2pa-rs version to v0.90.5

## 0.13.2

### Patch Changes

- b558be8: feat: incorporate c2pa builder filter_actions_and_ingredients
- a5a904b: Update c2pa to 0.90.4
- Updated dependencies [b558be8]
- Updated dependencies [a5a904b]
  - @contentauth/c2pa-wasm@0.11.1
  - @contentauth/c2pa-types@0.7.3

## 0.13.1

### Patch Changes

- Updated dependencies [684942a]
  - @contentauth/c2pa-wasm@0.11.0

## 0.13.0

### Minor Changes

- fc4f6e3: Include new experimental builder reduction methods

### Patch Changes

- Updated dependencies [fc4f6e3]
  - @contentauth/c2pa-wasm@0.10.0

## 0.12.4

### Patch Changes

- 2cf74c2: Update ts-deepmerge to 8.0.0
- 51f67eb: Add retry with exponential backoff for fetching trust resources.

## 0.12.3

### Patch Changes

- a18cf0e: Update C2PA version to 0.90.0.
- Updated dependencies [a18cf0e]
  - @contentauth/c2pa-types@0.7.2
  - @contentauth/c2pa-wasm@0.9.2

## 0.12.2

### Patch Changes

- c5dd375: Update for c2pa 0.89.3
- Updated dependencies [c5dd375]
- Updated dependencies [2214c82]
  - @contentauth/c2pa-wasm@0.9.1
  - @contentauth/c2pa-types@0.7.1

## 0.12.1

### Patch Changes

- cb697aa: Sanitize manifest labels.

## 0.12.0

### Minor Changes

- 2847a0c: Add JXL to list of supported formats for read
- ec2af45: Bump c2pa-rs version to v0.88.0

### Patch Changes

- Updated dependencies [ec2af45]
  - @contentauth/c2pa-types@0.7.0
  - @contentauth/c2pa-wasm@0.9.0

## 0.11.0

### Minor Changes

- 50f977b: Bundle c2pa_worker.js as self-contained ESM so consumers can use workerSrc without a bundler

  **Breaking change for `@contentauth/c2pa-web` 0.10.0**: the package export subpath has been renamed from `./worker` to `./c2pa_worker`. Update any import or workerSrc path accordingly.

### Patch Changes

- Updated dependencies [50f977b]
  - @contentauth/c2pa-types@0.6.0
  - @contentauth/c2pa-wasm@0.8.0

## 0.10.0

### Minor Changes

- 2195d86: add workerSrc config option for CSP-restricted environments

### Patch Changes

- Updated dependencies [2195d86]
  - @contentauth/c2pa-types@0.5.0
  - @contentauth/c2pa-wasm@0.7.0

## 0.9.0

### Minor Changes

- 39ea594: Update settings resolution logic and functions to properly merge with base settings.

## 0.8.4

### Patch Changes

- fd4351f: Bump to latest c2pa-rs version
- Updated dependencies [fd4351f]
  - @contentauth/c2pa-types@0.4.6
  - @contentauth/c2pa-wasm@0.6.3

## 0.8.3

### Patch Changes

- 657c09a: Improve error handling when resolving trust anchors.

## 0.8.2

### Patch Changes

- d4ee9cd: Add checks for valid trust keys, response size, and URL fetch limits
- c3421cb: Add null check to avoid potential crashes.
- dedccb0: Bump c2pa-rs version to v0.85.0.
- Updated dependencies [dedccb0]
  - @contentauth/c2pa-wasm@0.6.2
  - @contentauth/c2pa-types@0.4.5

## 0.8.1

### Patch Changes

- 9e03683: Add redaction logic
- Updated dependencies [9e03683]
  - @contentauth/c2pa-types@0.4.4
  - @contentauth/c2pa-wasm@0.6.1

## 0.8.0

### Minor Changes

- df2b773: Add `crJson()` to `Reader`, exposing the asset's manifest store as crJSON (backed by `c2pa-rs`'s `Reader::crjson`). Bumps the `c2pa` workspace dependency to `=0.78.6` to pick up the new method; this also updates the default `Builder` actions assertion label from `c2pa.actions` to `c2pa.actions.v2`, and the corresponding test has been updated.

### Patch Changes

- 96fbe5e: Narrowed resourceToBytes type to Uint8Array<ArrayBuffer>
- Updated dependencies [df2b773]
  - @contentauth/c2pa-wasm@0.6.0

## 0.7.1

### Patch Changes

- 43febbe: fix possible BlobStream offset overflow
- Updated dependencies [43febbe]
  - @contentauth/c2pa-wasm@0.5.1

## 0.7.0

### Minor Changes

- 7f8a898: addIngredientFromBlob needs to be async in order to fetch remote manifests

### Patch Changes

- Updated dependencies [7f8a898]
  - @contentauth/c2pa-wasm@0.5.0

## 0.6.1

### Patch Changes

- 62ba0d7: Fix broken error handling in Firefox that could cause indefinite hangs
- a8827b9: Removed an export of a non-existent type.
- 8b7f597: Update dependency on c2pa to v0.76.1 and wasm-bindgen to v0.2.114.
- Updated dependencies [62ba0d7]
- Updated dependencies [8b7f597]
  - @contentauth/c2pa-wasm@0.4.6
  - @contentauth/c2pa-types@0.4.3

## 0.6.0

### Minor Changes

- 08994f8: Unify Settings and SettingsContext interfaces (they were identical duplicates)

### Patch Changes

- 7faebe7: Add support for arbitrary key/value pairs in assertion metadata. Update c2pa crate version to 0.75.19.
- Updated dependencies [7faebe7]
  - @contentauth/c2pa-types@0.4.2
  - @contentauth/c2pa-wasm@0.4.5

## 0.5.7

### Patch Changes

- 8024c5f: Add context to additional methods. Update c2pa crate.
- Updated dependencies [8024c5f]
  - @contentauth/c2pa-wasm@0.4.4

## 0.5.6

### Patch Changes

- b7312c3: Allow settings to be passed to Reader and Builder constructors
- Updated dependencies [b7312c3]
  - @contentauth/c2pa-wasm@0.4.3

## 0.5.5

### Patch Changes

- 827bd7e: add settings required for compliance signing

## 0.5.4

### Patch Changes

- 4f76072: Add Builder method to add ingredient json only
- Updated dependencies [4f76072]
  - @contentauth/c2pa-wasm@0.4.2

## 0.5.3

### Patch Changes

- Updated dependencies [c7ec557]
- Updated dependencies [c7ec557]
  - @contentauth/c2pa-wasm@0.4.1
  - @contentauth/c2pa-types@0.4.1

## 0.5.2

### Patch Changes

- Updated dependencies [3fac969]
  - @contentauth/c2pa-types@0.4.1

## 0.5.1

### Patch Changes

- cc6049c: Allow trust resources to be specified as a URL in settings, to be fetched on SDK initialization.

## 0.5.0

### Minor Changes

- 88b9dfd: Update c2pa-rs to 0.71
  Trust verification now on by default (can be disabled via settings)
  CAWG validation now occurs for all Reader methods
  CAWG validation now includes a network call to verify DID credential state
  Added builder.new()
  Added builder.toArchve() & builder.fromArchive()
  Added builder.setIntent()
  Added builder.addAction()
  Made binary data return types consistent: Uint8Array<ArrayBuffer>
  Renamed reader.resourceToBuffer() to reader.resourceToBytes()
  Fixed bug where reader.fromBlobFragment would throw an error when reading an initial fragment without c2pa data

### Patch Changes

- Updated dependencies [88b9dfd]
- Updated dependencies [88b9dfd]
  - @contentauth/c2pa-wasm@0.4.0
  - @contentauth/c2pa-types@0.4.0

## 0.4.1

### Patch Changes

- Updated dependencies [4d16288]
  - @contentauth/c2pa-types@0.3.1

## 0.4.0

### Minor Changes

- e0e9b89: Reader now returns null (instead of throwing an error) when no content credentials are found

## 0.3.2

### Patch Changes

- 4b08cdc: Add signAndGetManifestBytes() method
- Updated dependencies [4b08cdc]
  - @contentauth/c2pa-wasm@0.3.2

## 0.3.1

### Patch Changes

- 6f34d30: Add builder methods: setRemoteUrl, setNoEmbed, and setThumbnailFromBlob
- Updated dependencies [6f34d30]
  - @contentauth/c2pa-wasm@0.3.1

## 0.3.0

### Minor Changes

- 4c3ccd5: Expose basic building & signing API

### Patch Changes

- Updated dependencies [4c3ccd5]
- Updated dependencies [4c3ccd5]
  - @contentauth/c2pa-types@0.3.0
  - @contentauth/c2pa-wasm@0.3.0

## 0.2.3

### Patch Changes

- 2c499ef: Fix issue which crashes reader.fromBlob() and reader.fromBlobFragment() in Firefox.

## 0.2.2

### Patch Changes

- dda5680: Added @contentauth/c2pa-wasm/inline entrypoint with inlined WASM binary

## 0.2.1

### Patch Changes

- 866ef6c: Add additional type exports
- Updated dependencies [866ef6c]
- Updated dependencies [866ef6c]
  - @contentauth/c2pa-types@0.2.1
  - @contentauth/c2pa-wasm@0.2.1

## 0.2.0

### Minor Changes

- f21c81d: Added reader.manifestStore() and reader.activeManifest() APIs

### Patch Changes

- cd68747: Remove incorrect "development" field from package.json exports in published builds
- cd68747: Update to c2pa-rs 0.62.0 and enable remote manifest fetching
- 1c41d72: Fixed broken package.json exports field
- Updated dependencies [f21c81d]
- Updated dependencies [cd68747]
- Updated dependencies [1c41d72]
  - @contentauth/c2pa-types@0.2.0
  - @contentauth/c2pa-wasm@0.2.0

## 0.1.2

### Patch Changes

- eda667c: Added WASM binary to package.json exports

## 0.1.1

### Patch Changes

- 3868d81: Fix broken dependencies
- Updated dependencies [3868d81]
  - @contentauth/c2pa-wasm@0.1.1

## 0.1.0

### Minor Changes

- e9a7614: Add minimal reader API

### Patch Changes

- Updated dependencies [e9a7614]
  - @contentauth/c2pa-wasm@0.1.0
