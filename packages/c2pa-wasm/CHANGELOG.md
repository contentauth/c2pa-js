# @contentauth/c2pa-wasm

## 0.15.5

### Patch Changes

- cf5b22c: chore: Bump c2pa-rs version to v0.92.9

## 0.15.4

### Patch Changes

- d5ec32b: Add `Builder.derive()` to restore an independent builder from a working-store archive while preserving the original context, deferred intent, and export options. Add `Builder.removeAssertions(label)` to remove all exact-label matches without changing other assertions. Derivation preserves referenced thumbnails; unreferenced live resources are not carried over.

## 0.15.3

### Patch Changes

- 9572a42: chore: Bump c2pa-rs version to v0.92.4

## 0.15.2

### Patch Changes

- cf00327: Transfer unchanged settings into WASM once and reuse owned `WasmContext` handles across Reader and Builder operations in each web worker, avoiding repeated JSON transfer and parsing. Bound the worker cache to 16 settings entries and free handles on eviction without invalidating live Readers, Builders or pending reads. Recover evicted in-flight worker IDs before construction. Preserve direct JSON-based WASM entry points without a global WASM registry.

  Successful trust resolution remains memoized within each Context without automatic expiry. Create a new Context to resolve updated trust resources while existing Readers and Builders retain their original settings.

  Only omit settings JSON after the worker acknowledges successful WASM registration, keeping registration failures retryable without discarding contexts when asset or manifest construction fails.

## 0.15.1

### Patch Changes

- 4bae64f: chore: Bump c2pa-rs version to v0.92.0

## 0.15.0

### Minor Changes

- ca4bf52: Update the JavaScript bindings and generated types to the published c2pa-rs 0.92.0 crate.

  Forward the signing Context through identity-signer timestamp requests, remove the unsupported Role export, and update validation and byte-string expectations for the upstream release.

## 0.14.0

### Minor Changes

- 1406314: Add `encodeSignerPayload` and the `SignerPayloadInput` type to encode a CAWG SignerPayload as canonical CBOR (synchronous in Node, asynchronous via the `C2pa` instance's worker in Web).

## 0.13.5

### Patch Changes

- f6bd783: c2pa-rs version bump to c2pa-rs v0.90.10
- 6d22046: Add update manifest attribute API, make sure it supports strings too

## 0.13.4

### Patch Changes

- f0ceda3: Update to c2pa-rs 0.91.7, including patched native TLS certificate verification and roots for the eMudhra incident. JavaScript HTTPS paths still require a patched Node.js runtime or browser independently of the Rust SDK.

## 0.13.3

### Patch Changes

- 29520c7: Update to c2pa-rs v0.91.3.

## 0.13.2

### Patch Changes

- e29811b: Add ability to modify assertions

## 0.13.1

### Patch Changes

- e454a78: Update to c2pa-rs v0.91.0.
- f5141d9: Fix typings errors and avoid potential udnerflow

## 0.13.0

### Minor Changes

- c0aa55c: Add credential holder for CAWG to c2pa-web.
  Swap c2pa_cbor for ciborium in c2pa-node.

### Patch Changes

- a13fbb0: Add `WasmReader.fromBytes(format, bytes, settings?)`. Unlike `fromBlob`, this entry point reads the asset from an in-memory buffer and does not use any browser-only Web APIs (`Blob`, `FileReaderSync`), so C2PA verification can run in non-browser JavaScript runtimes such as Node.js, Deno, Bun, and Cloudflare Workers (workerd).

## 0.12.0

### Minor Changes

- 1f04ad3: Use Context as the new way to construct and configure Reader and Builder objects. Deprecate thread-local Settings paths and the old Reader and Builder factory pattern.

## 0.11.6

### Patch Changes

- 8d8536f: c2pa-rs version bump to v0.90.22

## 0.11.5

### Patch Changes

- 843c2d0: c2pa-rs version bump to v0.90.20

## 0.11.4

### Patch Changes

- afccc92: Update c2pa-rs from 0.90.15->0.90.16
- f9553a7: Remove redundant archive-metadata assertion filtering

## 0.11.3

### Patch Changes

- 2de9ba5: c2pa-rs bump
- facb1f0: Bump c2pa-rs version to 0.90.14
- 1102535: Bump c2pa-rs version to v0.90.10
- 4c8ad00: c2pa-rs version bump to v0.90.12
- b82e854: Bump c2pa-rs to v0.90.15

## 0.11.2

### Patch Changes

- bd63c58: Add updateActions builder methods

## 0.11.1

### Patch Changes

- b558be8: feat: incorporate c2pa builder filter_actions_and_ingredients
- a5a904b: Update c2pa to 0.90.4

## 0.11.0

### Minor Changes

- 684942a: Strip archive metadata assertion when constructing builder from archive

## 0.10.0

### Minor Changes

- fc4f6e3: Include new experimental builder reduction methods

## 0.9.2

### Patch Changes

- a18cf0e: Update C2PA version to 0.90.0.

## 0.9.1

### Patch Changes

- c5dd375: Update for c2pa 0.89.3
- 2214c82: Eliminate repeated JS/WASM boundary crossings in BlobStream

## 0.9.0

### Minor Changes

- ec2af45: Bump c2pa-rs version to v0.88.0

## 0.8.0

### Minor Changes

- 50f977b: Bundle c2pa_worker.js as self-contained ESM so consumers can use workerSrc without a bundler

  **Breaking change for `@contentauth/c2pa-web` 0.10.0**: the package export subpath has been renamed from `./worker` to `./c2pa_worker`. Update any import or workerSrc path accordingly.

## 0.7.0

### Minor Changes

- 2195d86: add workerSrc config option for CSP-restricted environments

## 0.6.3

### Patch Changes

- fd4351f: Bump to latest c2pa-rs version

## 0.6.2

### Patch Changes

- dedccb0: Bump c2pa-rs version to v0.85.0.

## 0.6.1

### Patch Changes

- 9e03683: Add redaction logic

## 0.6.0

### Minor Changes

- df2b773: Add `crJson()` to `Reader`, exposing the asset's manifest store as crJSON (backed by `c2pa-rs`'s `Reader::crjson`). Bumps the `c2pa` workspace dependency to `=0.78.6` to pick up the new method; this also updates the default `Builder` actions assertion label from `c2pa.actions` to `c2pa.actions.v2`, and the corresponding test has been updated.

## 0.5.1

### Patch Changes

- 43febbe: fix possible BlobStream offset overflow

## 0.5.0

### Minor Changes

- 7f8a898: addIngredientFromBlob needs to be async in order to fetch remote manifests

## 0.4.6

### Patch Changes

- 62ba0d7: Fix broken error handling in Firefox that could cause indefinite hangs
- 8b7f597: Update dependency on c2pa to v0.76.1 and wasm-bindgen to v0.2.114.

## 0.4.5

### Patch Changes

- 7faebe7: Add support for arbitrary key/value pairs in assertion metadata. Update c2pa crate version to 0.75.19.

## 0.4.4

### Patch Changes

- 8024c5f: Add context to additional methods. Update c2pa crate.

## 0.4.3

### Patch Changes

- b7312c3: Allow settings to be passed to Reader and Builder constructors

## 0.4.2

### Patch Changes

- 4f76072: Add Builder method to add ingredient json only

## 0.4.1

### Patch Changes

- c7ec557: Fix broken type

## 0.4.0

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

## 0.3.2

### Patch Changes

- 4b08cdc: Add signAndGetManifestBytes() method

## 0.3.1

### Patch Changes

- 6f34d30: Add builder methods: setRemoteUrl, setNoEmbed, and setThumbnailFromBlob

## 0.3.0

### Minor Changes

- 4c3ccd5: Expose basic building & signing API

## 0.2.1

### Patch Changes

- 866ef6c: Update wasm-bindgen to 0.2.101

## 0.2.0

### Minor Changes

- f21c81d: Added reader.manifestStore() and reader.activeManifest() APIs

### Patch Changes

- cd68747: Update to c2pa-rs 0.62.0 and enable remote manifest fetching
- 1c41d72: Fixed broken package.json exports field

## 0.1.1

### Patch Changes

- 3868d81: Fix broken dependencies

## 0.1.0

### Minor Changes

- e9a7614: Add minimal reader API
