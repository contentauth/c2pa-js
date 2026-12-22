/**
 * Copyright 2025 Adobe
 * All Rights Reserved.
 *
 * NOTICE: Adobe permits you to use, modify, and distribute this file in
 * accordance with the terms of the Adobe license agreement accompanying
 * it.
 */

import { test, describe, expect } from 'test/methods.js';
import { ManifestDefinition, Ingredient, Action } from '@contentauth/c2pa-types';
import { getBlobForAsset, createTestSigner } from 'test/utils.js';
import { Context } from '@contentauth/c2pa-utilities';
import { Builder } from './builder.js';
import { Reader } from './reader.js';
import type { CredentialHolder, SignerPayload } from './signer.js';
import { encodeSignerPayload } from './signer.js';

import C_JPG from 'test/assets/C.jpg';
import PirateShip_cloud from 'test/assets/PirateShip_save_credentials_to_cloud.jpg';
import C_with_CAWG_data from 'test/assets/C_with_CAWG_data.jpg';
import SAMPLE1_JXL from 'test/assets/sample1.jxl';

describe('builder', () => {
  describe('creation', () => {
    describe('derive', () => {
      test('preserves working-store resources, effective context and deferred edit intent', async ({ c2pa }) => {
        const project = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'Derive test' }],
          title: 'Edited asset',
          format: 'image/jpeg',
          instance_id: 'derive-test',
          thumbnail: { format: 'image/jpeg', identifier: 'claim-thumbnail.jpg' },
          ingredients: [],
          assertions: []
        }, new Context({ verify: { verifyAfterReading: false, verifyAfterSign: false } }));
        const blob = await getBlobForAsset(C_JPG);
        const component = await getBlobForAsset(C_with_CAWG_data);
        await project.setIntent('edit');
        await project.addResourceFromBlob('claim-thumbnail.jpg', blob);
        await project.addAssertion('org.test.private', { note: 1 });
        const reference = { reference: { uri: 'https://example.com/public' } };
        await project.addAssertion('c2pa.asset-ref', {
          references: [reference, { reference: { uri: 'https://example.com/private' } }]
        });
        const before = await project.getDefinition();
        const derived = await project.derive();

        await derived.removeAssertions('org.test.private');
        await derived.updateAssertion('c2pa.asset-ref', () => ({ references: [reference] }));
        await derived.addIngredientFromBlob({ relationship: 'componentOf' }, component.type, component);
        const [added] = (await derived.getDefinition()).ingredients ?? [];
        expect(added?.active_manifest).toBeDefined();
        expect(added?.validation_results?.activeManifest?.failure ?? []).not.toContainEqual(
          expect.objectContaining({ code: 'signingCredential.untrusted' })
        );

        const signed = await derived.sign(await createTestSigner(), blob.type, blob);
        const reader = await Reader.fromBlob(c2pa, blob.type, new Blob([signed]),
          new Context({ verify: { verifyAfterReading: false } }));
        try {
          const manifest = await reader?.activeManifest();
          if (!reader || !manifest?.thumbnail) throw new Error('Expected a restored thumbnail');
          expect(manifest.title).toBe(before.title);
          expect(manifest.claim_generator_info).toContainEqual(expect.objectContaining({ name: 'Derive test' }));
          expect(manifest.ingredients).toEqual(expect.arrayContaining([
            expect.objectContaining({ relationship: 'parentOf', active_manifest: expect.any(String) }),
            expect.objectContaining({ relationship: 'componentOf', active_manifest: added?.active_manifest })
          ]));
          expect(manifest.assertions?.find((assertion) => assertion.label.startsWith('c2pa.actions'))?.data).toEqual(
            expect.objectContaining({ actions: expect.arrayContaining([expect.objectContaining({ action: 'c2pa.opened' })]) })
          );
          expect(manifest.assertions?.map((assertion) => assertion.label)).not.toContain('org.test.private');
          expect(manifest.assertions).toContainEqual(expect.objectContaining({
            label: 'c2pa.asset-ref', data: { references: [reference] }
          }));
          expect(await reader.resourceToBytes(manifest.thumbnail.identifier)).toEqual(new Uint8Array(await blob.arrayBuffer()));
          expect(await project.getDefinition()).toEqual(before);
        } finally {
          await reader?.free();
          await derived.free();
          await project.free();
        }
      });

      test('preserves remote and no-embed options and leaves the source usable after failure', async ({ c2pa }) => {
        const project = await Builder.new(c2pa, new Context({ verify: { verifyAfterSign: false } }));
        const url = 'https://example.com/derived.c2pa';
        await project.setIntent('edit');
        await project.setRemoteUrl(url);
        await project.setNoEmbed(true);
        await project.addAssertion('org.test.derived', { note: 1 });

        const derived = await project.derive();
        const blob = await getBlobForAsset(C_JPG);
        const { asset, manifest } = await derived.signAndGetManifestBytes(await createTestSigner(), blob.type, blob);
        const decoder = new TextDecoder();
        expect(decoder.decode(asset)).toContain(url);
        expect(decoder.decode(asset)).not.toContain(decoder.decode(manifest));
        await derived.free();
        await project.free();

        const incomplete = await Builder.fromDefinition(c2pa, {
          format: 'image/jpeg',
          instance_id: 'incomplete',
          thumbnail: { format: 'image/jpeg', identifier: 'missing.jpg' }
        });
        const before = await incomplete.getDefinition();
        await expect(incomplete.derive()).rejects.toThrow('ResourceNotFound("missing.jpg")');
        expect(await incomplete.getDefinition()).toEqual(before);
        await incomplete.addResourceFromBlob('missing.jpg', blob);
        await (await incomplete.derive()).free();
        await incomplete.free();
      });
    });

    describe('new', () => {
      test('should create a builder with a default manifest', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        const definition = await builder.getDefinition();
        expect(definition).toEqual({
          assertions: [],
          format: '',
          ingredients: [],
          instance_id: ''
        });
      });

      test('rejects malformed trust anchors without poisoning the worker', async ({
        c2pa
      }) => {
        const invalid = new Context({
          trust: {
            trustAnchors:
              '-----BEGIN CERTIFICATE-----\ninvalid\n-----END CERTIFICATE-----'
          }
        });
        await expect(Builder.new(c2pa, invalid)).rejects.toThrow();

        const builder = await Builder.new(c2pa);

        try {
          expect(await builder.getDefinition()).toBeDefined();
        } finally {
          await builder.free();
        }
      });

      test('does not expose its internal worker/id via enumeration or serialization', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);

        // Native #private fields are not own enumerable properties, so none of these should
        // reveal the underlying WorkerManager/builder id.
        expect(Object.keys(builder)).toEqual([]);
        expect(JSON.stringify(builder)).toEqual('{}');
      });

      test('should apply the given Context', async ({ c2pa }) => {
        const context = new Context({
          verify: {
            verifyTrust: true
          }
        });

        const builder = await Builder.new(c2pa, context);

        const blob = await getBlobForAsset(C_JPG);

        await builder.addIngredientFromBlob({}, blob.type, blob);

        const definition = await builder.getDefinition();

        const ingredientFailureCodes =
          definition.ingredients?.[0].validation_results?.activeManifest?.failure.map(
            (entry) => entry.code
          );

        expect(ingredientFailureCodes).toContain('signingCredential.untrusted');
      });

      test('supports different Contexts for Builders created from the same c2pa instance', async ({
        c2pa
      }) => {
        const trusting = new Context({ verify: { verifyTrust: false } });
        const distrusting = new Context({ verify: { verifyTrust: true } });

        const blobA = await getBlobForAsset(C_JPG);
        const blobB = await getBlobForAsset(C_JPG);

        const builderA = await Builder.new(c2pa, trusting);
        await builderA.addIngredientFromBlob({}, blobA.type, blobA);
        const definitionA = await builderA.getDefinition();

        const builderB = await Builder.new(c2pa, distrusting);
        await builderB.addIngredientFromBlob({}, blobB.type, blobB);
        const definitionB = await builderB.getDefinition();

        const failureCodesA =
          definitionA.ingredients?.[0].validation_results?.activeManifest?.failure.map(
            (entry) => entry.code
          ) ?? [];
        const failureCodesB =
          definitionB.ingredients?.[0].validation_results?.activeManifest?.failure.map(
            (entry) => entry.code
          ) ?? [];

        expect(failureCodesA).not.toContain('signingCredential.untrusted');
        expect(failureCodesB).toContain('signingCredential.untrusted');
      });
    });

    describe('fromDefinition', () => {
      test('should apply the given Context', async ({ c2pa }) => {
        const context = new Context({
          verify: {
            verifyTrust: true
          }
        });

        const builder = await Builder.fromDefinition(c2pa, {}, context);

        const blob = await getBlobForAsset(C_JPG);

        await builder.addIngredientFromBlob({}, blob.type, blob);

        const definition = await builder.getDefinition();

        const ingredientFailureCodes =
          definition.ingredients?.[0].validation_results?.activeManifest?.failure.map(
            (entry) => entry.code
          );

        expect(ingredientFailureCodes).toContain('signingCredential.untrusted');
      });
    });

    describe('manifestDefinition', () => {
      test('should create a builder with the provided manifest definition', async ({
        c2pa
      }) => {
        const manifestDefinition: ManifestDefinition = {
          claim_generator_info: [
            {
              name: 'c2pa-web-test',
              version: '1.0.0'
            }
          ],
          title: 'Test_Manifest',
          format: 'image/jpeg',
          instance_id: '1234',
          assertions: [],
          ingredients: []
        };

        const builder = await Builder.fromDefinition(c2pa, manifestDefinition);

        const manifestDefinitionFromBuilder = await builder.getDefinition();

        expect(manifestDefinitionFromBuilder).toEqual(manifestDefinition);
      });
    });

    describe('fromArchive', () => {
      test('removes exact assertions from a restored archive without editing the live builder', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        const label = 'org.test.private';
        await builder.addAssertion(label, { note: 1 });
        const before = await builder.getDefinition();
        const archive = new Blob([await builder.toArchive()]);

        const restored = await Builder.fromArchive(c2pa, archive);
        try {
          expect((await restored.getDefinition()).assertions?.map((assertion) => assertion.label)).toContain(label);
          await restored.removeAssertions(label);

          const definition = await restored.getDefinition();
          expect(definition.assertions?.map((assertion) => assertion.label)).not.toContain(label);
          expect(await builder.getDefinition()).toEqual(before);
        } finally {
          await restored.free();
          await builder.free();
        }
      });

      test('should apply the given Context', async ({ c2pa }) => {
        const context = new Context({
          verify: {
            verifyTrust: true
          }
        });

        // Build and serialise an archive to restore from.
        const archive = await (await Builder.new(c2pa)).toArchive();

        const builder = await Builder.fromArchive(c2pa, new Blob([archive]), context);

        const blob = await getBlobForAsset(C_JPG);

        await builder.addIngredientFromBlob({}, blob.type, blob);

        const definition = await builder.getDefinition();

        const ingredientFailureCodes =
          definition.ingredients?.[0].validation_results?.activeManifest?.failure.map(
            (entry) => entry.code
          );

        expect(ingredientFailureCodes).toContain('signingCredential.untrusted');
      });

      test('should re-create a builder from an archive', async ({ c2pa }) => {
        const manifestDefinition: ManifestDefinition = {
          claim_generator_info: [
            {
              name: 'c2pa-web-test',
              version: '1.0.0'
            }
          ],
          assertions: [],
          format: '',
          ingredients: [],
          instance_id: ''
        };

        const builder = await Builder.fromDefinition(c2pa, manifestDefinition);

        const archive = await builder.toArchive();

        const builderFromArchive = await Builder.fromArchive(c2pa, 
          new Blob([archive])
        );

        const definitionFromArchivedBuilder =
          await builderFromArchive.getDefinition();

        const manifestDefinitionWithoutAssertions = { ...manifestDefinition };
        delete manifestDefinitionWithoutAssertions.assertions;
        expect(definitionFromArchivedBuilder).toMatchObject(
          manifestDefinitionWithoutAssertions
        );
      });

      test('should re-create a builder from an archive with ingredient from blob', async ({
        c2pa
      }) => {
        const manifestDefinition: ManifestDefinition = {
          claim_generator_info: [
            {
              name: 'c2pa-web-test',
              version: '1.0.0'
            }
          ],
          assertions: [],
          format: '',
          ingredients: [],
          instance_id: ''
        };

        const builder = await Builder.fromDefinition(c2pa, manifestDefinition);

        const blob = await getBlobForAsset(C_JPG);
        const blobType = blob.type;

        const ingredient: Ingredient = {
          title: 'C.jpg',
          format: blobType,
          instance_id: 'ingredient-instance-123'
        };

        await builder.addIngredientFromBlob(ingredient, blobType, blob);

        const archive = await builder.toArchive();

        const builderFromArchive = await Builder.fromArchive(c2pa, 
          new Blob([archive])
        );

        const definitionFromArchivedBuilder =
          await builderFromArchive.getDefinition();

        expect(definitionFromArchivedBuilder.ingredients).toHaveLength(1);
        expect(definitionFromArchivedBuilder.ingredients![0]).toMatchObject({
          title: 'C.jpg',
          format: blobType,
          instance_id: 'ingredient-instance-123'
        });
      });

      test('should create a readable archive', async ({ c2pa }) => {
        const manifestDefinition: ManifestDefinition = {
          claim_generator_info: [
            {
              name: 'c2pa-web-test',
              version: '1.0.0'
            }
          ],
          title: 'Test_Manifest',
          format: 'image/jpeg',
          assertions: [],
          ingredients: [],
          instance_id: ''
        };

        // Create builder with generateC2paArchive enabled
        const builder = await Builder.fromDefinition(c2pa, manifestDefinition);

        const blob = await getBlobForAsset(C_JPG);
        const blobType = blob.type;

        const ingredient: Ingredient = {
          title: 'C.jpg',
          format: blobType,
          instance_id: 'ingredient-instance-123'
        };

        await builder.addIngredientFromBlob(ingredient, blobType, blob);

        // Create C2PA archive from the builder
        const archive = await builder.toArchive();
        expect(archive).toBeDefined();
        expect(archive.byteLength).toBeGreaterThan(0);

        // Configure reader to skip verification for unsigned archive
        const readerContext = new Context({
          verify: {
            verifyAfterReading: false
          }
        });

        // Read the C2PA archive with Reader using application/c2pa format
        const archiveBlob = new Blob([archive]);
        const reader = await Reader.fromBlob(c2pa,
          'application/c2pa',
          archiveBlob,
          readerContext
        );

        expect(reader).not.toBeNull();
        expect(reader).toBeDefined();

        // Verify we can read the manifest from the archive
        const manifestStore = await reader!.manifestStore();
        expect(manifestStore).toBeDefined();
        expect(manifestStore.manifests).toBeDefined();

        const activeManifest = await reader!.activeManifest();

        // Verify the manifest contains our data
        expect(activeManifest.title).toEqual(manifestDefinition.title);
        expect(activeManifest.claim_generator_info).toMatchObject(
          manifestDefinition.claim_generator_info!
        );

        const activeManifestLabel = manifestStore.active_manifest;
        expect(activeManifestLabel).toBeDefined();
      });
    });
  });

  describe('methods', () => {
    describe('addAction', () => {
      test('should add the provided actions', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);

        await builder.addAction({
          action: 'c2pa.opened'
        });

        await builder.addAction({
          action: 'c2pa.edited'
        });

        const definition = await builder.getDefinition();

        expect(definition).toEqual({
          assertions: [
            {
              data: {
                actions: [
                  {
                    action: 'c2pa.opened'
                  },
                  {
                    action: 'c2pa.edited'
                  }
                ]
              },
              label: 'c2pa.actions.v2'
            }
          ],
          format: '',
          ingredients: [],
          instance_id: ''
        });
      });
    });

    describe('addRedaction', () => {
      test('should redact a thumbnail from an ingredient manifest', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(C_with_CAWG_data);

        const originalReader = await Reader.fromBlob(c2pa, 'image/jpeg', blob);
        const parentLabel = await originalReader!.activeLabel();

        const originalManifest = await originalReader!.activeManifest();
        expect(originalManifest.thumbnail).toBeDefined();
        expect(originalManifest.thumbnail).not.toBeNull();

        const thumbnailUri = `self#jumbf=/c2pa/${parentLabel}/c2pa.assertions/c2pa.thumbnail.claim`;

        // createTestSigner() returns placeholder bytes that can't be locally
        // re-verified, so skip the SDK's post-sign verification.
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.new(c2pa, context);
        await builder.setIntent('edit');
        await builder.addRedaction(thumbnailUri, 'c2pa.PII.present');

        const signer = await createTestSigner();
        const signedBytes = await builder.sign(signer, 'image/jpeg', blob);

        const readerSettings = new Context({
          verify: { verifyAfterReading: false }
        });
        const signedReader = await Reader.fromBlob(c2pa,
          'image/jpeg',
          new Blob([signedBytes], { type: 'image/jpeg' }),
          readerSettings
        );

        const manifestStore = await signedReader!.manifestStore();
        const parentManifest = manifestStore.manifests![parentLabel!];
        expect(parentManifest.thumbnail).toBeUndefined();
      });

      test('should redact an assertion from an ingredient manifest', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(C_with_CAWG_data);

        // Read the original image to get its active manifest label
        const originalReader = await Reader.fromBlob(c2pa, 'image/jpeg', blob);
        const parentLabel = await originalReader!.activeLabel();
        expect(parentLabel).toBeDefined();

        // C_with_CAWG_data.jpg has 3 assertions: c2pa.actions.v2, cawg.training-mining, cawg.identity
        const originalStore = await originalReader!.manifestStore();
        const originalLabels = originalStore.manifests![parentLabel!].assertions!.map(
          (a) => a.label
        );
        expect(originalLabels).toContain('cawg.training-mining');

        // Construct JUMBF URI for the assertion to redact
        const redactionUri = `self#jumbf=/c2pa/${parentLabel}/c2pa.assertions/cawg.training-mining`;

        // createTestSigner() returns placeholder bytes that can't be locally
        // re-verified, so skip the SDK's post-sign verification.
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.new(c2pa, context);
        await builder.setIntent('edit');
        await builder.addRedaction(redactionUri, 'c2pa.PII.present');

        const signer = await createTestSigner();
        const signedBytes = await builder.sign(signer, 'image/jpeg', blob);

        const readerSettings = new Context({
          verify: { verifyAfterReading: false }
        });
        const signedReader = await Reader.fromBlob(c2pa,
          'image/jpeg',
          new Blob([signedBytes], { type: 'image/jpeg' }),
          readerSettings
        );
        expect(signedReader).not.toBeNull();

        const activeManifest = await signedReader!.activeManifest();
        expect(activeManifest.ingredients).toHaveLength(1);

        const manifestStore = await signedReader!.manifestStore();
        const parentManifest = manifestStore.manifests![parentLabel!];
        expect(parentManifest).toBeDefined();

        const assertionLabels = parentManifest.assertions!.map((a) => a.label);
        expect(assertionLabels).not.toContain('cawg.training-mining');
        expect(assertionLabels).toContain('c2pa.actions.v2');
        expect(assertionLabels).toContain('cawg.identity');
      });
    });

    describe('addIngredient', () => {
      test('should add the provided ingredient', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);

        const ingredient: Ingredient = {
          title: 'source-image.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-123',
          document_id: 'ingredient-doc-456'
        };

        await builder.addIngredient(ingredient);

        const definition = await builder.getDefinition();

        expect(definition.ingredients).toHaveLength(1);
        expect(definition.ingredients?.[0]).toMatchObject({
          title: 'source-image.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-123',
          document_id: 'ingredient-doc-456'
        });
      });

      test('should add multiple ingredients', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);

        const ingredient1: Ingredient = {
          title: 'source-image-1.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-1'
        };

        const ingredient2: Ingredient = {
          title: 'source-image-2.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-2'
        };

        await builder.addIngredient(ingredient1);
        await builder.addIngredient(ingredient2);

        const definition = await builder.getDefinition();

        expect(definition.ingredients).toHaveLength(2);
        expect(definition.ingredients?.[0]).toMatchObject({
          title: 'source-image-1.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-1'
        });
        expect(definition.ingredients?.[1]).toMatchObject({
          title: 'source-image-2.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-2'
        });
      });

      test('should add ingredient from blob and archive for cloud-only file', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(PirateShip_cloud);

        const builder = await Builder.new(c2pa);

        const ingredient: Ingredient = {
          relationship: 'parentOf',
          title: 'PirateShip_cloud',
          format: blob.type
        };

        // addIngredientFromBlob can fetch remote manifests,
        await builder.addIngredientFromBlob(ingredient, blob.type, blob);

        // Verify the remote manifest was fetched: the ingredient should have
        // both activeManifest and validationResults present.
        const definition = await builder.getDefinition();
        expect(definition.ingredients).toHaveLength(1);
        const addedIngredient = definition.ingredients![0];
        expect(addedIngredient.active_manifest).toBeDefined();
        expect(addedIngredient.validation_results).toBeDefined();
      });

      test('should add ingredient with custom metadata', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);

        const ingredient: Ingredient = {
          title: 'source-image.jpg',
          format: 'image/jpeg',
          instance_id: 'ingredient-instance-123',
          document_id: 'ingredient-doc-456',
          metadata: {
            customString: 'my custom value',
            customNumber: 42,
            customBool: true,
            customObject: {
              nested: 'value',
              count: 123
            },
            customArray: ['item1', 'item2', 'item3']
          }
        };

        await builder.addIngredient(ingredient);

        const definition = await builder.getDefinition();

        expect(definition.ingredients).toHaveLength(1);
        expect(definition.ingredients?.[0]).toMatchObject(ingredient);
      });
    });

    describe('filterActions', () => {
      test('invokes the predicate for each action and honors its return', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });
        await builder.addAction({ action: 'c2pa.edited' });
        await builder.addAction({ action: 'c2pa.color_adjustments' });

        const seen: string[] = [];
        await builder.filterActions((action) => {
          seen.push(action.action);
          return action.action !== 'c2pa.color_adjustments';
        });

        // The binding enumerated every action and passed it to the predicate.
        expect(seen).toEqual([
          'c2pa.created',
          'c2pa.edited',
          'c2pa.color_adjustments'
        ]);

        // The predicate's return value decided what survives.
        const definition = await builder.getDefinition();
        const actionsAssertion = definition.assertions?.find((a) =>
          a.label.startsWith('c2pa.actions')
        );
        const names = (
          actionsAssertion?.data as { actions: { action: string }[] }
        ).actions.map((a) => a.action);
        expect(names).toContain('c2pa.created');
        expect(names).toContain('c2pa.edited');
        expect(names).not.toContain('c2pa.color_adjustments');
      });

      // Regression guard for the JS to Rust ordering coupling documented on
      // getActionsFromDefinition: with more than one c2pa.actions assertion, the flat order the
      // predicate sees and the indices derived from it must line up with the order c2pa-rs
      // Builder::filter_actions iterates.
      test('preserves flat order across multiple actions assertions', async ({
        c2pa
      }) => {
        // Two c2pa.actions assertions, a created-list plus a second list. This state can't be built
        // with addAction, which appends to one, so seed it via fromDefinition.
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'multi-actions-1',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions',
              data: {
                actions: [
                  {
                    action: 'c2pa.opened',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  },
                  { action: 'c2pa.edited' }
                ]
              }
            },
            {
              label: 'c2pa.actions.v2',
              data: {
                actions: [
                  { action: 'c2pa.color_adjustments' },
                  { action: 'c2pa.resized' }
                ]
              }
            }
          ]
        } as unknown as ManifestDefinition);

        const seen: string[] = [];
        // Drop only c2pa.color_adjustments. Index 2 in the flat order: it lives in the second
        // assertion. Correct index alignment is what proves the JS order matches Rust's.
        await builder.filterActions((action) => {
          seen.push(action.action);
          return action.action !== 'c2pa.color_adjustments';
        });

        // The predicate saw both assertions' actions concatenated in assertion order.
        expect(seen).toEqual([
          'c2pa.opened',
          'c2pa.edited',
          'c2pa.color_adjustments',
          'c2pa.resized'
        ]);

        // c2pa.color_adjustments, from the second assertion, is gone; everything else, including
        // c2pa.resized which follows it in the same assertion, survives. A mismatch between the
        // JS flatten and the Rust iteration would have removed a different action.
        const definition = await builder.getDefinition();
        const remaining = (definition.assertions ?? [])
          .filter((a) => a.label.startsWith('c2pa.actions'))
          .flatMap(
            (a) => (a.data as { actions: { action: string }[] }).actions
          )
          .map((a) => a.action);
        expect(remaining).toEqual([
          'c2pa.opened',
          'c2pa.edited',
          'c2pa.resized'
        ]);
      });

      test('surfaces an error thrown by the predicate', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });
        await builder.addAction({ action: 'c2pa.edited' });

        await expect(
          builder.filterActions(() => {
            throw new Error('boom from predicate');
          })
        ).rejects.toThrow('boom from predicate');
      });
    });

    test('removes exact assertion labels and signs with the remaining references and resources', async ({
      c2pa
    }) => {
      const builder = await Builder.fromDefinition(
        c2pa,
        {
          claim_generator_info: [{ name: 'c2pa-web-test' }],
          format: 'image/jpeg',
          instance_id: 'removed-assertions',
          title: 'Edited asset',
          thumbnail: { format: 'image/jpeg', identifier: 'claim-thumbnail.jpg' },
          ingredients: [],
          assertions: []
        },
        new Context({ verify: { verifyAfterSign: false } })
      );
      const blob = await getBlobForAsset(C_JPG);
      await builder.setIntent('edit');
      await builder.addIngredientFromBlob({ relationship: 'parentOf' }, blob.type, blob);
      await builder.addResourceFromBlob('claim-thumbnail.jpg', blob);

      const label = 'org.test.private';
      const publicReference = { reference: { uri: 'https://example.com/public' } };
      const privateReference = { reference: { uri: 'https://example.com/private' } };
      await builder.addAssertion(label, { note: 1 });
      await builder.addAssertion(`${label}.other`, { note: 2 });
      await builder.addAssertion(label, { note: 3 });
      await builder.addAssertion('c2pa.asset-ref', { references: [publicReference, privateReference] });
      const before = await builder.getDefinition();

      await builder.removeAssertions('org.test.missing');
      await expect(Reflect.apply(builder.removeAssertions, builder, [null])).rejects.toThrow();
      expect(await builder.getDefinition()).toEqual(before);
      await builder.removeAssertions(label);
      expect(await builder.getDefinition()).toEqual({
        ...before,
        assertions: before.assertions?.filter((assertion) => assertion.label !== label)
      });
      await builder.updateAssertion('c2pa.asset-ref', () => ({ references: [publicReference] }));

      const signer = await createTestSigner();
      const signed = await builder.sign(signer, 'image/jpeg', blob);
      const reader = await Reader.fromBlob(
        c2pa,
        'image/jpeg',
        new Blob([signed], { type: 'image/jpeg' }),
        new Context({ verify: { verifyAfterReading: false } })
      );
      try {
        if (!reader) {
          throw new Error('Expected a signed manifest');
        }
        const manifest = await reader.activeManifest();
        expect(manifest.assertions?.map((assertion) => assertion.label)).not.toContain(label);
        expect(manifest.assertions).toEqual(expect.arrayContaining([
          expect.objectContaining({ label: `${label}.other` }),
          expect.objectContaining({ label: 'c2pa.asset-ref', data: { references: [publicReference] } })
        ]));
        expect(manifest.assertions?.find((assertion) => assertion.label.startsWith('c2pa.actions'))?.data).toEqual(
          expect.objectContaining({ actions: expect.arrayContaining([expect.objectContaining({ action: 'c2pa.opened' })]) })
        );
        expect(manifest.ingredients).toEqual(expect.arrayContaining([
          expect.objectContaining({ relationship: 'parentOf', active_manifest: expect.any(String) })
        ]));
        if (!manifest.thumbnail) {
          throw new Error('Expected a claim thumbnail');
        }
        expect(await reader.resourceToBytes(manifest.thumbnail.identifier)).toEqual(
          new Uint8Array(await blob.arrayBuffer())
        );
      } finally {
        await reader?.free();
        await builder.free();
      }
    });

    describe('updateAssertion', () => {
      test('updates each exact label match without changing its metadata or order', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          format: 'image/jpeg',
          instance_id: 'update-assertion',
          ingredients: [],
          assertions: [
            { label: 'org.test.note', data: { value: 1 }, kind: 'Cbor' },
            { label: 'org.test.note.extra', data: { value: 9 } },
            { label: 'org.test.note', data: { value: 2 }, kind: 'Cbor' }
          ]
        } as ManifestDefinition);
        const seen: number[] = [];

        await builder.updateAssertion('org.test.note', (data) => {
          const value = (data as { value: number }).value;
          seen.push(value);
          return { value: value + 10 };
        });

        expect(seen).toEqual([1, 2]);
        expect((await builder.getDefinition()).assertions).toEqual([
          { label: 'org.test.note', data: { value: 11 }, kind: 'Cbor' },
          { label: 'org.test.note.extra', data: { value: 9 } },
          { label: 'org.test.note', data: { value: 12 }, kind: 'Cbor' }
        ]);
      });

      test('leaves the builder unchanged if a later transform throws', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAssertion('org.test.note', { value: 1 });
        await builder.addAssertion('org.test.note', { value: 2 });
        const before = await builder.getDefinition();

        await expect(
          builder.updateAssertion('org.test.note', (data) => {
            if ((data as { value: number }).value === 2) {
              throw new Error('transform failed');
            }
            return { value: 10 };
          })
        ).rejects.toThrow('transform failed');
        expect(await builder.getDefinition()).toEqual(before);

        await expect(
          builder.updateAssertion('org.test.note', (data) =>
            (data as { value: number }).value === 2
              ? () => undefined
              : { value: 10 }
          )
        ).rejects.toThrow();
        expect(await builder.getDefinition()).toEqual(before);
      });

      test('does not invoke the callback for a missing label', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        let calls = 0;
        await builder.updateAssertion('org.test.missing', () => {
          calls++;
          return {};
        });
        expect(calls).toBe(0);
        expect((await builder.getDefinition()).assertions).toEqual([]);
      });

      test('skips null and undefined results while applying other updates', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          format: 'image/jpeg',
          instance_id: 'skip-update',
          ingredients: [],
          assertions: [
            { label: 'org.test.note', data: { value: 1 }, kind: 'Json' },
            { label: 'org.test.note', data: { value: 2 }, kind: 'Json' },
            { label: 'org.test.note', data: { value: 3 }, kind: 'Json' }
          ]
        } as ManifestDefinition);
        await builder.updateAssertion('org.test.note', (data) => {
          const value = (data as { value: number }).value;
          return value === 1 ? null : value === 2 ? undefined : { value: 33 };
        });
        expect(
          (await builder.getDefinition()).assertions?.map((a) => a.data)
        ).toEqual([{ value: 1 }, { value: 2 }, { value: 33 }]);
      });

      test('preserves JSON and CBOR kinds when signing updated assertions', async ({
        c2pa
      }) => {
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.fromDefinition(
          c2pa,
          {
            format: 'image/jpeg',
            instance_id: 'signed-updates',
            ingredients: [],
            assertions: [
              { label: 'org.test.json', data: { value: 1 }, kind: 'Json' },
              { label: 'org.test.cbor', data: { value: 2 }, kind: 'Cbor' }
            ]
          } as ManifestDefinition,
          context
        );
        await builder.updateAssertion('org.test.json', () => ({ value: 11 }));
        await builder.updateAssertion('org.test.cbor', () => ({ value: 22 }));
        expect((await builder.getDefinition()).assertions).toEqual([
          { label: 'org.test.json', data: { value: 11 }, kind: 'Json' },
          { label: 'org.test.cbor', data: { value: 22 }, kind: 'Cbor' }
        ]);

        const blob = await getBlobForAsset(C_JPG);
        const signer = await createTestSigner();
        const signedBytes = await builder.sign(signer, 'image/jpeg', blob);
        const reader = await Reader.fromBlob(
          c2pa,
          'image/jpeg',
          new Blob([signedBytes], { type: 'image/jpeg' }),
          new Context({ verify: { verifyAfterReading: false } })
        );
        expect(reader).not.toBeNull();
        const assertions = (await reader!.activeManifest()).assertions;
        expect(assertions).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              label: 'org.test.json',
              data: { value: 11 }
            }),
            expect.objectContaining({
              label: 'org.test.cbor',
              data: { value: 22 }
            })
          ])
        );
      });
    });

    describe('updateActions', () => {
      test('patches a parameter on an existing action, preserving every actions assertion', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-1',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions',
              data: {
                actions: [
                  {
                    action: 'c2pa.created',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  }
                ]
              }
            },
            {
              label: 'c2pa.actions.v2',
              data: {
                actions: [{ action: 'c2pa.edited' }]
              }
            }
          ]
        } as unknown as ManifestDefinition);

        const seen: string[][] = [];
        await builder.updateActions((actions) => {
          // The transform runs once per actions assertion.
          seen.push(actions.map((a) => a.action as string));
          return actions.map((action) =>
            action.action === 'c2pa.created'
              ? {
                  ...action,
                  parameters: { ...action.parameters, patchMe: 'patch-test' }
                }
              : action
          );
        });
        expect(seen).toEqual([['c2pa.created'], ['c2pa.edited']]);

        const definition = await builder.getDefinition();
        const actionsAssertions = (definition.assertions ?? []).filter((a) =>
          a.label.startsWith('c2pa.actions')
        );
        // Both source assertions survive, each rewritten in place, under their original labels.
        expect(actionsAssertions).toHaveLength(2);
        expect(actionsAssertions.map((a) => a.label)).toEqual([
          'c2pa.actions',
          'c2pa.actions.v2'
        ]);

        const first = (actionsAssertions[0].data as { actions: Action[] })
          .actions;
        expect(first.map((a) => a.action)).toEqual(['c2pa.created']);
        expect(
          (first[0].parameters as { patchMe?: string } | undefined)?.patchMe
        ).toBe('patch-test');

        // The second assertion is untouched.
        const second = (actionsAssertions[1].data as { actions: Action[] })
          .actions;
        expect(second.map((a) => a.action)).toEqual(['c2pa.edited']);
      });

      test('adds a new parameter alongside the existing ones', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-added',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions',
              data: {
                actions: [
                  {
                    action: 'c2pa.created',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  }
                ]
              }
            },
            {
              label: 'c2pa.actions.v2',
              data: {
                actions: [
                  {
                    action: 'c2pa.edited',
                    parameters: { existingValue: 'kept' }
                  }
                ]
              }
            }
          ]
        } as unknown as ManifestDefinition);

        await builder.updateActions((actions) =>
          actions.map((action) =>
            action.action === 'c2pa.edited'
              ? {
                  ...action,
                  parameters: {
                    ...action.parameters,
                    addedValue: 'added-value'
                  }
                }
              : action
          )
        );

        const definition = await builder.getDefinition();
        const actionsAssertions = (definition.assertions ?? []).filter((a) =>
          a.label.startsWith('c2pa.actions')
        );
        expect(actionsAssertions.map((a) => a.label)).toEqual([
          'c2pa.actions',
          'c2pa.actions.v2'
        ]);

        // The added key lands in the second assertion, next to the seeded one.
        const edited = (actionsAssertions[1].data as { actions: Action[] })
          .actions[0];
        const parameters = edited.parameters as {
          existingValue?: string;
          addedValue?: string;
        };
        expect(parameters.addedValue).toBe('added-value');
        expect(parameters.existingValue).toBe('kept');

        // The first assertion is untouched.
        const created = (actionsAssertions[0].data as { actions: Action[] })
          .actions[0];
        expect(created.action).toBe('c2pa.created');
        expect(
          (created.parameters as { addedValue?: string } | undefined)
            ?.addedValue
        ).toBeUndefined();
      });

      test('is no-op when there is no actions assertion', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-none',
          ingredients: [],
          assertions: []
        } as unknown as ManifestDefinition);

        let calls = 0;
        await builder.updateActions((actions) => {
          calls += 1;
          return [...actions, { action: 'c2pa.created' } as Action];
        });

        expect(calls).toBe(0);
        const definition = await builder.getDefinition();
        expect(
          (definition.assertions ?? []).filter((a) =>
            a.label.startsWith('c2pa.actions')
          )
        ).toHaveLength(0);
      });

      test('drops an assertion whose transform returns an empty list', async ({
        c2pa
      }) => {
        // (this means there could be no actions, so in non-test code, something after such a call
        // should make sure the manifest is still valid and inception actions are here as needed!)
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-empty',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions',
              data: {
                actions: [
                  {
                    action: 'c2pa.created',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  }
                ]
              }
            },
            {
              label: 'c2pa.actions.v2',
              data: { actions: [{ action: 'c2pa.edited' }] }
            }
          ]
        } as unknown as ManifestDefinition);

        // Empty out the gathered assertion only.
        await builder.updateActions((actions) =>
          actions.some((a) => a.action === 'c2pa.edited') ? [] : actions
        );

        const definition = await builder.getDefinition();
        const actionsAssertions = (definition.assertions ?? []).filter((a) =>
          a.label.startsWith('c2pa.actions')
        );
        expect(actionsAssertions).toHaveLength(1);
        expect(actionsAssertions[0].label).toBe('c2pa.actions');
        expect(
          (actionsAssertions[0].data as { actions: Action[] }).actions.map(
            (a) => a.action
          )
        ).toEqual(['c2pa.created']);
      });

      test('preserves per-assertion metadata across a round trip', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-metadata',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions.v2',
              data: {
                actions: [
                  {
                    action: 'c2pa.created',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  }
                ],
                allActionsIncluded: false,
                softwareAgents: [{ name: 'test-agent', version: '9.9.9' }]
              }
            }
          ]
        } as unknown as ManifestDefinition);

        // Identity transform: nothing about the assertion should change.
        await builder.updateActions((actions) => actions);

        const definition = await builder.getDefinition();
        const actionsAssertions = (definition.assertions ?? []).filter((a) =>
          a.label.startsWith('c2pa.actions')
        );
        expect(actionsAssertions).toHaveLength(1);
        expect(actionsAssertions[0].label).toBe('c2pa.actions.v2');

        const data = actionsAssertions[0].data as {
          actions: Action[];
          allActionsIncluded?: boolean;
          softwareAgents?: { name: string; version: string }[];
        };
        expect(data.actions.map((a) => a.action)).toEqual(['c2pa.created']);
        expect(data.allActionsIncluded).toBe(false);
        expect(data.softwareAgents).toEqual([
          { name: 'test-agent', version: '9.9.9' }
        ]);
      });

      test('preserves action order when transform patches in place', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });
        await builder.addAction({ action: 'c2pa.color_adjustments' });
        await builder.addAction({ action: 'c2pa.edited' });
        await builder.addAction({ action: 'c2pa.resized' });

        // Patch one entry in the middle; the transform never reorders.
        await builder.updateActions((actions) =>
          actions.map((action) =>
            action.action === 'c2pa.edited'
              ? { ...action, parameters: { note: 'patched' } }
              : action
          )
        );

        const definition = await builder.getDefinition();
        const actionsAssertion = definition.assertions?.find((a) =>
          a.label.startsWith('c2pa.actions')
        );
        const names = (
          actionsAssertion?.data as { actions: { action: string }[] }
        ).actions.map((a) => a.action);
        expect(names).toEqual([
          'c2pa.created',
          'c2pa.color_adjustments',
          'c2pa.edited',
          'c2pa.resized'
        ]);
      });

      test('surfaces an error thrown by transform', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });

        await expect(
          builder.updateActions(() => {
            throw new Error('boom from transform');
          })
        ).rejects.toThrow('boom from transform');
      });

      test('preserves allActionsIncluded/softwareAgents/templates/metadata not seen by transform', async ({
        c2pa
      }) => {
        const builder = await Builder.fromDefinition(c2pa, {
          claim_generator_info: [{ name: 'c2pa-web-test', version: '1.0.0' }],
          format: 'image/jpeg',
          instance_id: 'update-actions-2',
          ingredients: [],
          assertions: [
            {
              label: 'c2pa.actions',
              data: {
                actions: [
                  {
                    action: 'c2pa.created',
                    digitalSourceType:
                      'http://c2pa.org/digitalsourcetype/empty'
                  }
                ],
                allActionsIncluded: true,
                softwareAgents: [
                  { name: 'c2pa-web-test', version: '1.0.0' }
                ],
                templates: [{ action: 'c2pa.edited' }],
                metadata: { dataSource: { type: 'humanEdits' } }
              }
            }
          ]
        } as unknown as ManifestDefinition);

        // transform only ever sees/returns the flattened actions list, never the sibling fields.
        await builder.updateActions((actions) => actions);

        const definition = await builder.getDefinition();
        const actionsAssertions = (definition.assertions ?? []).filter((a) =>
          a.label.startsWith('c2pa.actions')
        );
        expect(actionsAssertions).toHaveLength(1);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = actionsAssertions[0].data as any;
        expect(data.allActionsIncluded).toBe(true);
        expect(data.softwareAgents).toEqual([
          { name: 'c2pa-web-test', version: '1.0.0' }
        ]);
        expect(data.templates).toEqual([{ action: 'c2pa.edited' }]);
        expect(data.metadata).toEqual({
          dataSource: { type: 'humanEdits' }
        });
      });
    });

    describe('filterIngredients', () => {
      test('invokes the predicate and prunes ingredients it does not rescue', async ({
        c2pa
      }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });
        await builder.addIngredient({
          title: 'orphan',
          format: 'image/jpeg',
          instance_id: 'orphan-1',
          relationship: 'componentOf'
        });

        const seen: (string | null | undefined)[] = [];
        // Rescue nothing, so the orphan should be pruned.
        await builder.filterIngredients((ingredient) => {
          seen.push(ingredient.title);
          return false;
        });

        // The binding passed the ingredient to the predicate.
        expect(seen).toEqual(['orphan']);

        const definition = await builder.getDefinition();
        expect(definition.ingredients ?? []).toHaveLength(0);
      });

      test('surfaces an error thrown by the predicate', async ({ c2pa }) => {
        const builder = await Builder.new(c2pa);
        await builder.addAction({ action: 'c2pa.created' });
        await builder.addIngredient({
          title: 'orphan',
          format: 'image/jpeg',
          relationship: 'componentOf'
        });

        await expect(
          builder.filterIngredients(() => {
            throw new Error('ingredient boom');
          })
        ).rejects.toThrow('ingredient boom');
      });
    });

    test('rejects v1 signing and can then sign a v2 claim on the same worker', async ({
      c2pa
    }) => {
      const builder = await Builder.new(
        c2pa,
        new Context({ verify: { verifyAfterSign: false } })
      );
      const blob = await getBlobForAsset(C_JPG);
      const signer = await createTestSigner();

      try {
        await builder.updateManifestProperty('claim_version', 1);
        await expect(builder.sign(signer, blob.type, blob)).rejects.toThrow(
          'signing C2PA v1 claims was removed in 0.93.0'
        );

        await builder.updateManifestProperty('claim_version', 2);
        const signed = await builder.sign(signer, blob.type, blob);
        const reader = await Reader.fromBlob(
          c2pa,
          blob.type,
          new Blob([signed]),
          new Context({ verify: { verifyAfterReading: false } })
        );

        try {
          expect((await reader?.activeManifest())?.claim_version).toBe(2);
        } finally {
          await reader?.free();
        }
      } finally {
        await builder.free();
      }
    });

    describe('sign JXL file, then read it back', () => {
      test('should sign a jxl asset and read back the signed result', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(SAMPLE1_JXL);

        const jxlMimetype = 'image/jxl';

        // createTestSigner() returns placeholder bytes that can't be locally
        // re-verified, so skip the SDK's post-sign verification.
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.new(c2pa, context);
        const label = 'urn:c2pa:00000000-0000-4000-8000-000000000000';
        await builder.updateManifestProperty('label', label);
        const signer = await createTestSigner();
        const signedBytes = await builder.sign(signer, jxlMimetype, blob);

        expect(signedBytes).toBeDefined();
        expect(signedBytes.byteLength).toBeGreaterThan(0);

        const readerSettings = new Context({
          verify: { verifyAfterReading: false }
        });
        const reader = await Reader.fromBlob(c2pa,
          jxlMimetype,
          new Blob([signedBytes], { type: jxlMimetype }),
          readerSettings
        );

        expect(reader).not.toBeNull();
        expect(await reader!.activeLabel()).toBe(label);

        const manifestStore = await reader!.manifestStore();
        expect(manifestStore).toBeDefined();
        expect(manifestStore.manifests).toBeDefined();
        expect(manifestStore.active_manifest).toBeDefined();
      });
    });

    describe('sign with a CAWG identity assertion', () => {
      test('invokes the credential holder sign with the expected SignerPayload shape, signs successfully, and embeds a cawg.identity assertion', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(SAMPLE1_JXL);
        const jxlMimetype = 'image/jxl';

        // createTestSigner() returns placeholder bytes that can't be locally
        // re-verified, so skip the SDK's post-sign verification.
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.new(c2pa, context);
        const signer = await createTestSigner();

        const FIXED_SIGNATURE = new Uint8Array(64).fill(7);
        const receivedPayloads: SignerPayload[] = [];

        const credentialHolder: CredentialHolder = {
          sigType: 'cawg.test-signature',
          reserveSize: 10000,
          sign: async (payload) => {
            receivedPayloads.push(payload);
            // The signing worker is awaiting this callback. Encoding must
            // still complete on that same worker through nested RPC.
            const [bytes, repeated] = await Promise.all([
              encodeSignerPayload(c2pa, payload),
              encodeSignerPayload(c2pa, payload)
            ]);
            expect(bytes.byteLength).toBeGreaterThan(0);
            expect(repeated).toEqual(bytes);
            expect(
              payload.referencedAssertions[0].hash.byteLength
            ).toBeGreaterThan(0);
            return FIXED_SIGNATURE;
          }
        };

        const signedBytes = await builder.sign(signer, jxlMimetype, blob, {
          identityAssertions: [{ credentialHolder }]
        });

        expect(signedBytes).toBeDefined();
        expect(signedBytes.byteLength).toBeGreaterThan(0);

        // The credential holder's `sign` should have been invoked exactly
        // once, with a SignerPayload of the expected (camelCase) shape.
        expect(receivedPayloads).toHaveLength(1);
        const [payload] = receivedPayloads;
        expect(payload.sigType).toBe('cawg.test-signature');
        expect(payload.roles).toEqual([]);
        expect(Array.isArray(payload.referencedAssertions)).toBe(true);
        expect(payload.referencedAssertions.length).toBeGreaterThan(0);
        for (const referencedAssertion of payload.referencedAssertions) {
          expect(typeof referencedAssertion.url).toBe('string');
          expect(referencedAssertion.hash).toBeInstanceOf(Uint8Array);
        }

        // Read the signed asset back and confirm a cawg.identity assertion
        // was embedded in the manifest.
        const readerSettings = new Context({
          verify: { verifyAfterReading: false }
        });
        const reader = await Reader.fromBlob(
          c2pa,
          jxlMimetype,
          new Blob([signedBytes], { type: jxlMimetype }),
          readerSettings
        );

        expect(reader).not.toBeNull();

        const activeLabel = await reader!.activeLabel();
        const manifestStore = await reader!.manifestStore();
        const activeManifest = manifestStore.manifests![activeLabel!];
        const assertionLabels = activeManifest.assertions!.map(
          (a) => a.label
        );

        expect(assertionLabels).toContain('cawg.identity');
      });

      test('rejects a reserveSize too small for the id assertion (does not poison the worker)', async ({
        c2pa
      }) => {
        const blob = await getBlobForAsset(SAMPLE1_JXL);
        const jxlMimetype = 'image/jxl';

        // createTestSigner() returns placeholder bytes that can't be locally
        // re-verified, so skip the SDK's post-sign verification.
        const context = new Context({ verify: { verifyAfterSign: false } });
        const builder = await Builder.new(c2pa, context);
        const signer = await createTestSigner();

        const credentialHolder: CredentialHolder = {
          sigType: 'cawg.test-signature',
          reserveSize: 240,
          sign: async () => new Uint8Array(64).fill(7)
        };

        await expect(
          builder.sign(signer, jxlMimetype, blob, {
            identityAssertions: [{ credentialHolder }]
          })
        ).rejects.toThrow(/reserveSize/i);

        // The worker should still work.
        const recoveryBuilder = await Builder.new(c2pa, context);
        const recoverySigner = await createTestSigner();
        const recoveryHolder: CredentialHolder = {
          sigType: 'cawg.test-signature',
          reserveSize: 10000,
          sign: async () => new Uint8Array(64).fill(7)
        };

        const signedBytes = await recoveryBuilder.sign(
          recoverySigner,
          jxlMimetype,
          await getBlobForAsset(SAMPLE1_JXL),
          { identityAssertions: [{ credentialHolder: recoveryHolder }] }
        );

        expect(signedBytes.byteLength).toBeGreaterThan(0);
      });
    });
  });

  describe('Context-only API', () => {
    test('keeps contexts independent on the same worker', async ({ c2pa }) => {
      const blob = await getBlobForAsset(C_JPG);
      for (const verifyTrust of [true, false]) {
        const builder = await Builder.new(
          c2pa,
          new Context({ verify: { verifyTrust } })
        );
        try {
          await builder.addIngredientFromBlob({}, blob.type, blob);
          const definition = await builder.getDefinition();
          const codes =
            definition.ingredients?.[0].validation_results?.activeManifest?.failure.map(
              (entry) => entry.code
            ) ?? [];
          expect(codes.includes('signingCredential.untrusted')).toBe(
            verifyTrust
          );
        } finally {
          await builder.free();
        }
      }
    });
  });
});
