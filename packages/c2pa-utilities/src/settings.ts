/**
 * Copyright 2026 Adobe
 * All Rights Reserved.
 *
 * NOTICE: Adobe permits you to use, modify, and distribute this file in
 * accordance with the terms of the Adobe license agreement accompanying
 * it.
 */

import { merge } from 'ts-deepmerge';
import {
  DEFAULT_INITIAL_RETRY_DELAY_MS,
  DEFAULT_MAX_RETRIES,
  DEFAULT_MAX_RETRY_AFTER_MS,
  DEFAULT_MAX_RETRY_DELAY_MS,
  DEFAULT_MAX_RESPONSE_BYTES,
  fetchWithRetry,
  fetchWithRetryRaw,
  validateFetchWithRetryOptions,
  type FetchWithRetryOptions,
  type TrustFetchOptions
} from './fetchWithRetry.js';
import { snakeCaseify, type SettingsObjectType } from './caseConversion.js';

// =================================
// Types
// =================================

/**
 * Settings configuration for C2PA Reader and Builder operations.
 *
 * @example
 * ```typescript
 * const settings: Settings = {
 *   verify: {
 *     verifyTrust: true,
 *     verifyAfterReading: true
 *   },
 *   trust: {
 *     trustAnchors: 'https://example.com/anchors.pem'
 *   }
 * };
 *
 * const settingsJson = await resolveSettings(settings);
 * ```
 */
export interface Settings {
  /**
   * Trust configuration for C2PA claim validation.
   */
  trust?: TrustSettings;
  /**
   * Trust configuration for timestamp validation.
   */
  tsaTrust?: TsaTrustSettings;
  /**
   * Trust configuration for CAWG identity validation.
   */
  cawgTrust?: CawgTrustSettings;
  /**
   * Verification settings.
   */
  verify?: VerifySettings;
  /**
   * Builder settings.
   */
  builder?: BuilderSettings;
}

export interface TrustSettings {
  /**
   * "User" trust anchors. Any asset validated off of this trust list will have a
   * "signingCredential.trusted" result with an explanation noting the trust source is a "User" anchor.
   *
   * Possible values are: the text content of a .pem file, a URL to fetch a .pem file from, or an array of URLs that will be fetched and concatenated.
   */
  userAnchors?: string | string[];
  /**
   * "System" trust anchors. Any asset validated off of this trust list will have a
   * "signingCredential.trusted" result with an explanation noting the trust source is a "System" anchor.
   *
   * Possible values are: the text content of a .pem file, a URL to fetch a .pem file from, or an array of URLs that will be fetched and concatenated.
   */
  trustAnchors?: string | string[];
  /**
   * Trust store
   *
   * Possible values are: the text content of a .cfg file, a URL to fetch a .cfg file from, or an array of URLs that will be fetched and concatenated.
   */
  trustConfig?: string | string[];
  /**
   * End-entity certificates.
   *
   * Possible values are: the text content of a end-entity cert file, a URL to fetch a end-entity cert file from, or an array of URLs that will be fetched and concatenated.
   *
   * An allowed list can take effect without any anchors, to trust only those certificates (no
   * other trust).
   */
  allowedList?: string | string[];
  /**
   * Enable trust-list validation for this section (`trust`, `tsaTrust` or `cawgTrust`). The
   * default value is "true."
   *
   * `c2pa-rs` 0.91 removed the separate `cawg_trust` settings section and the underlying
   * "check trust but don't report anything" toggle it backed. Setting this to `false` is
   * approximated by omitting this section's anchors entirely from the resolved settings, which
   * prevents the corresponding certificate chain from being trusted — but unlike before, the
   * SDK's own validation still runs and now reports an explicit "untrusted" status rather than
   * staying silent.
   */
  verifyTrustList?: boolean;
}

/**
 * Trust configuration for timestamp validation.
 */
export type TsaTrustSettings = Omit<
  TrustSettings,
  'allowedList' | 'trustConfig'
>;

export interface CawgTrustSettings extends TrustSettings {
  /**
   * DIDs of identity claims aggregation (ICA) issuers to trust, without a DID fragment. A
   * credential matches an entry when its issuer, with any DID fragment removed, equals the
   * entry. Empty or missing trusts no ICA issuer.
   *
   * {@link mergeSettings} concatenates arrays, so merging two settings objects adds issuers
   * and never removes any.
   */
  trustedIcaIssuers?: string[];
}

export interface VerifySettings {
  /**
   * Enable trust validation. The default value is "true."
   */
  verifyTrust?: boolean;
  /**
   * Whether to verify the manifest after reading in the Reader. The default value is "true."
   */
  verifyAfterReading?: boolean;
  /**
   * Whether to verify the manifest after signing in the Builder.
   *
   * `c2pa-rs` 0.91 flipped its own default to `true` (previously `false`). We don't override
   * that default here, so callers using a signer that can't be locally re-verified (e.g. a
   * signer that returns placeholder/remote-only bytes) must now explicitly set this to `false`.
   */
  verifyAfterSign?: boolean;
  /**
   * Whether to verify the timestamp certificates against the configured trust lists. The default value is "true."
   */
  verifyTimestampTrust?: boolean;
  /**
   * Whether to fetch the certificate's OCSP status during validation. The default value is "false."
   */
  ocspFetch?: boolean;
  /**
   * Whether to fetch remote manifests when constructing a Reader or adding an Ingredient. The default value is "true."
   */
  remoteManifestFetch?: boolean;
  /**
   * Whether to skip ingredient conflict resolution when multiple ingredients share a manifest identifier. Only applicable to C2PA v2 validation. The default value is "false."
   */
  skipIngredientConflictResolution?: boolean;
  /**
   * Whether to perform strict C2PA v1 validation instead of the latest validation. The default value is "false."
   */
  strictV1Validation?: boolean;
}

export interface BuilderSettings {
  /**
   * Whether to generate a C2PA archive (instead of zip) when writing the manifest builder.
   *
   * Note: `c2pa-rs` is deprecating the zip archive path — this setting is expected to be
   * removed in a future release and should always be left `true`.
   */
  generateC2paArchive: true;
  /**
   * Settings for automatic thumbnail generation.
   */
  thumbnail?: {
    /**
     * Whether to automatically generate a thumbnail for the asset being built, if possible.
     */
    enabled?: boolean;
  };
}

// =================================
// Defaults
// =================================

/**
 * This package's default settings, applied by {@link withDefaultSettings} and
 * {@link resolveSettings} so a `Reader`/`Builder` gets sane behavior even with no settings
 * provided at all.
 */
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  builder: Object.freeze({
    generateC2paArchive: true
  })
});

/**
 * Merges `settings` on top of this package's default settings.
 * Useful for bindings that need this package's defaults applied without going through
 * {@link resolveSettings}'s async trust-anchor URL resolution.
 *
 * @param settings Settings to apply the defaults to.
 * @returns `settings` merged on top of this package's defaults.
 */
export function withDefaultSettings(settings: Settings | undefined): Settings {
  return merge(DEFAULT_SETTINGS, settings ?? {});
}

// =================================
// Top-level pipeline
// =================================

/**
 * Resolves settings by resolving any embedded trust-anchor URLs, then serializing the result for
 * consumption by the core native SDK. `settings` is merged on top of this package's default
 * settings (see {@link withDefaultSettings}). To combine more than one `Settings` source, merge them with
 * {@link mergeSettings} first and pass the single result in here.
 *
 * Concurrent trust-resource requests using the global fetch and the same policy are shared.
 * Custom fetch implementations are isolated because their request context may be mutable.
 * Each trust-resource fetch has a 30-second deadline covering retries and body consumption;
 * a timeout aborts the request, rejects all waiting resolutions, and permits a later retry.
 * Completed responses are not cached.
 *
 * @param settings Settings to resolve.
 * @param options Optional configurations for fetch-with-retry.
 * @returns A JSON-serialized string containing all resolved settings values, ready to be consumed
 * by the core native SDK.
 */
export async function resolveSettings(
  settings: Settings | undefined,
  options?: TrustFetchOptions
): Promise<string> {
  const finalSettings: Settings = withDefaultSettings(settings);

  const resolvePromises: Promise<void>[] = [];

  if (finalSettings.trust) {
    resolvePromises.push(
      resolveTrustSettings(finalSettings.trust, options)
    );
  }

  if (finalSettings.tsaTrust) {
    Object.assign(
      finalSettings,
      createTsaTrustSettings(finalSettings.tsaTrust)
    );
    resolvePromises.push(resolveTrustSettings(finalSettings.tsaTrust, options));
  }

  if (finalSettings.cawgTrust) {
    resolvePromises.push(
      resolveTrustSettings(finalSettings.cawgTrust, options)
    );
  }

  // Wait for all trust list resolutions to complete.
  await Promise.all(resolvePromises);

  return JSON.stringify(snakeCaseify(toWireSettings(finalSettings)));
}

/**
 * `c2pa-rs` 0.91 replaced the separate top-level `cawg_trust` settings section (and the flat,
 * now-deprecated `trust_anchors`/`user_anchors` string fields) with a single `trust.anchors[]`
 * list, where each entry is tagged with a `trustKind` identifying which certificate chain it
 * applies to. This builds that shape directly from our own `trust`/`tsaTrust`/`cawgTrust`
 * sections rather than relying on the deprecated fields, which are slated for removal in 0.92.
 *
 * Must run after {@link resolveTrustSettings} has resolved `settings`' anchor fields to plain
 * strings.
 */
function toWireSettings(settings: Settings): SettingsObjectType {
  const { trust, tsaTrust, cawgTrust, ...rest } = {
    ...settings,
    ...(settings.tsaTrust && createTsaTrustSettings(settings.tsaTrust))
  };
  const anchors = [
    ...buildTrustAnchorEntries(trust, 'manifest'),
    ...buildTrustAnchorEntries(tsaTrust, 'tsa'),
    // Trusted ICA issuers are read from cawg entries only.
    ...buildTrustAnchorEntries(cawgTrust, 'cawg', cawgTrust?.trustedIcaIssuers)
  ];

  const wireSettings = rest as SettingsObjectType;
  if (anchors.length > 0 || trust?.trustConfig) {
    wireSettings.trust = {
      ...(anchors.length > 0 ? { anchors } : {}),
      ...(trust?.trustConfig
        ? { trustConfig: trust.trustConfig as string }
        : {})
    };
  }

  return wireSettings;
}

type TrustAnchorKind = 'manifest' | 'tsa' | 'cawg';

function buildTrustAnchorEntries(
  settings: TrustSettings | undefined,
  kind: TrustAnchorKind,
  trustedIcaIssuers?: string[]
): SettingsObjectType[] {
  // There's no upstream equivalent left for "run this trust kind's checks but report nothing" -
  // omitting its anchors is the closest approximation. Unlike before, validation still runs and
  // now reports an explicit "untrusted" status instead of staying silent.
  if (!settings || settings.verifyTrustList === false) {
    return [];
  }

  const trustConfig = settings.trustConfig as string | undefined;
  const allowedList = settings.allowedList as string | undefined;
  const issuers = trustedIcaIssuers?.length ? trustedIcaIssuers : undefined;
  const entryFields: SettingsObjectType = {
    trustKind: kind,
    ...(trustConfig ? { trustConfig } : {}),
    ...(allowedList ? { allowedList } : {}),
    ...(issuers ? { trustedIcaIssuers: issuers } : {})
  };
  const entries: SettingsObjectType[] = [];

  if (settings.userAnchors) {
    entries.push({
      trustAnchors: settings.userAnchors as string,
      trustUri: `${kind}_user_anchors`,
      ...entryFields
    });
  }

  if (settings.trustAnchors) {
    entries.push({
      trustAnchors: settings.trustAnchors as string,
      trustUri: `${kind}_system_anchors`,
      ...entryFields
    });
  }

  const hasAnchors = Boolean(settings.userAnchors || settings.trustAnchors);
  if (!hasAnchors && (allowedList || issuers)) {
    // The native base library reads allowed_list and trusted_ica_issuers only from a trust.anchors[] entry,
    // and every entry needs trust_anchors. An empty string adds no certificates.
    // trust_config is left out: it applies only to chains trusted through this entry's anchors.
    entries.push({
      trustAnchors: '',
      trustUri: `${kind}_ica_issuers`,
      trustKind: kind,
      ...(allowedList ? { allowedList } : {}),
      ...(issuers ? { trustedIcaIssuers: issuers } : {})
    });
  }

  return entries;
}

// =================================
// Settings construction
// =================================

/**
 * Create a Settings object with trust configuration.
 * @param trustConfig The trust configuration.
 * @returns Settings object that can be passed to Reader/Builder.
 */
export function createTrustSettings(trustConfig: TrustSettings): Settings {
  return { trust: { ...trustConfig } };
}

/**
 * Create a Settings object with timestamp trust configuration.
 * Only the fields of {@link TsaTrustSettings} are kept.
 * @param trustConfig The timestamp trust configuration.
 * @returns Settings object that can be passed to Reader/Builder.
 */
export function createTsaTrustSettings(
  trustConfig: TsaTrustSettings
): Settings {
  const { userAnchors, trustAnchors, verifyTrustList } = trustConfig;
  return {
    tsaTrust: {
      ...(userAnchors !== undefined ? { userAnchors } : {}),
      ...(trustAnchors !== undefined ? { trustAnchors } : {}),
      ...(verifyTrustList !== undefined ? { verifyTrustList } : {})
    }
  };
}

/**
 * Create a Settings object with CAWG trust configuration.
 * @param trustConfig The CAWG trust configuration.
 * @returns Settings object that can be passed to Reader/Builder.
 */
export function createCawgTrustSettings(
  trustConfig: CawgTrustSettings
): Settings {
  return { cawgTrust: { ...trustConfig } };
}

/**
 * Create a Settings object with verify configuration.
 * @param verifyConfig The verify configuration.
 * @returns Settings object that can be passed to Reader/Builder.
 */
export function createVerifySettings(verifyConfig: VerifySettings): Settings {
  return { verify: { ...verifyConfig } };
}

/**
 * Merge multiple Settings objects into one, deep-merging nested fields (e.g.
 * `builder.thumbnail`) rather than overwriting whole sections. Later settings override
 * earlier ones.
 *
 * @param settings Settings objects to merge.
 * @returns Merged settings object.
 */
export function mergeSettings(...settings: Settings[]): Settings {
  return merge(...settings);
}

// =================================
// Serialization
// =================================

/**
 * Convert a settings object to a JSON string.
 * Converts camelCase keys to snake_case to match the c2pa-rs settings format.
 * @param settings The settings object
 * @returns JSON string representation with snake_case keys
 */
export function settingsToJson(settings: Settings): string {
  return JSON.stringify(snakeCaseify(toWireSettings(settings)));
}

// =================================
// Loading
// =================================

/**
 * Load settings from a URL, retrying on network errors and retryable HTTP responses (see
 * {@link fetchWithRetryRaw}). Unlike {@link resolveTrustSettings}'s trust-anchor fetch, this
 * does not enforce a response-size cap or validate the content — it's meant for loading an
 * app's own trusted configuration file, not untrusted resources embedded in a manifest.
 *
 * @param url The URL to fetch the settings from
 * @param options Options for configuring the retry policy.
 * @returns Settings as a string
 */
export async function loadSettingsFromUrl(
  url: string,
  options?: FetchWithRetryOptions
): Promise<string> {
  const res = await fetchWithRetryRaw(url, undefined, options);
  return await res.text();
}

// =================================
// Trust-anchor resolution
// =================================

/**
 * The URL-resolvable trust-anchor fields on `TrustSettings`. Deliberately excludes
 * `verifyTrustList`, which is a plain boolean, not a fetchable resource.
 */
type TrustAnchorKey =
  | 'userAnchors'
  | 'trustAnchors'
  | 'trustConfig'
  | 'allowedList';

const TRUST_SETTINGS_KEYS: readonly TrustAnchorKey[] = [
  'userAnchors',
  'trustAnchors',
  'trustConfig',
  'allowedList'
];

const inFlightTrustFetches = new Map<string, Promise<string>>();
const TRUST_FETCH_TIMEOUT_MS = 30_000;
const functionIds = new WeakMap<object, number>();
let nextFunctionId = 0;

function getFunctionId(fn: object | undefined, defaultId: string): string {
  if (!fn) {
    return defaultId;
  }

  let id = functionIds.get(fn);
  if (id === undefined) {
    id = ++nextFunctionId;
    functionIds.set(fn, id);
  }
  return String(id);
}

function getTrustFetchKey(url: string, options?: TrustFetchOptions): string {
  const fetchPolicy = [
    options?.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES,
    options?.maxRetries ?? DEFAULT_MAX_RETRIES,
    options?.initialRetryDelayMs ?? DEFAULT_INITIAL_RETRY_DELAY_MS,
    options?.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS,
    options?.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS,
    options?.requireHttps ?? false,
    getFunctionId(options?.isRetryableStatus, 'default-status'),
    getFunctionId(options?.isRetryableError, 'default-error'),
    getFunctionId(options?.signal, 'no-signal'),
    getFunctionId(globalThis.fetch, 'global-fetch')
  ];

  return JSON.stringify([url, ...fetchPolicy]);
}

/**
 * Downloads a trust resource as raw text, including empty content, using the same
 * bounded transport as {@link Context}'s trust-resource resolution.
 *
 * Applies {@link TrustFetchOptions}' retry, response-size, cancellation and HTTPS
 * policies. A fixed 30-second deadline covers requests, retry delays and body
 * consumption, rejecting with a `TimeoutError` and aborting the operation even if
 * the fetch implementation ignores cancellation.
 *
 * Concurrent calls with the same URL and effective policy share a pending request
 * when using global fetch. Custom fetch implementations are always isolated.
 * Completed responses are not cached.
 *
 * No certificate/content validation or fallback is performed. Callers decide
 * whether empty content is valid, how to validate certificates, and whether to
 * substitute fallback data. {@link resolveTrustSettings} adds its own PEM checks.
 *
 * @param url Resource URL. Must be HTTPS when `requireHttps` is enabled.
 * @param options Optional trust-resource fetch policy.
 * @returns The downloaded text, unchanged.
 * @throws Synchronously for a malformed URL or invalid numeric fetch options.
 * Fetch, timeout, cancellation and response-size failures reject the promise.
 */
export function fetchTrustResource(
  url: string,
  options?: TrustFetchOptions
): Promise<string> {
  validateFetchWithRetryOptions(options);
  const {
    deduplicateInFlight = true,
    requireHttps = false
  } = options ?? {};
  const parsedUrl = new URL(url);
  if (requireHttps && parsedUrl.protocol !== 'https:') {
    return Promise.reject(
      new Error(`Trust resource URL must use HTTPS: ${url}`)
    );
  }

  if (options?.fetch || !deduplicateInFlight) {
    return executeTrustFetch(url, options);
  }

  const requestKey = getTrustFetchKey(url, options);
  const existing = inFlightTrustFetches.get(requestKey);
  if (existing) {
    return existing;
  }

  const request = executeTrustFetch(url, options);
  inFlightTrustFetches.set(requestKey, request);
  const clearRequest = () => {
    if (inFlightTrustFetches.get(requestKey) === request) {
      inFlightTrustFetches.delete(requestKey);
    }
  };
  void request.then(clearRequest, clearRequest);

  return request;
}

async function executeTrustFetch(
  url: string,
  options?: TrustFetchOptions
): Promise<string> {
  const controller = new AbortController();
  const fetchFn = options?.fetch ?? globalThis.fetch;
  const externalSignal = options?.signal;
  const requestSignal = externalSignal
    ? AbortSignal.any([controller.signal, externalSignal])
    : controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let removeAbortListener: (() => void) | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException(
        `Trust resource fetch timed out after ${TRUST_FETCH_TIMEOUT_MS} ms: ${url}`,
        'TimeoutError'
      );
      controller.abort(error);
      reject(error);
    }, TRUST_FETCH_TIMEOUT_MS);
  });
  const externalAbort = externalSignal
    ? new Promise<never>((_resolve, reject) => {
        const onAbort = () => {
          reject(
            externalSignal.reason ??
              new DOMException('The operation was aborted', 'AbortError')
          );
        };
        if (externalSignal.aborted) {
          onAbort();
        } else {
          externalSignal.addEventListener('abort', onAbort, { once: true });
          removeAbortListener = () =>
            externalSignal.removeEventListener('abort', onAbort);
        }
      })
    : undefined;

  try {
    const request = fetchWithRetry(url, {
      ...options,
      fetch: (input, init) => {
        const requestInit: RequestInit = { ...init };
        if (options?.requireHttps) {
          requestInit.redirect = 'error';
        }
        return fetchFn(input, requestInit);
      },
      signal: requestSignal
    });
    return await Promise.race(
      externalAbort ? [request, timeout, externalAbort] : [request, timeout]
    );
  } finally {
    clearTimeout(timer);
    removeAbortListener?.();
  }
}

/**
 * Walks a TrustSettings object and fetches trust resources if necessary, replacing URLs with
 * their fetched, validated values. Mutates `settings` in place.
 *
 * @param settings TrustSettings object, mutated in place.
 * @param options Optional configurations for fetch-with-retry.
 */
export async function resolveTrustSettings(
  settings: TrustSettings,
  options?: TrustFetchOptions
): Promise<void> {
  const shouldValidateKey = (key: string): boolean =>
    ['userAnchors', 'trustAnchors'].includes(key);

  const containsCerts = (content: string): boolean =>
    content.includes('-----BEGIN CERTIFICATE-----');

  const isUrl = (str: string): boolean => str.startsWith('http');

  try {
    const promises = Object.entries(settings)
      .filter(([key]) =>
        TRUST_SETTINGS_KEYS.includes(key as TrustAnchorKey)
      )
      .map(async ([key, val]) => {
        if (val && typeof val === 'object' && Array.isArray(val)) {
          const promises = val.map(async (val) => {
            if (typeof val !== 'string') {
              throw new Error('Expected a string value for array item');
            }

            const text = await fetchTrustResource(val, options);

            if (shouldValidateKey(key) && !containsCerts(text)) {
              throw new Error(`Error parsing PEM file at: ${val}`);
            }

            return text;
          });

          const result = await Promise.all(promises);
          const combined = result.join('');
          settings[key as TrustAnchorKey] = combined;
        } else if (val && typeof val === 'string' && isUrl(val)) {
          const text = await fetchTrustResource(val, options);

          if (shouldValidateKey(key) && !containsCerts(text)) {
            throw new Error(`Error parsing PEM file at: ${val}`);
          }

          settings[key as TrustAnchorKey] = text;
        } else {
          return val;
        }
      });

    await Promise.all(promises);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const error = new Error(`Failed to resolve trust settings. ${message}`, {
      cause: e
    });
    if (
      (e instanceof Error || e instanceof DOMException) &&
      e.name === 'TimeoutError'
    ) {
      error.name = 'TimeoutError';
    }
    throw error;
  }
}
