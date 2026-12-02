/**
 * Copyright 2026 Adobe
 * All Rights Reserved.
 *
 * NOTICE: Adobe permits you to use, modify, and distribute this file in
 * accordance with the terms of the Adobe license agreement accompanying
 * it.
 */

/**
 * This file implements a generic HTTP fetch-with-retry mechanism, using exponential backoff and
 * `Retry-After` handling. The retry mechanism itself (the loop, backoff calculation, and
 * `Retry-After` handling) is fixed; the policy around it — retry count, backoff timing, which
 * statuses are retryable, and the maximum honored `Retry-After` delay — is configurable per
 * caller via {@link FetchWithRetryOptions}, so different consumers (browser vs. server, or
 * different Adobe-internal call sites) can inject their own policy without forking the
 * mechanism.
 */

/**
 * Default maximum response size, in bytes, when {@link FetchWithRetryOptions.maxResponseBytes}
 * isn't specified. Only enforced by {@link fetchWithRetry}'s text response handling —
 * {@link fetchWithRetryRaw} returns the raw `Response` and does not enforce a size cap.
 */
export const DEFAULT_MAX_RESPONSE_BYTES = 1 * 1024 * 1024; // 1MB

/**
 * Default fetch-with-retry policy values, used whenever the corresponding
 * {@link FetchWithRetryOptions} field is omitted.
 */
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_INITIAL_RETRY_DELAY_MS = 200;
export const DEFAULT_MAX_RETRY_DELAY_MS = 2_000;
export const DEFAULT_MAX_RETRY_AFTER_MS = 30_000;

/**
 * @param status An HTTP response status code.
 * @returns Whether the given status is retryable, by default: `429` or any `5xx` status.
 */
export function defaultIsRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Options to configure the fetch-with-retry mechanism ({@link fetchWithRetry} and
 * {@link fetchWithRetryRaw}). All fields are optional and fall back to the module's documented
 * defaults, so existing callers are unaffected by omitting them. Numeric options must be
 * finite and non-negative; `NaN`, infinities and negative values throw before fetching.
 */
export interface FetchWithRetryOptions {
  /**
   * Maximum allowed response size, in bytes, for {@link fetchWithRetry}'s text response.
   * Zero permits only an empty response.
   * Defaults to {@link DEFAULT_MAX_RESPONSE_BYTES} when omitted. Not enforced by
   * {@link fetchWithRetryRaw}.
   */
  maxResponseBytes?: number;

  /**
   * Maximum number of retry attempts for a retryable network error or HTTP response.
   * Must be a safe integer. Zero disables retries; infinity is not supported.
   * Defaults to {@link DEFAULT_MAX_RETRIES} when omitted.
   */
  maxRetries?: number;

  /**
   * Initial delay, in milliseconds, before the first retry's exponential backoff.
   * Zero removes the exponential component (jitter still applies).
   * Defaults to {@link DEFAULT_INITIAL_RETRY_DELAY_MS} when omitted.
   */
  initialRetryDelayMs?: number;

  /**
   * Maximum delay, in milliseconds, that the exponential backoff (before jitter) can reach.
   * Zero disables backoff delays, including jitter.
   * Defaults to {@link DEFAULT_MAX_RETRY_DELAY_MS} when omitted.
   */
  maxRetryDelayMs?: number;

  /**
   * Maximum `Retry-After` delay, in milliseconds, that will be honored. A `Retry-After` value
   * exceeding this throws immediately rather than waiting. Defaults to
   * {@link DEFAULT_MAX_RETRY_AFTER_MS} when omitted. Zero rejects positive delays.
   */
  maxRetryAfterMs?: number;

  /**
   * Predicate contributing to decision on whether a given HTTP response status should be retried. 
   * Defaults to {@link defaultIsRetryableStatus} (`429` or any `5xx`) when omitted.
   */
  isRetryableStatus?: (status: number) => boolean;

  /**
   * Predicate contributing to decision on whether a given network error (thrown by the underlying 
   * `fetch` call) should be retried.
   * 
   * Defaults to always retrying when omitted. Regardless of this predicate, an `AbortError` is
   * never retried, since retrying a deliberate cancellation is never correct.
   */
  isRetryableError?: (error: unknown) => boolean;

  /**
   * The underlying fetch implementation to use. Defaults to the global `fetch` when omitted.
   * Useful for dependency injection, such as wrapping another HTTP client's own request pipeline
   * (like `wretch` middleware's `next`, or a test mock). Trust-resource resolution does not
   * deduplicate calls with a custom implementation: a wrapper's request context may change
   * without changing its function identity.
   */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;

  /**
   * Optional cancellation signal. Aborting it cancels the request and any pending retry delay.
   */
  signal?: AbortSignal;
}

/** @internal */
export function validateFetchWithRetryOptions(
  options?: FetchWithRetryOptions
): void {
  const keys = [
    'maxResponseBytes',
    'maxRetries',
    'initialRetryDelayMs',
    'maxRetryDelayMs',
    'maxRetryAfterMs'
  ] as const;
  for (const key of keys) {
    const value = options?.[key];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error(`${key} must be a non-negative finite number`);
    }
  }
  if (
    options?.maxRetries !== undefined &&
    !Number.isSafeInteger(options.maxRetries)
  ) {
    throw new Error('maxRetries must be a non-negative safe integer');
  }
}

/**
 * Options for {@link fetchTrustResource} and resolving trust-resource URLs in a
 * {@link Context}.
 *
 * In-flight request sharing is enabled by default. Completed responses are not cached.
 * HTTP URLs remain accepted by default for compatibility; set `requireHttps` to reject them
 * and all redirects.
 */
export interface TrustFetchOptions extends FetchWithRetryOptions {
  /**
   * Share a pending request for the same URL and fetch policy when using the global fetch.
   * Defaults to `true`; custom fetch implementations are always isolated.
   */
  deduplicateInFlight?: boolean;

  /**
   * Reject non-HTTPS trust-resource URLs and all redirects. Defaults to `false`.
   * Uses Fetch's `redirect: 'error'` mode to prevent HTTPS-to-HTTP downgrades before
   * contacting the redirect target. Custom fetch implementations must honor this mode.
   */
  requireHttps?: boolean;
}

/**
 * @param error The error to check, usually from a `fetch` call.
 * @returns Whether `error` represents a deliberate `AbortError`.
 */
function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function getAbortReason(signal: AbortSignal): unknown {
  return (
    signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw getAbortReason(signal);
  }
}

function waitForRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (signal) {
        reject(getAbortReason(signal));
      }
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
    }
  });
}

/**
 * @param attempt The current attempt number.
 * @param initialDelayMs Initial backoff delay, in milliseconds.
 * @param maxDelayMs Maximum backoff delay (before jitter), in milliseconds.
 * @returns The backoff time for the current attempt number in milliseconds,
 * in accordance with an exponential backoff policy.
 */
function calculateBackoffMs(
  attempt: number,
  initialDelayMs: number,
  maxDelayMs: number
): number {
  const backoff = Math.min(initialDelayMs * 2 ** attempt, maxDelayMs);
  const jitter = Math.floor(Math.random() * 200);
  return Math.min(backoff + jitter, maxDelayMs); // jitter, capped
}

/**
 * Parses a `Retry-After` header value, which per HTTP spec is either a number of
 * seconds or an HTTP date.
 * @param value The `Retry-After` header value.
 * @returns the delay in milliseconds, or null if the header is absent or unparseable.
 */
function parseRetryAfterMs(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const seconds = Number(value);
  if (!Number.isNaN(seconds)) {
    return seconds * 1000;
  }

  const dateMs = Date.parse(value);
  if (Number.isNaN(dateMs)) {
    return null;
  }

  return dateMs - Date.now();
}

/**
 * @param input A URL string to validate.
 * @throws if `input` is not a well-formed, absolute URL.
 */
function assertValidUrl(input: string): void {
  try {
    new URL(input);
  } catch {
    throw new Error(`Invalid URL: ${input}`);
  }
}

/**
 * Fetches `input`, retrying on network errors and on responses whose status is deemed
 * retryable (see {@link FetchWithRetryOptions.isRetryableStatus}), with exponential backoff
 * (respecting a `Retry-After` header when present). Gives up on receiving `AbortError` and
 * does not retry. Aborting a supplied signal also stops pending retry delays and propagates
 * the signal's reason.
 * 
 * Callers are responsible for reading and validating the body themselves (e.g. `.json()`,
 * `.text()`, streaming, or their own size cap), which makes this suitable for arbitrary
 * requests (custom methods, headers, bodies) rather than just simple GETs.
 *
 * @param input The URL to fetch. Validated up front — a malformed URL throws immediately
 * rather than being retried, since it can never succeed.
 * @param init Standard `fetch` request options (method, headers, body, signal, etc.).
 * @param options Options for configuring the retry policy.
 * @returns The successful response.
 */
export async function fetchWithRetryRaw(
  input: string,
  init?: RequestInit,
  options?: FetchWithRetryOptions
): Promise<Response> {
  assertValidUrl(input);
  validateFetchWithRetryOptions(options);

  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;
  const initialRetryDelayMs =
    options?.initialRetryDelayMs ?? DEFAULT_INITIAL_RETRY_DELAY_MS;
  const maxRetryDelayMs = options?.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS;
  const maxRetryAfterMs = options?.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  const isRetryableStatus = options?.isRetryableStatus ?? defaultIsRetryableStatus;
  const isRetryableError = options?.isRetryableError ?? (() => true);
  const fetchFn = options?.fetch ?? fetch;
  const signal =
    init?.signal && options?.signal && init.signal !== options.signal
      ? AbortSignal.any([init.signal, options.signal])
      : (init?.signal ?? options?.signal);
  const requestInit = signal ? { ...init, signal } : init;

  const backoff = (attempt: number) =>
    calculateBackoffMs(attempt, initialRetryDelayMs, maxRetryDelayMs);

  for (let attempt = 0; ; attempt++) {
    throwIfAborted(signal);
    let res: Response;
    try {
      res = await fetchFn(input, requestInit);
    } catch (e) {
      if (signal?.aborted) {
        throw getAbortReason(signal);
      }
      if (!isAbortError(e) && isRetryableError(e) && attempt < maxRetries) {
        await waitForRetry(backoff(attempt), signal);
        continue;
      }
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(`Network error fetching ${input}: ${message}`, {
        cause: e
      });
    }
    throwIfAborted(signal);

    if (!res.ok) {
      const retryable = isRetryableStatus(res.status);

      if (retryable) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
        if (retryAfterMs !== null) {
          if (retryAfterMs > maxRetryAfterMs) {
            throw new Error(
              `Failed to fetch ${input}: server requested a Retry-After delay of ` +
                `${Math.ceil(retryAfterMs / 1000)}s, which exceeds the maximum allowed delay of ` +
                `${maxRetryAfterMs / 1000}s`
            );
          }

          if (attempt < maxRetries) {
            await waitForRetry(Math.max(retryAfterMs, 0), signal);
            continue;
          }

          throw new Error(
            `Failed to fetch ${input}: ${res.status} ${res.statusText}`
          );
        }

        if (attempt < maxRetries) {
          await waitForRetry(backoff(attempt), signal);
          continue;
        }
      }

      throw new Error(
        `Failed to fetch ${input}: ${res.status} ${res.statusText}`
      );
    }

    return res;
  }
}

/**
 * Fetches `url` as text, retrying on network errors, `429`, and `5xx` responses with
 * exponential backoff (respecting a `Retry-After` header when present), and enforcing a
 * maximum response size. A thin convenience wrapper around {@link fetchWithRetryRaw} for the
 * common GET-and-read-as-text case; use {@link fetchWithRetryRaw} directly for other methods,
 * request bodies, or response handling.
 *
 * The size cap is checked against the `Content-Length` header first, before reading the body,
 * to reject an oversized response without buffering it into memory. `Content-Length` is
 * optional, though (e.g. chunked transfer-encoding omits it), so the body's actual length is
 * still checked afterward as a fallback for responses that didn't send an (accurate) header.
 *
 * @param url The URL to fetch.
 * @param options Options for configuring the fetch.
 * @returns The response body.
 */
export async function fetchWithRetry(
  url: string,
  options?: FetchWithRetryOptions
): Promise<string> {
  const maxResponseBytes = options?.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;

  const res = await fetchWithRetryRaw(url, undefined, options);

  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader !== null && Number(contentLengthHeader) > maxResponseBytes) {
    throw new Error(
      `Response from ${url} is too large. Max size is ${maxResponseBytes} bytes.`
    );
  }

  const text = await res.text();

  if (text.length > maxResponseBytes) {
    throw new Error(
      `Response from ${url} is too large. Max size is ${maxResponseBytes} bytes.`
    );
  }

  return text;
}
