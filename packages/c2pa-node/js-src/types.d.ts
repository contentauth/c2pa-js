// Copyright 2024 Adobe. All rights reserved.
// This file is licensed to you under the Apache License,
// Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
// or the MIT license (http://opensource.org/licenses/MIT),
// at your option.

// Unless required by applicable law or agreed to in writing,
// this software is distributed on an "AS IS" BASIS, WITHOUT
// WARRANTIES OR REPRESENTATIONS OF ANY KIND, either express or
// implied. See the LICENSE-MIT and LICENSE-APACHE files for the
// specific language governing permissions and limitations under
// each license.

// This file contains types not included in @contentauth/c2pa-types and not directly applicable to the neon generated code (index.node.d.ts)
import { Buffer } from "buffer";
import type {
  Action,
  BuilderIntent,
  C2paReason,
  Ingredient,
  Manifest,
  ManifestAssertionKind,
  ManifestStore,
} from "@contentauth/c2pa-types";
import type { SigningAlg } from "@contentauth/c2pa-utilities";

export type {
  Action,
  C2paReason,
  Ingredient,
  ManifestAssertionKind,
} from "@contentauth/c2pa-types";
export type { SigningAlg } from "@contentauth/c2pa-utilities";

export type ClaimVersion = 1 | 2;

// Trustmark Versions
export type TrustmarkVersion =
  // Tolerates 8 bit flips
  | "BCH_SUPER"
  // Tolerates 5 bit flips
  | "BCH_5"
  // Tolerates 4 bit flips
  | "BCH_4"
  // Tolerates 3 bit flips
  | "BCH_3";

// Trustmark Variants. See https://github.com/adobe/trustmark/blob/main/FAQ.md for more
export type TrustmarkVariant =
  // Original Trustmark model
  | "B"
  // Compact Trustmark model
  | "C"
  // Perceptual model
  | "P"
  // Quality Trustmark model
  | "Q";

/**
 * A buffer for the source asset
 */
export interface SourceBufferAsset {
  // A buffer containing the asset data
  buffer: Buffer;
  // The MIME type of the asset, for instance `image/jpeg`.
  //
  // Always supply this when it's known. It's only optional for Reader operations, which fall
  // back to detecting the format from the asset's bytes when it's omitted. Only rely on this
  // when the MIME type is truly unknown.
  //
  // Builder operations (e.g. signing) require it and will throw if it's omitted.
  mimeType?: string;
}

/**
 * A buffer for the destination asset
 */
export interface DestinationBufferAsset {
  // An initially empty buffer that will be filled with the signed asset
  buffer: Buffer | null;
}

/**
 * A file that can be used either the source or destination
 */
export interface FileAsset {
  // The path to the asset
  path: string;
  // The MIME type of the asset, for instance `image/jpeg`.
  //
  // Always supply this when it's known. It's only optional for Reader operations, which fall
  // back to detecting the format from the asset's bytes when it's omitted. Only rely on this
  // when the MIME type is truly unknown.
  //
  // Builder operations (e.g. signing) require it and will throw if it's omitted.
  mimeType?: string;
}

/**
 * A source asset that can either be in memory or on disk
 * This is a workaround since Neon does not support streams
 */
export type SourceAsset = SourceBufferAsset | FileAsset;

/**
 * An destination asset that can either be in memory or on disk
 * This is a workaround since Neon does not support streams
 */
export type DestinationAsset = DestinationBufferAsset | FileAsset;

/**
 * The return type of resourceToAsset.
 * When the asset is a file, returns the number of bytes written.
 * When the asset is a buffer, returns an object with the buffer and bytes written.
 */
export type ResourceAsset = { buffer: Buffer; bytes_written: number };

/**
 * A signer that uses a local certificate and private key to sign data
 */
export interface LocalSignerInterface {
  sign(data: Buffer): Buffer;
  alg(): SigningAlg;
  certs(): Array<Buffer>;
  reserveSize(): number;
  timeAuthorityUrl(): string | undefined;
  getHandle(): NeonLocalSignerHandle;
}

/**
 * A signer that uses a callback to sign data.
 */
export interface CallbackSignerInterface {
  sign(data: Buffer): Promise<Buffer>;
  alg(): SigningAlg;
  certs(): Array<Buffer>;
  reserveSize(): number;
  timeAuthorityUrl(): string | undefined;
  directCoseHandling(): boolean;
  getHandle(): NeonCallbackSignerHandle;
}

export interface CallbackCredentialHolderInterface {
  sigType(): string;
  reserveSize(): number;
  sign(payload: SignerPayload): Promise<Buffer>;
  getHandle(): NeonCallbackCredentialHolderHandle;
}

/**
 * @internal
 * Internal type used for Rust/Node.js interop
 */
export type CallbackSignerConfig = unknown;
export type NeonCallbackSignerHandle = unknown;
export type NeonCallbackCredentialHolderHandle = unknown;
export type NeonLocalSignerHandle = unknown;
export type NeonContextHandle = unknown;
export type NeonBuilderHandle = unknown;
export type NeonReaderHandle = unknown;
export type NeonIdentityAssertionSignerHandle = unknown;
export type NeonIdentityAssertionBuilderHandle = unknown;
export type NeonTrustmarkHandle = unknown;

/*
 * Configuration for an asynchronous signer.
 * This allows signing without passing a private key.
 */
export interface JsCallbackSignerConfig {
  alg: SigningAlg;
  certs?: Buffer[];
  reserveSize: number;
  tsaUrl?: string;
  tsaHeaders?: Array<[string, string]>;
  tsaBody?: Buffer;
  // When true, the callback function should return fully-formed COSE data.
  // When false, the callback function should return raw signature data and the c2pa SDK will handle COSE wrapping.
  directCoseHandling: boolean;
  // DER-encoded OCSP responses stapled into the signature, in chain order with the signing
  // certificate first. Include their lengths in reserveSize. Ignored when directCoseHandling is true.
  // The buffers are copied when the signer is created: changing them afterwards does not change an
  // existing signer. To staple fresher responses (e.g. in a long-lived signing service, before
  // their nextUpdate), fetch them and create a new signer, growing reserveSize if they are larger.
  ocspResponses?: Buffer[];
}

export interface SignerPayload {
  referencedAssertions: HashedUri[];
  sigType: string;
  roles: string[];
}

/** Input to `encodeSignerPayload`; absent or empty roles are omitted. */
export type SignerPayloadInput = Omit<SignerPayload, "roles"> & {
  roles?: string[];
};

export interface HashedUri {
  url: string;
  hash: Uint8Array;
  alg?: string;
}

export interface BuilderInterface {
  /** 
   * An intent lets the API know what kind of manifest to create.
   * 
   * Intents are `Create`, `Edit`, or `Update`.
   * This allows the API to check that you are doing the right thing.
   * It can also do things for you, like add parent ingredients from the source asset
   * and automatically add required c2pa.created or c2pa.opened actions.
   * Create requires a `DigitalSourceType`. It is used for assets without a parent ingredient.
   * Edit requires a parent ingredient and is used for most assets that are being edited.
   * Update is a special case with many restrictions but is more compact than Edit.
   * @param intent The intent of the manifest
   */
  setIntent(intent: BuilderIntent): void;

  /**
   * Set the no embed flag of the manifest
   * @param noEmbed The no embed flag of the manifest
   */
  setNoEmbed(noEmbed: boolean): void;

  /**
   * Set the remote URL of the manifest
   * @param url The remote URL of the manifest
   */
  setRemoteUrl(url: string): void;

  /**
   * Add a single action to the manifest.
   * This is a convenience method for adding an action to the `Actions` assertion.
   * @param actionJson The JSON representation of the action
   */
  addAction(actionJson: string): void;

  /**
   * Add CBOR assertion to the builder
   * @param label The label of the assertion
   * @param assertion The assertion, should be a string if the type is JSON, otherwise a JS Object
   * @param assertionKind The type of assertion
   */
  addAssertion(
    label: string,
    assertion: unknown,
    assertionKind?: ManifestAssertionKind,
  ): void;
  /**
   * Removes every assertion with the exact label from this builder's manifest definition.
   * A missing label is a no-op. Assertions in ingredient manifests and assertions generated at signing are unaffected.
   */
  removeAssertions(label: string): Promise<void>;
  /**
   * Add a resource from a buffer or file
   * @param uri The URI of the resource
   * @param resource The source and format of the resource
   */
  addResource(uri: string, resource: SourceAsset): Promise<void>;

  /**
   * Add an ingredient to the manifest
   * @param ingredientJson The JSON representation of the ingredient
   * @param ingredient Optional source asset (buffer or file) for the ingredient
   */
  addIngredient(
    ingredientJson: string,
    ingredient?: SourceAsset,
  ): Promise<void>;

  /**
   * Add an ingredient to the manifest from a Reader
   * @param reader The Reader object of the ingredient
   */
  addIngredientFromReader(reader: ReaderInterface): Ingredient;

  /**
   * Convert the Builder into a archive formatted buffer or file
   * @param asset The file or buffer for the archive
   */
  toArchive(asset: DestinationAsset): Promise<void>;

  /**
   * Restores an independent builder from this builder's working-store archive,
   * retaining its effective Context, intent, and export options.
   */
  derive(): Promise<BuilderInterface>;

  /**
   * Sign an asset from a buffer or file
   * @param signer The local signer to use
   * @param source The file or buffer containing the asset
   * @param dest The file or buffer to write the asset to
   * @returns the bytes of the c2pa_manifest that was embedded
   */
  sign(
    signer: LocalSignerInterface,
    input: SourceAsset,
    output: DestinationAsset,
  ): Buffer;

  /**
   * Sign an asset from a buffer or file asynchronously, using a callback
   * and not passing a private key
   * @param signerConfig The configuration for the signer
   * @param callback The callback function to sign the asset
   * @param source The file or buffer containing the asset
   * @param dest The file or buffer to write the asset to
   * @returns the bytes of the c2pa_manifest that was embedded
   */
  signConfigAsync(
    callback: (data: Buffer) => Promise<Buffer>,
    signerConfig: JsCallbackSignerConfig,
    input: SourceAsset,
    output: DestinationAsset,
  ): Promise<Buffer>;

  /**
   * Sign an asset from a buffer or file asynchronously, using a
   * CallbackSigner
   * @param callbackSigner The CallbackSigner
   * @param source The file or buffer containing the asset
   * @param dest The file or buffer to write the asset to
   * @returns the bytes of the c2pa_manifest that was embedded
   */
  signAsync(
    callbackSigner: CallbackSignerInterface | IdentityAssertionSignerInterface,
    input: SourceAsset,
    output: DestinationAsset,
  ): Promise<Buffer>;

  /**
   * Embed a signed manifest into a stream using the LocalSigner
   * @param signer The local signer to use
   * @param source The file or buffer containing the asset
   * @param dest The file or buffer to write the asset to
   * @returns the bytes of the c2pa_manifest that was embedded
   */
  signFile(
    signer: LocalSignerInterface,
    filePath: string,
    output: DestinationAsset,
  ): Buffer;

  /**
   * Getter for the builder's manifest definition
   * @returns The manifest definition
   */
  getManifestDefinition(): Manifest;

  /**
   * Update a property of the manifest. Throws for an unsupported property or type.
   * Calling while a signAsync is pending hangs the process: it blocks the thread the signer callback needs.
   */
  updateManifestProperty(property: string, value: string | ClaimVersion): void;

  /**
   * Redact an assertion from an ingredient manifest and record the reason.
   * Adds the URI to `definition.redactions` and appends a `c2pa.redacted` action
   * with `parameters.redacted` pointing to the same URI.
   * @param uri JUMBF URI of the assertion to redact (e.g. `self#jumbf=/c2pa/{label}/c2pa.assertions/{name}`)
   * @param reason Why the assertion is being redacted. Use `"c2pa.PII.present"` for PII removal.
   */
  addRedaction(uri: string, reason: C2paReason): void;

  /**
   * Experimental.
   * Retains only the actions for which `keep` returns true.
   *
   * The inception action, `c2pa.created` or `c2pa.opened`, is always kept regardless of `keep`,
   * and is moved to index 0 if needed, so the manifest stays valid per the C2PA spec. Sets
   * `allActionsIncluded = false` when anything is removed. This does not touch ingredients.
   * Call {@link filterIngredients}, using `filterIngredients(() => false)` to drop all orphans,
   * afterwards if you also want to drop ingredients now orphaned by the removed actions.
   * @param keep The action is retained when the predicate returns true.
   */
  filterActions(keep: (action: Action) => boolean): void;

  /**
   * Experimental.
   * Retains ingredients, then rewrites positional ingredient references so linked actions
   * stay valid.
   *
   * An ingredient is kept if it is referenced by a current action, is a `parentOf` ingredient,
   * or `rescue` returns true for it. `rescue` therefore only ever rescues an otherwise-orphaned
   * ingredient. It can never drop a referenced or lineage ingredient. Call {@link filterActions}
   * first if you are also removing actions: the keep-set is computed from whatever actions
   * currently remain.
   *
   * `rescue` receives the ingredient and its `provenance`: the ingredient's embedded
   * `manifest_data` parsed into a {@link ManifestStore}, or `null` when it has no embedded
   * manifest. This lets the predicate make provenance-aware decisions, e.g. "this ingredient's
   * chain contains AI", without re-reading the whole builder first.
   * @param rescue Can rescue an otherwise-orphaned ingredient by returning true.
   */
  filterIngredients(
    rescue: (
      ingredient: Ingredient,
      provenance: ManifestStore | null,
    ) => boolean,
  ): void;

  /**
   * Experimental.
   * Retains actions and ingredients together.
   *
   * `rescueIngredient` is evaluated for every ingredient first; any action referencing an
   * ingredient it would rescue is force-kept regardless of `keepAction`.
   *
   * @param keepAction The action is retained when the predicate returns true.
   * @param rescueIngredient Can rescue an otherwise-orphaned ingredient and the action
   * referencing it by returning true.
   */
  filterActionsAndIngredients(
    keepAction: (action: Action) => boolean,
    rescueIngredient: (
      ingredient: Ingredient,
      provenance: ManifestStore | null,
    ) => boolean,
  ): void;

  /**
   * Replaces the actions in the `c2pa.actions`/`c2pa.actions.v2` assertions.
   *
   * A manifest can carry more than one actions assertion (the created-list and
   * gathered-list entries are distinct assertions). `transform` is therefore
   * invoked once per actions assertion, in positional order, with that
   * assertion's own actions.
   *
   * A no-op if there is no actions assertion. Use `addAction` for those.
   *
   * The returned list is written back as is.
   * `transform` can therefore produce an actions array that fails
   * validation at signing time, for example by removing the inception action
   * (`c2pa.created`/`c2pa.opened`) or moving it out of first position.
   *
   * @param transform Receives one assertion's actions and returns its full replacement list.
   */
  updateActions(transform: (actions: Action[]) => Action[]): void;

  /**
   * Replaces the data of every assertion with an exact matching label.
   * `transform` runs once per matching assertion in manifest order. Other assertion
   * fields and positions are preserved. A missing label is a no-op.
   * Returning null or undefined leaves that assertion unchanged.
   * The replacement data must be JSON-serializable and may fail validation at signing time.
   * The callback must not call back into this builder.
   *
   * @param label The exact assertion label to update.
   * @param transform Receives the current data and returns its replacement.
   */
  updateAssertion(label: string, transform: (data: unknown) => unknown): void;

  /**
   * Get the internal handle for use with Neon bindings
   */
  getHandle(): NeonBuilderHandle;
}

export interface ReaderInterface {
  /**
   * Get the JSON representation of the manifest
   */
  json(): ManifestStore;

  /**
   * Get the remote url of the manifest if this reader obtained the manifest remotely
   */
  remoteUrl(): string;

  /**
   * Returns true if the the reader was created from an embedded manifest
   */
  isEmbedded(): boolean;

  /**
   * Write a resource to a buffer or file
   * @param uri The URI of the resource
   * @param output The destination asset (file or buffer)
   * @returns When output is a file, returns the number of bytes written.
   *          When output is a buffer, returns an object with the buffer and bytes written.
   */
  resourceToAsset(
    uri: string,
    output: DestinationAsset,
  ): Promise<ResourceAsset>;

  /**
   * Get the internal handle for use with Neon bindings
   */
  getHandle(): NeonReaderHandle;
}

export interface IdentityAssertionSignerInterface {
  /** Add a IdentityAssertionBuilder  to be used when signing the
   * next Manifest
   *
   * IMPORTANT: When sign() is called, the list of
   * IdentityAssertionBuilders will be cleared.
   */
  addIdentityAssertion(
    identityAssertionBuilder: IdentityAssertionBuilderInterface,
  ): void;

  getHandle(): NeonIdentityAssertionSignerHandle;
}

export interface IdentityAssertionBuilderInterface {
  /**
   * Add assertion labels to consider as referenced_assertions.
   * If any of these labels match assertions that are present in the partial
   * claim submitted during signing, they will be added to the
   * `referenced_assertions` list for this identity assertion.
   * @param referencedAssertions The list of assertion labels to add
   */
  addReferencedAssertions(referencedAssertions: string[]): void;
  /**
   * Add roles to attach to the named actor for this identity assertion.
   * @param roles Named actor roles
   */
  addRoles(roles: string[]): void;

  /**
   * Get the underlying IdentityAssertionBuilder
   */
  builder(): NeonIdentityAssertionBuilderHandle;
}

export interface TrustmarkInterface {
  /**
   * Encode a watermark into an image.
   * @param image image to be watermarked
   * @param strength number between 0 and 1 indicating how strongly the watermark should be applied
   * @param watermark optional bitstring to be encoded, automatically generated if not provided
   * @returns raw pixel data in RGB8 format (width * height * 3 bytes)
   */
  encode(image: Buffer, strength: number, watermark?: string): Promise<Buffer>;

  /**
   * Decode a watermark from an image.
   * @param image image to extract the watermark from (must be in a supported image format like JPEG, PNG, etc.)
   */
  decode(image: Buffer): Promise<string>;

  /**
   * Remove a P/Q watermark using the separately loaded removal model.
   * Requires `loadRemover: true`; rejects unsupported input and removal failures.
   * Removal is lossy, may change unwatermarked images, and does not guarantee
   * restoration of original pixels or removal of arbitrary watermarks.
   * Rejects inputs exceeding 64 MiB, 16,384 pixels per dimension, or 32 million
   * pixels. Decoding has a best-effort 128 MiB allocation budget; limits are
   * per call, not a cap on total process memory.
   * Image metadata (EXIF, XMP, ICC profiles, and C2PA manifests) is not copied.
   * Existing credentials do not remain valid for the modified pixels; sign a
   * new manifest to attach valid Content Credentials to the output.
   * @param image An 8-bit JPEG or PNG (RGB, RGBA, or grayscale)
   * @returns Encoded PNG preserving dimensions and alpha, not raw pixel data
   */
  remove(image: Buffer): Promise<Buffer>;
}

export interface TrustmarkConfig {
  variant: TrustmarkVariant;
  version: TrustmarkVersion;
  modelPath?: string;
  /**
   * Load/download the separate `remover_P.onnx` or `remover_Q.onnx` model.
   * Only supported for P/Q. Defaults to false to avoid additional downloads,
   * startup time, and memory usage. Uses the same `modelPath` as encode/decode.
   */
  loadRemover?: boolean;
}
