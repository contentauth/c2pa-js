# @contentauth/c2pa-utilities

## 0.5.3

### Patch Changes

- b97a0bc: Export `fetchTrustResource` to download raw trust-resource text using Context's existing deadline, retry, size-limit, cancellation, and in-flight deduplication policies. Empty content is preserved; certificate validation and fallback decisions remain with callers.

## 0.5.2

### Patch Changes

- 214677a: fix: Update trust handling

## 0.5.1

### Patch Changes

- Updated dependencies [ca4bf52]
  - @contentauth/c2pa-types@0.8.0

## 0.5.0

### Minor Changes

- e1dd252: Add Context options to configure trust-resource retries, HTTPS enforcement, and in-flight deduplication.

  HTTPS enforcement rejects all redirects before contacting their targets and isolates strict requests from permissive in-flight requests. Document equivalent-policy request sharing and explicit undefined overrides of Context options. Completed responses are not cached; successful settings remain memoized only within each Context.

### Patch Changes

- 9973341: Reuse in-flight trust-resource fetches across concurrent settings resolutions using the global fetch and the same URL and effective fetch policy, without caching completed responses. Keep custom fetch implementations isolated to avoid sharing requests across mutable wrapper contexts.

  Apply a 30-second trust-resource deadline covering retries and response-body consumption. Timeouts reject waiting resolutions and allow subsequent fetch attempts without silently substituting trust data.

  Validate numeric fetch options before fetching: reject non-finite and negative values, require a safe-integer retry count, and document option-specific zero behavior.

## 0.4.0

### Minor Changes

- 61f9345: Add SdkConfig, a second Context constructor argument for SDK-side configuration, starting with maxSizeInBytes. Each SDK keeps its existing asset size limit as the default, so behavior is unchanged.

### Patch Changes

- f6bd783: c2pa-rs version bump to c2pa-rs v0.90.10
- Updated dependencies [f6bd783]
  - @contentauth/c2pa-types@0.7.8

## 0.3.3

### Patch Changes

- Updated dependencies [f0ceda3]
  - @contentauth/c2pa-types@0.7.7

## 0.3.2

### Patch Changes

- 29520c7: Update to c2pa-rs v0.91.3.
- Updated dependencies [29520c7]
  - @contentauth/c2pa-types@0.7.6

## 0.3.1

### Patch Changes

- e454a78: Update to c2pa-rs v0.91.0.
- Updated dependencies [e454a78]
  - @contentauth/c2pa-types@0.7.5

## 0.3.0

### Minor Changes

- 92a1619: Introduce Context class as a wrapper around Settings for configuring Readers and Builders. Add temporary shim in c2pa-web.

## 0.2.2

### Patch Changes

- afccc92: Update c2pa-rs from 0.90.15->0.90.16
- Updated dependencies [afccc92]
  - @contentauth/c2pa-types@0.7.4

## 0.2.1

### Patch Changes

- a62320c: Republish to fix `@contentauth/c2pa-types` dependency, which was published as the literal string `workspace:*` instead of a resolved version. This happened because 0.2.0 was published manually with `npm publish` as a one-off fix for a CI/OIDC issue, bypassing pnpm's workspace-protocol rewrite that the normal release pipeline relies on. No source changes are included; this release exists solely to get a correctly published package out through `pnpm publish`.

## 0.2.0

### Minor Changes

- b3b3196: Introduce new c2pa-utilities package, and update c2pa-web and c2pa-node to use it.
- f2f6ada: Move the Reader asset size check into `c2pa-utilities`, shared by both `c2pa-web` and `c2pa-node`. `c2pa-node`'s Reader now validates asset size before reading, using its own server-appropriate limit.

  `validateAssetSize` treats a `maxSizeInBytes` of `0` as a request to use the new `DEFAULT_MAX_SIZE_IN_BYTES`, and throws a `RangeError` for non-finite or negative size/limit values.

- 0f42fe8: Consolidate the `SigningAlg` type into `@contentauth/c2pa-utilities` (derived from `@contentauth/c2pa-types`'s schema-generated type). Re-use `ManifestAssertionKind` from `@contentauth/c2pa-types` instead of a duplicate hand-written copy. Fix `c2pa-node`'s `package.json` to list `@contentauth/c2pa-types` as a `dependency` rather than a `devDependency`, matching `c2pa-web`.

### Patch Changes

- f038dc1: Add isRetryableError and fetch as options on FetchWithRetryOptions.
