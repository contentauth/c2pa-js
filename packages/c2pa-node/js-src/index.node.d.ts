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

import { Buffer } from "buffer";

import type {
  C2paReason,
  CallbackSignerConfig,
  ClaimVersion,
  DestinationAsset,
  JsCallbackSignerConfig,
  ManifestAssertionKind,
  SignerPayload,
  SigningAlg,
  SourceAsset,
  TrustmarkConfig,
  NeonCallbackSignerHandle,
  NeonLocalSignerHandle,
  NeonContextHandle,
  NeonReaderHandle,
  NeonBuilderHandle,
  NeonIdentityAssertionSignerHandle,
  NeonIdentityAssertionBuilderHandle,
  NeonCallbackCredentialHolderHandle,
  NeonTrustmarkHandle,
} from "./types.d.ts";

// These functions are not exposed directly, but are called by the Builder, Reader, and Signer, etc. classes

declare module "index.node" {
  export function contextFromSettings(
    settings: string,
    errorPrefix: string,
  ): NeonContextHandle;

  // Builder methods
  export function builderNew(
    settings?: string | NeonContextHandle,
  ): NeonBuilderHandle;
  export function builderWithJson(
    json: string,
    settings?: string | NeonContextHandle,
  ): NeonBuilderHandle;
  export function builderSetIntent(intent: string): void;
  export function builderSetNoEmbed(noEmbed: boolean): void;
  export function builderSetRemoteUrl(url: string): void;
  export function builderAddAssertion(
    label: string,
    assertion: unknown,
    assertionKind?: ManifestAssertionKind,
  ): void;
  export function builderRemoveAssertions(label: string): Promise<void>;
  export function builderAddResource(
    uri: string,
    resource: SourceAsset,
  ): Promise<void>;
  export function builderAddIngredient(
    ingredientJson: string,
    resource: SourceAsset,
  ): Promise<void>;
  export function builderToArchive(asset: DestinationAsset): Promise<void>;
  export function builderFromArchive(
    asset: SourceAsset,
    settings?: string | NeonContextHandle,
  ): Promise<NeonBuilderHandle>;
  export function builderDerive(): Promise<NeonBuilderHandle>;
  export function builderSign(
    signer: NeonLocalSignerHandle,
    input: SourceAsset,
    output: DestinationAsset,
  ): Buffer;
  export function builderSignConfigAsync(
    callback: (data: Buffer) => Promise<Buffer>,
    signerConfig: JsCallbackSignerConfig,
    input: SourceAsset,
    output: DestinationAsset,
  ): Promise<Buffer | { manifest: Buffer; signedAsset: Buffer }>;
  export function builderSignAsync(
    signer: NeonCallbackSignerHandle | NeonIdentityAssertionSignerHandle,
    input: SourceAsset,
    output: DestinationAsset,
  ): Promise<Buffer | { manifest: Buffer; signedAsset: Buffer }>;
  export function builderIdentitySignAsync(
    signer: NeonIdentityAssertionSignerHandle,
    input: SourceAsset,
    output: DestinationAsset,
  ): Promise<Buffer | { manifest: Buffer; signedAsset: Buffer }>;
  export function builderManifestDefinition(): string;
  export function builderUpdateManifestProperty(
    property: string,
    value: string | ClaimVersion,
  ): void;
  export function builderAddRedaction(uri: string, reason: C2paReason): void;

  // Reader methods
  export function readerFromAsset(
    asset: SourceAsset,
    settings?: string | NeonContextHandle,
  ): Promise<NeonReaderHandle>;
  export function readerFromManifestDataAndAsset(
    manifestData: Buffer,
    asset: SourceAsset,
    settings?: string | NeonContextHandle,
  ): Promise<NeonReaderHandle>;
  export function readerJson(): string;
  export function readerRemoteUrl(): string;
  export function readerIsEmbedded(): boolean;
  export function readerResourceToAsset(
    uri: string,
    output: DestinationAsset,
  ): Promise<number>;
  export function readerPostValidateCawg(): Promise<void>;

  // Signers
  export function localSignerNew(
    signcert: Buffer,
    pkey: Buffer,
    signingAlg: SigningAlg,
    tsaUrl?: string,
    ocspResponses?: Buffer[],
  ): NeonLocalSignerHandle;
  export function localSignerSign(data: Buffer): Buffer;
  export function localSignerAlg(): SigningAlg;
  export function localSignerCerts(): Array<Buffer>;
  export function localSignerReserveSize(): number;
  export function localSignerTimeAuthorityUrl(): string | undefined;

  export function callbackSignerFromConfig(
    config: CallbackSignerConfig,
    callback: (data: Buffer) => Promise<Buffer>,
  ): NeonCallbackSignerHandle;
  export function callbackSignerConfigFromJs(
    config: JsCallbackSignerConfig,
  ): CallbackSignerConfig;
  export function callbackSignerSign(data: Buffer): Promise<Buffer>;
  export function callbackSignerAlg(): SigningAlg;
  export function callbackSignerCerts(): Array<Buffer>;
  export function callbackSignerReserveSize(): number;
  export function callbackSignerTimeAuthorityUrl(): string | undefined;

  // CAWG Identity
  export function identitySignerNew(
    signer: NeonCallbackSignerHandle,
  ): NeonIdentityAssertionSignerHandle;
  export function identitySignerAddIdentityAssertion(
    identityAssertionBuilder: NeonIdentityAssertionBuilderHandle,
  ): void;
  export function identityBuilderForCredentialHolder(
    credentialHolder: NeonCallbackCredentialHolderHandle,
  ): NeonIdentityAssertionBuilderHandle;
  export function identityBuilderAddReferencedAssertions(
    referencedAssertions: Array<string>,
  ): void;
  export function identityBuilderAddRoles(roles: Array<string>): void;
  export function newCallbackCredentialHolder(
    reserveSize: number,
    sigType: string,
    callback: (signerPayload: SignerPayload) => Promise<Buffer>,
  ): NeonCallbackCredentialHolderHandle;
  export function callbackCredentialHolderSignPayload(
    payload: SignerPayload,
  ): Promise<Buffer>;
  export function callbackCredentialHolderReserveSize(): number;
  export function callbackCredentialHolderSigType(): string;

  // Trustmark
  export function trustmarkNew(
    config: TrustmarkConfig,
  ): Promise<NeonTrustmarkHandle>;
  export function trustmarkEncode(
    image: Buffer,
    strength: number,
    watermark?: string,
  ): Promise<Buffer>;
  export function trustmarkDecode(image: Buffer): Promise<string>;
  export function trustmarkRemove(image: Buffer): Promise<Buffer>;

  // Settings API
  export function loadSettings(json: string): void;
  export function loadSettingsToml(toml: string): void;
  export function getSettingsJson(): string;
  export function loadTrustConfig(trustConfigJson: string): void;
  export function loadCawgTrustConfig(trustConfigJson: string): void;
  export function getTrustConfig(): string;
  export function getCawgTrustConfig(): string;
  export function loadVerifyConfig(verifyConfigJson: string): void;
  export function getVerifyConfig(): string;
  export function resetSettings(): void;
}
