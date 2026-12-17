/**
 * Copyright 2025 Adobe
 * All Rights Reserved.
 *
 * NOTICE: Adobe permits you to use, modify, and distribute this file in
 * accordance with the terms of the Adobe license agreement accompanying
 * it.
 */

import { Action, BuilderIntent, C2paReason } from '@contentauth/c2pa-types';
import { ManifestAndAssetBytes } from '../builder.js';
import type {
  SerializableIdentityAssertion,
  SerializableSigningPayload,
  SignerPayload,
  SignerPayloadInput
} from '../signer.js';

import { channel } from 'highgain';

export interface WorkerContext {
  // Worker-local registration key; never passed into WASM.
  id: number;
  // Supplied until registration is acknowledged; subsequent calls use IDs alone.
  json?: string;
}

export const MAX_CACHED_CONTEXTS = 16;
export const CONTEXT_MISSING = 'context-missing';
export type WorkerContextResult = number | typeof CONTEXT_MISSING;

// Define browser-to-worker RPC interface
const { createTx, rx } = channel<{
  initWorker: (module: WebAssembly.Module) => void;

  encodeSignerPayload: (payload: SignerPayloadInput) => Uint8Array<ArrayBuffer>;

  // Reader construction methods
  reader_fromBlob: (
    format: string,
    blob: Blob,
    context: WorkerContext
  ) => Promise<WorkerContextResult>;
  reader_fromBlobFragment: (
    format: string,
    init: Blob,
    fragment: Blob,
    context: WorkerContext
  ) => Promise<WorkerContextResult>;

  // Reader methods
  reader_activeLabel: (readerId: number) => string | null;
  reader_manifestStore: (readerId: number) => any;
  reader_activeManifest: (readerId: number) => any;
  reader_json: (readerId: number) => string;
  reader_crJson: (readerId: number) => string;
  reader_resourceToBytes: (
    readerId: number,
    uri: string
  ) => Uint8Array<ArrayBuffer>;
  reader_free: (readerId: number) => void;

  // Builder construction methods
  builder_new: (context: WorkerContext) => Promise<WorkerContextResult>;
  builder_fromJson: (
    json: string,
    context: WorkerContext
  ) => Promise<WorkerContextResult>;
  builder_fromArchive: (
    archive: Blob,
    context: WorkerContext
  ) => Promise<WorkerContextResult>;

  builder_derive: (builderId: number) => number;

  // Builder methods
  builder_setIntent: (builderId: number, intent: BuilderIntent) => void;
  builder_addAction: (builderId: number, action: Action) => void;
  builder_addAssertion: (
    builderId: number,
    label: string,
    data: unknown,
  ) => void;
  builder_removeAssertions: (builderId: number, label: string) => void;
  builder_updateAssertionsAt: (
    builderId: number,
    label: string,
    data: unknown[],
  ) => void;
  builder_addRedaction: (builderId: number, uri: string, reason: C2paReason) => void;
  builder_filterActionsAt: (builderId: number, indices: number[]) => void;
  builder_updateActionsAt: (builderId: number, actionGroups: Action[][]) => void;
  builder_filterIngredientsAt: (builderId: number, indices: number[]) => void;
  builder_filterActionsAndIngredientsAt: (
    builderId: number,
    actionIndices: number[],
    ingredientIndices: number[],
  ) => void;
  builder_setRemoteUrl: (builderId: number, url: string) => void;
  builder_setNoEmbed: (builderId: number, noEmbed: boolean) => void;
  builder_updateManifestProperty: (
    builderId: number,
    property: string,
    value: string | number
  ) => void;
  builder_setThumbnailFromBlob: (
    builderId: number,
    format: string,
    blob: Blob
  ) => void;
  builder_addIngredient: (builderId: number, json: string) => void;
  builder_addIngredientFromBlob: (
    builderId: number,
    json: string,
    format: string,
    blob: Blob
  ) => Promise<void>;
  builder_addResourceFromBlob: (
    builderId: number,
    id: string,
    blob: Blob
  ) => void;
  builder_getDefinition: (builderId: number) => any;
  builder_toArchive: (builderId: number) => Uint8Array<ArrayBuffer>;
  builder_sign: (
    builderId: number,
    requestId: number,
    payload: SerializableSigningPayload,
    identityAssertions: SerializableIdentityAssertion[],
    format: string,
    blob: Blob
  ) => Promise<Uint8Array<ArrayBuffer>>;
  builder_signAndGetManifestBytes: (
    builderId: number,
    requestId: number,
    payload: SerializableSigningPayload,
    identityAssertions: SerializableIdentityAssertion[],
    format: string,
    blob: Blob
  ) => Promise<ManifestAndAssetBytes>;
  builder_free: (builderId: number) => void;
}>();

// Define worker-to-browser RPC interface
const { createTx: createWorkerTx, rx: workerRx } = channel<{
  context_registered: (id: number) => void;
  sign: (
    requestId: number,
    bytes: Uint8Array<ArrayBuffer>,
    reserveSize: number
  ) => Promise<Uint8Array<ArrayBuffer>>;
  // Reverse-RPC for a CAWG credential holder's `sign`, mirroring `sign` above.
  // The credential-holder callback lives on the main thread (it's supplied by
  // the caller of `Builder.sign`/`signAndGetManifestBytes`), so the worker
  // calls back into the browser instead of invoking it directly.
  cawgSign: (
    requestId: number,
    payload: SignerPayload
  ) => Promise<Uint8Array<ArrayBuffer>>;
}>('worker');

export { createTx, rx, createWorkerTx, workerRx };
