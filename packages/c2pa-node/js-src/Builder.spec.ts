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

/* eslint-disable @typescript-eslint/no-non-null-assertion */

import type { Manifest, ResourceRef } from "@contentauth/c2pa-types";
import { Context } from "@contentauth/c2pa-utilities";
import fs from "fs-extra";
import path from "path";
import * as crypto from "crypto";
import { vi } from "vitest";
import http from "http";
import type { AddressInfo } from "net";
import { decode, Tag } from "cbor2";

import { getNeonBinary } from "./binary.js";
import type {
  BuilderInterface,
  JsCallbackSignerConfig,
  DestinationBufferAsset,
  SourceBufferAsset,
  FileAsset,
} from "./types.d.ts";
import { isActionsAssertion } from "./assertions.js";
import { CallbackSigner, LocalSigner } from "./Signer.js";
import { Reader } from "./Reader.js";
import { Builder } from "./Builder.js";

const tempDir = path.join(__dirname, "tmp");

class TestSigner {
  private privateKey: crypto.KeyObject;

  constructor(privateKey: Buffer) {
    this.privateKey = crypto.createPrivateKey({
      key: privateKey,
      format: "pem",
    });
  }

  sign = async (bytes: Buffer): Promise<Buffer> => {
    const sign = crypto.createSign("SHA256");
    sign.update(bytes);
    sign.end();
    const signature = sign.sign(this.privateKey);
    return signature;
  };
}

// The COSE_Sign1 of the active manifest's claim signature: the content of the last
// `c2pa.signature` JUMBF box in the manifest store.
function claimSignature(manifest: Buffer): Buffer {
  const signatures: Buffer[] = [];
  const walk = (bytes: Buffer, label?: string) => {
    let offset = 0;
    let boxLabel = label;
    while (offset + 8 <= bytes.length) {
      const size = bytes.readUInt32BE(offset);
      const type = bytes.toString("latin1", offset + 4, offset + 8);
      const body = bytes.subarray(offset + 8, offset + size);
      if (type === "jumb") walk(body);
      else if (type === "jumd") {
        // UUID (16 bytes), toggles (1 byte), then a null-terminated label.
        const end = body.indexOf(0, 17);
        boxLabel = body.toString("utf8", 17, end);
      } else if (type === "cbor" && boxLabel === "c2pa.signature")
        signatures.push(body);
      offset += size;
    }
  };
  walk(manifest);
  expect(signatures.length).toBeGreaterThan(0);
  return signatures[signatures.length - 1]!;
}

function unprotectedHeader(manifest: Buffer): Map<unknown, unknown> {
  const sign1 = decode(claimSignature(manifest), { preferMap: true }) as Tag;
  expect(sign1.tag).toBe(18);
  return (sign1.contents as unknown[])[1] as Map<unknown, unknown>;
}

function stapledOcspVals(manifest: Buffer): Buffer[] {
  const rVals = unprotectedHeader(manifest).get("rVals") as Map<
    unknown,
    unknown
  >;
  return (rVals.get("ocspVals") as Uint8Array[]).map((v) => Buffer.from(v));
}

describe("TestSigner", () => {
  it("should sign data", async () => {
    const signer = new TestSigner(
      await fs.readFile("./tests/fixtures/certs/es256.pem"),
    );
    const bytes = Buffer.from("Hello, World!");
    const signature = await signer.sign(bytes);
    expect(signature.length).toBeGreaterThan(0);
  });
});

describe("Builder", () => {
  const parent_json = `{
            "title": "c2pa-bindings Test",
            "format": "image/jpeg",
            "instance_id": "12345",
            "relationship": "parentOf"
            }`;

  const thumbnail_ref: ResourceRef = {
    format: "ingredient/jpeg",
    identifier: "5678",
  };

  const manifestDefinition: Manifest = {
    vendor: "test",
    claim_generator: "test-generator",
    claim_generator_info: [
      {
        name: "c2pa_test",
        version: "1.0.0",
      },
    ],
    title: "Test_Manifest",
    format: "image/jpeg",
    instance_id: "1234",
    thumbnail: {
      format: "image/jpeg",
      identifier: "thumbnail.jpg",
    },
    ingredients: [
      {
        title: "Test",
        format: "image/jpeg",
        instance_id: "12345",
        relationship: "componentOf",
        thumbnail: { format: "image/jpeg", identifier: "ingredient-thumb.jpg" },
        resources: { resources: {} },
      },
    ],
    assertions: [
      {
        label: "org.test.assertion",
        data: {},
      },
    ],
    resources: { resources: {} },
  };

  let testAssertion: string;
  let testThumbnail: Buffer;
  let source: SourceBufferAsset;
  let publicKey: Buffer;
  let privateKey: Buffer;

  beforeAll(async () => {
    await fs.ensureDir(tempDir);
    // Read all test files once
    source = {
      buffer: await fs.readFile("./tests/fixtures/CA.jpg"),
      mimeType: "image/jpeg",
    };
    testThumbnail = await fs.readFile("./tests/fixtures/thumbnail.jpg");
    publicKey = await fs.readFile("./tests/fixtures/certs/es256.pub");
    privateKey = await fs.readFile("./tests/fixtures/certs/es256.pem");
    testAssertion = JSON.stringify({ answer: 42 });
  });

  afterAll(async () => {
    await fs.remove(tempDir);
  });

  it("should build a manifest store", async () => {
    const test_definition: Manifest = {
      claim_generator: "test-generator",
      claim_generator_info: [
        {
          name: "c2pa-js tests",
          version: "1.0.0",
        },
      ],
      format: "image/tiff",
      instance_id: "1234",
      title: "builder-test-manifest",
      vendor: "test",
      thumbnail: thumbnail_ref,
      label: "ABCDE",
      ingredients: [],
      assertions: [],
      resources: { resources: {} },
    };
    const builder = await Builder.withJsonAsync(test_definition);
    await builder.addIngredient(parent_json, source);
    builder.addAssertion("org.test.assertion", "assertion");
    await builder.addResource(thumbnail_ref.identifier, {
      buffer: Buffer.from("12345"),
      mimeType: "jpeg",
    });
    // Wait for any pending async operations
    await Promise.resolve();
    const definition = builder.getManifestDefinition();
    expect(definition.vendor).toBe("test");
    expect(definition.title).toBe("builder-test-manifest");
    expect(definition.format).toBe("image/tiff");
    expect(definition.instance_id).toBe("1234");
    expect(definition.ingredients![0].title).toStrictEqual(
      "c2pa-bindings Test",
    );
    expect(definition.assertions![0].label).toBe("org.test.assertion");
    expect(definition.label).toBe("ABCDE");
  });

  it("derives an independent working store with resources, context and deferred edit intent", async () => {
    const project = await Builder.withJsonAsync({
      ...manifestDefinition,
      assertions: [],
    }, new Context({ verify: { verifyAfterReading: false } }));
    project.setIntent("edit");
    await project.addResource("thumbnail.jpg", { buffer: testThumbnail, mimeType: "image/jpeg" });
    await project.addResource("ingredient-thumb.jpg", { buffer: testThumbnail, mimeType: "image/jpeg" });
    project.addAssertion("org.test.private", { note: 1 });
    const reference = { reference: { uri: "https://example.com/public" } };
    project.addAssertion("c2pa.asset-ref", {
      references: [reference, { reference: { uri: "https://example.com/private" } }],
    });
    const before = project.getManifestDefinition();
    const derived = await project.derive();

    await derived.removeAssertions("org.test.private");
    derived.updateAssertion("c2pa.asset-ref", () => ({ references: [reference] }));
    await derived.addIngredient(JSON.stringify({ title: "Added after derivation", relationship: "componentOf" }), source);
    const added = derived.getManifestDefinition().ingredients?.find((ingredient) => ingredient.title === "Added after derivation");
    expect(added?.active_manifest).toBeDefined();
    expect(added?.validation_results?.activeManifest?.failure ?? []).not.toContainEqual(
      expect.objectContaining({ code: "signingCredential.untrusted" }),
    );

    const dest = { path: path.join(tempDir, "derived.jpg") };
    derived.sign(LocalSigner.newSigner(publicKey, privateKey, "es256"), source, dest);
    const reader = await Reader.fromAsset(dest);
    const manifest = reader?.getActive();
    const thumbnails = [manifest?.thumbnail, manifest?.ingredients?.find((ingredient) => ingredient.title === "Test")?.thumbnail];
    expect(manifest?.title).toBe(before.title);
    expect(manifest?.claim_generator_info).toContainEqual(expect.objectContaining({ name: "c2pa_test" }));
    expect(manifest?.ingredients).toEqual(expect.arrayContaining([
      expect.objectContaining({ relationship: "parentOf" }),
      expect.objectContaining({ title: "Test", relationship: "componentOf" }),
    ]));
    expect(manifest?.assertions?.filter(isActionsAssertion).flatMap(
      (assertion) => assertion.data.actions.map((action) => action.action),
    )).toContain("c2pa.opened");
    expect(manifest?.assertions?.map((assertion) => assertion.label)).not.toContain("org.test.private");
    expect(manifest?.assertions).toContainEqual(expect.objectContaining({
      label: "c2pa.asset-ref", data: { references: [reference] },
    }));
    for (const [index, thumbnail] of thumbnails.entries()) {
      if (!reader || !thumbnail) throw new Error("Expected a restored thumbnail");
      const thumbnailPath = path.join(tempDir, `derived-thumbnail-${index}.jpg`);
      await reader.resourceToAsset(thumbnail.identifier, { path: thumbnailPath });
      expect(await fs.readFile(thumbnailPath)).toEqual(testThumbnail);
    }
    expect(project.getManifestDefinition()).toEqual(before);
  });

  it("derives remote and no-embed options and leaves the source usable after failure", async () => {
    const project = await Builder.newAsync();
    const url = "https://example.com/derived.c2pa";
    project.setIntent("edit");
    project.setRemoteUrl(url);
    project.setNoEmbed(true);
    project.addAssertion("org.test.derived", { note: 1 });

    const derived = await project.derive();
    const dest: DestinationBufferAsset = { buffer: null };
    const manifest = derived.sign(LocalSigner.newSigner(publicKey, privateKey, "es256"), source, dest);
    expect(dest.buffer?.includes(url)).toBe(true);
    expect(dest.buffer?.includes(manifest)).toBe(false);

    const incomplete = await Builder.withJsonAsync({
      ...manifestDefinition,
      ingredients: [],
    });
    const before = incomplete.getManifestDefinition();
    await expect(incomplete.derive()).rejects.toThrow("resource not found");
    expect(incomplete.getManifestDefinition()).toEqual(before);
    await incomplete.addResource("thumbnail.jpg", { buffer: testThumbnail, mimeType: "image/jpeg" });
    await expect(incomplete.derive()).resolves.toBeInstanceOf(Builder);
  });

  describe("Sign and Archive", () => {
    let builder: BuilderInterface;

    beforeEach(async () => {
      builder = await Builder.withJsonAsync(manifestDefinition);
      builder.updateManifestProperty("claim_version", 2);
      builder.setIntent("edit");
    });

    beforeEach(async () => {
      // Add ingredients and resources after builder is initialized
      await builder.addIngredient(parent_json, source);
      await builder.addResource("thumbnail.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });
      await builder.addResource("ingredient-thumb.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });
      await builder.addResource("prompt.txt", {
        buffer: Buffer.from("a random prompt"),
        mimeType: "text/plain",
      });
      builder.addAssertion("org.life.meaning", testAssertion);
      builder.addAssertion("org.life.meaning.json", testAssertion, "Json");
      // Wait for any pending operations
      await Promise.resolve();
    });

    it("should sign data", async () => {
      const dest = { path: path.join(tempDir, "signed.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");

      const bytes = builder.sign(signer, source, dest);
      expect(bytes.length).toBeGreaterThan(0);

      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const activeManifest = reader!.getActive();
      expect(manifestStore.validation_status![0].code).toBe(
        "signingCredential.untrusted",
      );
      expect(manifestStore.active_manifest).not.toBeUndefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("rejects v1 signing without output and can then sign a v2 claim", async () => {
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      const dest: DestinationBufferAsset = { buffer: null };
      builder.updateManifestProperty("claim_version", 1);

      expect(() => builder.sign(signer, source, dest)).toThrow(
        "signing C2PA v1 claims was removed in 0.93.0",
      );
      expect(dest.buffer).toBeNull();

      builder.updateManifestProperty("claim_version", 2);
      builder.sign(signer, source, dest);
      if (!dest.buffer) {
        throw new Error("Expected a signed v2 asset");
      }

      const reader = await Reader.fromAsset({
        buffer: dest.buffer,
        mimeType: "image/jpeg",
      });
      expect(reader?.getActive()?.claim_version).toBe(2);
    });

    it("removes exact assertion labels and signs with the remaining references and resources", async () => {
      const label = "org.test.private";
      const publicReference = { reference: { uri: "https://example.com/public" } };
      const privateReference = { reference: { uri: "https://example.com/private" } };
      builder.addAssertion(label, { note: 1 });
      builder.addAssertion(`${label}.other`, { note: 2 });
      builder.addAssertion(label, { note: 3 });
      builder.addAssertion("c2pa.asset-ref", { references: [publicReference, privateReference] });
      const before = builder.getManifestDefinition();

      await builder.removeAssertions("org.test.missing");
      await expect(Reflect.apply(builder.removeAssertions, builder, [null])).rejects.toThrow();
      expect(builder.getManifestDefinition()).toEqual(before);
      await builder.removeAssertions(label);
      expect(builder.getManifestDefinition()).toEqual({
        ...before,
        assertions: before.assertions?.filter((assertion) => assertion.label !== label),
      });
      builder.updateAssertion("c2pa.asset-ref", () => ({ references: [publicReference] }));

      const dest = { path: path.join(tempDir, "removed-assertions.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);
      const reader = await Reader.fromAsset(dest);
      const manifest = reader?.getActive();
      const thumbnail = manifest?.thumbnail;
      if (!reader || !manifest || !thumbnail) {
        throw new Error("Expected a signed manifest with a claim thumbnail");
      }
      expect(manifest.assertions?.map((assertion) => assertion.label)).not.toContain(label);
      expect(manifest.assertions).toEqual(expect.arrayContaining([
        expect.objectContaining({ label: `${label}.other` }),
        expect.objectContaining({ label: "c2pa.asset-ref", data: { references: [publicReference] } }),
      ]));
      expect(manifest.assertions?.filter(isActionsAssertion).flatMap(
        (assertion) => assertion.data.actions.map((action) => action.action),
      )).toContain("c2pa.opened");
      expect(manifest.ingredients).toEqual(expect.arrayContaining([
        expect.objectContaining({ relationship: "parentOf", title: "c2pa-bindings Test" }),
        expect.objectContaining({ relationship: "componentOf", title: "Test" }),
      ]));
      const thumbnailPath = path.join(tempDir, "removed-assertions-thumbnail.jpg");
      await reader.resourceToAsset(thumbnail.identifier, { path: thumbnailPath });
      expect(await fs.readFile(thumbnailPath)).toEqual(testThumbnail);

      const componentThumbnail = manifest.ingredients?.find(
        (ingredient) => ingredient.relationship === "componentOf",
      )?.thumbnail;
      if (!componentThumbnail) {
        throw new Error("Expected the component ingredient thumbnail");
      }
      const componentThumbnailPath = path.join(tempDir, "removed-assertions-component-thumbnail.jpg");
      await reader.resourceToAsset(componentThumbnail.identifier, { path: componentThumbnailPath });
      expect(await fs.readFile(componentThumbnailPath)).toEqual(testThumbnail);
    });

    it("removes exact assertions from a restored archive without editing the live builder", async () => {
      const label = "org.test.private";
      builder.addAssertion(label, { note: 1 });
      const before = builder.getManifestDefinition();
      const archive = { path: path.join(tempDir, "assertion-edit-archive.c2pa") };
      await builder.toArchive(archive);

      const restored = await Builder.fromArchive(archive);
      expect(restored.getManifestDefinition().assertions?.map((assertion) => assertion.label)).toContain(label);
      await restored.removeAssertions(label);

      expect(restored.getManifestDefinition().assertions?.map((assertion) => assertion.label)).not.toContain(label);
      expect(builder.getManifestDefinition()).toEqual(before);
    });

    it("should add a CBOR assertion, sign, and verify it in the signed manifest", async () => {
      const actionsAssertion = {
        actions: [
          {
            action: "c2pa.edited",
          },
        ],
      };
      builder.addAssertion("c2pa.actions", actionsAssertion, "Cbor");

      // Sign the manifest
      const dest = { path: path.join(tempDir, "cbor_signed.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);

      // Read and verify the assertion in the signed manifest
      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const activeManifest = reader!.getActive();
      const cborAssertion = activeManifest?.assertions?.find(
        (assertion) =>
          isActionsAssertion(assertion) &&
          assertion.data.actions.some((action) => action.action === "c2pa.edited"),
      );
      expect(cborAssertion).toBeDefined();
      if (isActionsAssertion(cborAssertion)) {
        const actions = cborAssertion.data.actions.map((a: any) => a.action);
        expect(actions).toContain("c2pa.edited");
      } else {
        throw new Error("CBOR assertion does not have the expected structure");
      }
    });

    it("should archive and construct from archive", async () => {
      const dest: DestinationBufferAsset = {
        buffer: null,
      };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");

      const outputPath = path.join(tempDir, "archive.zip");
      const archive = { path: outputPath };
      await builder.toArchive(archive);
      const builder2 = await Builder.fromArchive(archive);
      builder2.sign(signer, source, dest);
      const reader = await Reader.fromAsset({
        buffer: dest.buffer! as Buffer,
        mimeType: "jpeg",
      });
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const activeManifest = reader!.getActive();
      expect(manifestStore.validation_status![0].code).toBe(
        "signingCredential.untrusted",
      );
      expect(manifestStore.active_manifest).not.toBeUndefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("should populate buffer when archiving to buffer", async () => {
      const archive: DestinationBufferAsset = {
        buffer: null,
      };
      await builder.toArchive(archive);
      expect(archive.buffer).not.toBeNull();
      expect(archive.buffer!.length).toBeGreaterThan(0);
    });

    it("should write archive to file", async () => {
      const archivePath = path.join(tempDir, "archive_file_test.zip");
      const archive = { path: archivePath };
      await builder.toArchive(archive);

      // Verify file was created and has content
      expect(await fs.pathExists(archivePath)).toBe(true);
      const stats = await fs.stat(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it("should construct reader directly from builder archive buffer", async () => {
      const context = new Context({
        builder: {
          generateC2paArchive: true,
        },
        verify: {
          verifyAfterReading: false,
        },
      });
      // Create a builder
      const simpleManifestDefinition = {
        claim_generator_info: [
          {
            name: "c2pa_test",
            version: "1.0.0",
          },
        ],
        title: "Test_Manifest",
        format: "image/jpeg",
        assertions: [],
        resources: { resources: {} },
      };

      const testBuilder = await Builder.withJsonAsync(simpleManifestDefinition, context);

      // Add an ingredient
      await testBuilder.addIngredient(parent_json, source);

      // Create an archive from the builder written to a buffer
      const archive: DestinationBufferAsset = {
        buffer: null,
      };
      await testBuilder.toArchive(archive);

      // Verify buffer was populated
      expect(archive.buffer).not.toBeNull();
      expect(archive.buffer!.length).toBeGreaterThan(0);

      // Construct a reader from the builder archive with mime-type "application/c2pa"
      const reader = await Reader.fromAsset(
        {
          buffer: archive.buffer! as Buffer,
          mimeType: "application/c2pa",
        },
        context,
      );
      expect(reader).not.toBeNull();
    });

    it("should sign data with callback to file", async () => {
      const dest: FileAsset = {
        path: path.join(tempDir, "callback_signed.jpg"),
      };
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const signer = new TestSigner(privateKey);

      const bytes = await builder.signConfigAsync(
        signer.sign,
        signerConfig,
        source,
        dest,
      );
      expect(bytes.length).toBeGreaterThan(0);

      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const activeManifest = reader!.getActive();
      expect(manifestStore.validation_status![0].code).toBe(
        "signingCredential.untrusted",
      );
      expect(manifestStore.active_manifest).not.toBeUndefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("should sign data with callback to buffer", async () => {
      const dest: DestinationBufferAsset = {
        buffer: null,
      };
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const signer = new TestSigner(privateKey);

      const bytes = await builder.signConfigAsync(
        signer.sign,
        signerConfig,
        source,
        dest,
      );
      expect(bytes.length).toBeGreaterThan(0);

      const reader = await Reader.fromAsset({
        buffer: dest.buffer! as Buffer,
        mimeType: "jpeg",
      });
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const activeManifest = reader!.getActive();
      expect(manifestStore.validation_status![0].code).toBe(
        "signingCredential.untrusted",
      );
      expect(manifestStore.active_manifest).not.toBeUndefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("should sign data with callback signer to buffer", async () => {
      const dest: DestinationBufferAsset = {
        buffer: null,
      };
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const testSigner = new TestSigner(privateKey);
      const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

      const bytes = await builder.signAsync(signer, source, dest);
      expect(bytes.length).toBeGreaterThan(0);

      const reader = await Reader.fromAsset({
        buffer: dest.buffer! as Buffer,
        mimeType: "jpeg",
      });
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const activeManifest = reader!.getActive();
      expect(manifestStore.validation_status![0].code).toBe(
        "signingCredential.untrusted",
      );
      expect(manifestStore.active_manifest).not.toBeUndefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("should send a time-stamp request to the callback signer's tsaUrl", async () => {
      // A local TSA that records each request and refuses it.
      const tsaRequests: http.IncomingHttpHeaders[] = [];
      const tsa = http.createServer((req, res) => {
        tsaRequests.push(req.headers);
        req.resume();
        req.on("end", () => {
          res.writeHead(503);
          res.end();
        });
      });
      await new Promise<void>((resolve) => tsa.listen(0, "127.0.0.1", resolve));
      const { port } = tsa.address() as AddressInfo;

      try {
        const signerConfig: JsCallbackSignerConfig = {
          alg: "es256",
          certs: [publicKey],
          reserveSize: 20000,
          tsaUrl: `http://127.0.0.1:${port}/tsa`,
          tsaHeaders: [["x-c2pa-test", "tsa-header"]],
          directCoseHandling: false,
        };
        const testSigner = new TestSigner(privateKey);
        const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

        // The TSA refuses, so signing must fail instead of silently
        // producing a manifest without a time-stamp.
        await expect(
          builder.signAsync(signer, source, { buffer: null }),
        ).rejects.toThrow();
        expect(tsaRequests.length).toBeGreaterThan(0);
        expect(tsaRequests[0]!["content-type"]).toBe(
          "application/timestamp-query",
        );
        expect(tsaRequests[0]!["x-c2pa-test"]).toBe("tsa-header");
      } finally {
        tsa.closeAllConnections();
        await new Promise<void>((resolve) => tsa.close(() => resolve()));
      }
    });

    // Needs network access to a real RFC 3161 TSA, e.g.
    // C2PA_TEST_TSA_URL=http://timestamp.digicert.com
    it.skipIf(!process.env.C2PA_TEST_TSA_URL)(
      "should time-stamp a manifest signed with a callback signer",
      async () => {
        const dest: DestinationBufferAsset = {
          buffer: null,
        };
        const signerConfig: JsCallbackSignerConfig = {
          alg: "es256",
          certs: [publicKey],
          reserveSize: 20000,
          tsaUrl: process.env.C2PA_TEST_TSA_URL,
          directCoseHandling: false,
        };
        const testSigner = new TestSigner(privateKey);
        const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

        await builder.signAsync(signer, source, dest);

        const reader = await Reader.fromAsset({
          buffer: dest.buffer! as Buffer,
          mimeType: "jpeg",
        });
        expect(reader!.getActive()?.signature_info?.time).toBeTruthy();
      },
      30000,
    );

    describe("OCSP stapling", () => {
      const ocspResponses = [Buffer.alloc(1024, 1), Buffer.alloc(1024, 2)];
      const reserveFor = (responses: Buffer[]) =>
        10000 + responses.reduce((total, r) => total + r.length, 0);

      const callbackSigner = (responses?: Buffer[]) =>
        CallbackSigner.newSigner(
          {
            alg: "es256",
            certs: [publicKey],
            reserveSize: reserveFor(responses ?? []),
            directCoseHandling: false,
            ...(responses && { ocspResponses: responses }),
          },
          new TestSigner(privateKey).sign,
        );

      it("should staple the responses under rVals.ocspVals in chain order with a callback signer", async () => {
        const manifest = await builder.signAsync(
          callbackSigner(ocspResponses),
          source,
          { buffer: null },
        );

        expect(stapledOcspVals(manifest)).toEqual(ocspResponses);
      });

      it("should staple the responses under rVals.ocspVals in chain order with a local signer", () => {
        const signer = LocalSigner.newSigner(
          publicKey,
          privateKey,
          "es256",
          undefined,
          ocspResponses,
        );

        const manifest = builder.sign(signer, source, { buffer: null });

        expect(stapledOcspVals(manifest)).toEqual(ocspResponses);
      });

      it("should write no rVals when no responses are given", async () => {
        const manifest = await builder.signAsync(callbackSigner(), source, {
          buffer: null,
        });

        expect(unprotectedHeader(manifest).get("rVals")).toBeUndefined();
      });

      it("should forward the responses through an identity assertion signer", async () => {
        const { IdentityAssertionSigner } = await import(
          "./IdentityAssertion.js"
        );
        const signer = IdentityAssertionSigner.new(
          callbackSigner(ocspResponses).getHandle(),
        );

        const manifest = await builder.signAsync(signer, source, {
          buffer: null,
        });

        expect(stapledOcspVals(manifest)).toEqual(ocspResponses);
      });

      it("should grow a local signer's reserve size by the responses' length", () => {
        const plain = LocalSigner.newSigner(publicKey, privateKey, "es256");
        const stapling = LocalSigner.newSigner(
          publicKey,
          privateKey,
          "es256",
          undefined,
          ocspResponses,
        );

        expect(stapling.reserveSize() - plain.reserveSize()).toBeGreaterThanOrEqual(
          ocspResponses[0].length + ocspResponses[1].length,
        );
      });

      it.each([
        ["an empty response", [Buffer.alloc(0)], RangeError],
        ["a response that is not a Buffer", ["not a buffer"], TypeError],
      ])("should reject %s", (_, responses, error) => {
        expect(() =>
          callbackSigner(responses as unknown as Buffer[]),
        ).toThrow(error);
        expect(() =>
          LocalSigner.newSigner(
            publicKey,
            privateKey,
            "es256",
            undefined,
            responses as unknown as Buffer[],
          ),
        ).toThrow(error);
      });
    });

    it("should preserve JSON assertion characters without escaping", async () => {
      const fingerprintAssertion = JSON.stringify({
        alg: "sha256",
        blocks: [
          {
            scope: {},
            value: "test-fingerprint-data",
          },
        ],
      });
      builder.addAssertion(
        "org.contentauth.fingerprint",
        fingerprintAssertion,
        "Json",
      );

      const dest = { path: path.join(tempDir, "json_test.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);

      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const manifest = reader!.json();

      // Check that our specific JSON assertion doesn't have escaped characters
      const activeManifest = manifest.manifests![manifest.active_manifest!];
      const fingerprintAssertionData = activeManifest?.assertions?.find(
        (a: any) => a.label === "org.contentauth.fingerprint",
      );
      expect(fingerprintAssertionData).toBeDefined();
      expect(fingerprintAssertionData?.data).toEqual({
        alg: "sha256",
        blocks: [
          {
            scope: {},
            value: "test-fingerprint-data",
          },
        ],
      });

      // The assertion data should not be a string with escaped quotes
      expect(typeof fingerprintAssertionData?.data).toBe("object");
      expect(JSON.stringify(fingerprintAssertionData?.data)).not.toContain(
        "\\",
      );
    });

    it("should archive and restore builder with ingredient thumbnail", async () => {
      const manifestDefinition = {
        claim_generator_info: [
          {
            name: "c2pa_test",
            version: "1.0.0",
          },
        ],
        title: "Test_Manifest",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
        ],
        resources: { resources: {} },
      };

      const builder = await Builder.withJsonAsync(manifestDefinition);

      const ingredientJson = '{"title": "Test Ingredient"}';
      const testThumbnail = await fs.readFile("./tests/fixtures/thumbnail.jpg");
      await builder.addIngredient(ingredientJson, {
        buffer: testThumbnail,
        mimeType: "jpeg",
      });

      // Archive the builder
      const archivePath = path.join(
        tempDir,
        `ingredient_thumb_archive_${Date.now()}.zip`,
      );
      await builder.toArchive({ path: archivePath });

      // Ensure the file is written to disk before proceeding
      await fs.access(archivePath);

      // Restore from archive
      const builder2 = await Builder.fromArchive({ path: archivePath });

      // Sign with restored builder
      const dest = { buffer: null };
      const publicKey = await fs.readFile("./tests/fixtures/certs/es256.pub");
      const privateKey = await fs.readFile("./tests/fixtures/certs/es256.pem");
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder2.sign(signer, source, dest);

      const reader = await Reader.fromAsset({
        buffer: dest.buffer! as Buffer,
        mimeType: "jpeg",
      });
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      expect(JSON.stringify(manifestStore)).toContain("Test Ingredient");
      expect(JSON.stringify(manifestStore)).toContain("thumbnail.ingredient");
    });

    it("should add ingredient with custom metadata", async () => {
      const builder = await Builder.newAsync();
      const ingredient = {
        title: "Test Ingredient",
        format: "image/jpeg",
        instance_id: "ingredient-12345",
        relationship: "componentOf",
        metadata: {
          customString: "my custom value",
          customNumber: 42,
          customBool: true,
          customObject: {
            nested: "value",
            count: 123,
          },
          customArray: ["item1", "item2", "item3"],
        },
      };
      await builder.addIngredient(JSON.stringify(ingredient));

      const definition = builder.getManifestDefinition();
      expect(definition.ingredients).toHaveLength(1);
      expect(definition.ingredients![0]).toMatchObject(ingredient);
    });

    it("should redact a thumbnail from an ingredient manifest", async () => {
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const testSigner = new TestSigner(privateKey);
      const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

      // Sign source asset with a thumbnail
      const step1Builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Asset With Thumbnail",
        format: "image/jpeg",
        instance_id: "thumb-step1-1234",
        thumbnail: { format: "image/jpeg", identifier: "thumbnail.jpg" },
      });
      step1Builder.setIntent({
        create: "http://c2pa.org/digitalsourcetype/empty",
      });
      await step1Builder.addResource("thumbnail.jpg", {
        mimeType: "image/jpeg",
        buffer: testThumbnail,
      });
      const step1Dest = { buffer: null };
      await step1Builder.signAsync(signer, source, step1Dest);
      const step1Asset = {
        buffer: step1Dest.buffer! as Buffer,
        mimeType: "image/jpeg",
      };

      // Verify thumbnail exists in original manifest
      const originalReader = await Reader.fromAsset(step1Asset);
      expect(originalReader).not.toBeNull();
      const parentLabel = originalReader!.activeLabel();
      expect(parentLabel).toBeDefined();
      const originalManifest = originalReader!.getActive();
      expect(originalManifest?.thumbnail).toBeDefined();
      expect(originalManifest?.thumbnail).not.toBeNull();

      // Redact the thumbnail
      const thumbnailUri = `self#jumbf=/c2pa/${parentLabel}/c2pa.assertions/c2pa.thumbnail.claim`;
      const redactionBuilder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Redacted Thumbnail Manifest",
        format: "image/jpeg",
        instance_id: "thumb-step2-1234",
      });
      redactionBuilder.setIntent("update");
      redactionBuilder.addRedaction(thumbnailUri, "c2pa.PII.present");

      const step2Dest = { buffer: null };
      await redactionBuilder.signAsync(signer, step1Asset, step2Dest);

      const finalReader = await Reader.fromAsset({
        buffer: step2Dest.buffer! as Buffer,
        mimeType: "image/jpeg",
      });
      expect(finalReader).not.toBeNull();

      const store = finalReader!.json();
      const parentManifest = store.manifests?.[parentLabel!];
      expect(parentManifest).toBeDefined();
      expect(parentManifest?.thumbnail).toBeUndefined();
    });

    it("should redact an assertion from an ingredient manifest", async () => {
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const testSigner = new TestSigner(privateKey);
      const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

      // Sign source asset with multiple distinct assertions
      const piiLabel = "stds.schema-org.CreativeWork";
      const retainedLabel = "org.contentauth.retained";
      const step1Builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Asset With Multiple Assertions",
        format: "image/jpeg",
        instance_id: "assert-step1-1234",
        assertions: [
          {
            label: piiLabel,
            data: {
              "@context": "http://schema.org/",
              "@type": "CreativeWork",
              author: [{ "@type": "Person", name: "John Doe" }],
            },
          },
          {
            label: retainedLabel,
            data: { keep: true },
          },
        ],
      });
      step1Builder.setIntent({
        create: "http://c2pa.org/digitalsourcetype/empty",
      });
      const step1Dest = { buffer: null };
      await step1Builder.signAsync(signer, source, step1Dest);
      const step1Asset = {
        buffer: step1Dest.buffer! as Buffer,
        mimeType: "image/jpeg",
      };

      // Verify both assertions exist in original manifest
      const originalReader = await Reader.fromAsset(step1Asset);
      expect(originalReader).not.toBeNull();
      const parentLabel = originalReader!.activeLabel();
      expect(parentLabel).toBeDefined();

      const originalStore = originalReader!.json();
      const originalLabels = originalStore.manifests![parentLabel!].assertions!.map(
        (a: any) => a.label,
      );
      expect(originalLabels).toContain(piiLabel);
      expect(originalLabels).toContain(retainedLabel);

      // Redact only the PII assertion
      const redactionUri = `self#jumbf=/c2pa/${parentLabel}/c2pa.assertions/${piiLabel}`;
      const redactionBuilder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Redacted Assertion Manifest",
        format: "image/jpeg",
        instance_id: "assert-step2-1234",
      });
      redactionBuilder.setIntent("update");
      redactionBuilder.addRedaction(redactionUri, "c2pa.PII.present");

      const step2Dest = { buffer: null };
      await redactionBuilder.signAsync(signer, step1Asset, step2Dest);

      const finalReader = await Reader.fromAsset({
        buffer: step2Dest.buffer! as Buffer,
        mimeType: "image/jpeg",
      });
      expect(finalReader).not.toBeNull();

      const store = finalReader!.json();
      const parentManifest = store.manifests?.[parentLabel!];
      expect(parentManifest).toBeDefined();

      const assertionLabels = parentManifest?.assertions?.map(
        (a: any) => a.label,
      );
      // PII assertion removed, retained assertion still present
      expect(assertionLabels).not.toContain(piiLabel);
      expect(assertionLabels).toContain(retainedLabel);
    });

    it("should add redactions via addRedaction method", async () => {
      const uri1 = "self#jumbf=/c2pa/test-label/c2pa.assertions/cawg.identity";
      const uri2 =
        "self#jumbf=/c2pa/test-label/c2pa.assertions/stds.schema-org.CreativeWork";
      const builder = await Builder.newAsync();
      builder.addRedaction(uri1, "c2pa.PII.present");
      builder.addRedaction(uri2, "c2pa.PII.present");
      const definition = builder.getManifestDefinition();
      expect(definition.redactions).toEqual([uri1, uri2]);
    });

    it("should set a label", async () => {
      const label = "urn:c2pa:00000000-0000-4000-8000-000000000000";
      const builder = await Builder.newAsync();
      builder.updateManifestProperty("label", label);
      expect(builder.getManifestDefinition().label).toBe(label);
    });

    it("should test builder remote url", async () => {
      // This test mirrors the Rust test_builder_remote_url test

      // Create a simple manifest definition similar to simple_manifest_json()
      const simpleManifestDefinition = {
        claim_generator_info: [
          {
            name: "c2pa_test",
            version: "1.0.0",
          },
        ],
        title: "Test_Manifest",
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType:
                    "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
        ],
      };

      const builder = await Builder.withJsonAsync(simpleManifestDefinition);

      // Set remote URL and no embed flag like the Rust test
      builder.setRemoteUrl("http://my_remote_url");
      builder.setNoEmbed(true);

      // Use the callback signer
      const signerConfig: JsCallbackSignerConfig = {
        alg: "es256",
        certs: [publicKey],
        reserveSize: 10000,
        tsaUrl: undefined,
        directCoseHandling: false,
      };
      const testSigner = new TestSigner(privateKey);
      const signer = CallbackSigner.newSigner(signerConfig, testSigner.sign);

      // Sign the Builder and write it to the output stream
      const dest = { buffer: null };
      const manifestData = await builder.signAsync(signer, source, dest);

      // Check to make sure we have a remote url and no manifest data embedded
      // Reading the image directly should fail since no_embed = true
      // Note: This might fail due to remote URL fetch, which is expected behavior
      try {
        await Reader.fromAsset({
          buffer: dest.buffer! as Buffer,
          mimeType: "image/jpeg",
        });
        // If we get here, the test should fail because we expect no embedded manifest
        expect.fail("Expected Reader.fromAsset to fail when no_embed = true");
      } catch (error) {
        // This is expected - there should be no embedded manifest or remote fetch should fail
        expect(error).toBeDefined();
      }

      // Now validate the manifest against the written asset using the separate manifest data
      const reader = await Reader.fromManifestDataAndAsset(manifestData, {
        buffer: dest.buffer! as Buffer,
        mimeType: "image/jpeg",
      });

      // Check if the manifest has the expected structure
      const activeManifest = reader!.getActive();
      expect(activeManifest).toBeDefined();
      expect(activeManifest?.title).toBe("Test_Manifest");
    });

    it("should add action using addAction method", async () => {
      const simpleManifestDefinition = {
        claim_generator_info: [
          {
            name: "c2pa_test",
            version: "1.0.0",
          },
        ],
        title: "Test_AddAction",
        format: "image/jpeg",
        assertions: [],
        resources: { resources: {} },
      };

      const builder = await Builder.withJsonAsync(simpleManifestDefinition);
      builder.setIntent({ create: "http://c2pa.org/digitalsourcetype/empty" });

      // Add an action using addAction method
      // The action needs to be a structured object matching the c2pa Action type
      const actionJson = JSON.stringify({
        action: "c2pa.edited",
      });
      builder.addAction(actionJson);

      // Sign the manifest
      const dest = { path: path.join(tempDir, "add_action_test.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);

      // Verify the action was added
      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const activeManifest = reader!.getActive();
      const actionsAssertion = activeManifest?.assertions?.find(
        (assertion) =>
          isActionsAssertion(assertion) &&
          assertion.data.actions.some((action) => action.action === "c2pa.edited"),
      );
      expect(actionsAssertion).toBeDefined();
      if (isActionsAssertion(actionsAssertion)) {
        const actions = actionsAssertion.data.actions;
        const editedAction = actions.find(
          (a: any) => a.action === "c2pa.edited",
        );
        expect(editedAction).toBeDefined();
        expect(editedAction?.action).toBe("c2pa.edited");
      } else {
        throw new Error(
          "Actions assertion does not have the expected structure",
        );
      }
    });

    it("should add ingredient using addIngredient method", async () => {
      const simpleManifestDefinition = {
        claim_generator_info: [
          {
            name: "c2pa_test",
            version: "1.0.0",
          },
        ],
        title: "Test_AddIngredient",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
        ],
        resources: { resources: {} },
      };

      const builder = await Builder.withJsonAsync(simpleManifestDefinition);

      // Add an ingredient using addIngredient method
      const ingredientJson = JSON.stringify({
        title: "Test Ingredient via addIngredient",
        format: "image/jpeg",
        instance_id: "ingredient-12345",
        relationship: "componentOf",
      });
      builder.addIngredient(ingredientJson);

      // Sign the manifest
      const dest = { path: path.join(tempDir, "add_ingredient_test.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);

      // Verify the ingredient was added
      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const activeManifest = reader!.getActive();
      expect(activeManifest?.ingredients).toBeDefined();
      expect(activeManifest?.ingredients?.length).toBeGreaterThan(0);
      const addedIngredient = activeManifest?.ingredients?.find(
        (ing: any) => ing.title === "Test Ingredient via addIngredient",
      );
      expect(addedIngredient).toBeDefined();
      expect(addedIngredient?.instance_id).toBe("ingredient-12345");
      expect(addedIngredient?.relationship).toBe("componentOf");
    });

    it("should add ingredient from reader", async () => {
      const builder1 = await Builder.newAsync();
      builder1.setIntent("edit");
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      const dest1: DestinationBufferAsset = {
        buffer: null,
      };
      builder1.sign(signer, source, dest1);

      // Read the signed file back with Reader
      const reader = await Reader.fromAsset({
        buffer: dest1.buffer! as Buffer,
        mimeType: "image/jpeg",
      });
      expect(reader).not.toBeNull();

      // Create a new builder and add ingredient from the reader
      const builder2 = await Builder.newAsync();
      builder2.setIntent("edit");
      const ingredient = builder2.addIngredientFromReader(reader!);
      expect(ingredient).toBeDefined();

      // Verify the ingredient was added to the builder
      const definition = builder2.getManifestDefinition();
      expect(definition.ingredients).toBeDefined();
      expect(definition.ingredients!.length).toBeGreaterThan(0);

      // Sign again with the new builder
      const dest2: DestinationBufferAsset = {
        buffer: null,
      };
      builder2.sign(signer, source, dest2);

      // Verify the ingredient is in the signed manifest
      const reader2 = await Reader.fromAsset({
        buffer: dest2.buffer! as Buffer,
        mimeType: "image/jpeg",
      });
      expect(reader2).not.toBeNull();
      const activeManifest = reader2!.getActive();
      expect(activeManifest?.ingredients).toBeDefined();
      expect(activeManifest?.ingredients?.length).toBe(1);
    }, 30000);
  });

  describe("Context", () => {
    it("newAsync() with no context uses an empty Context", async () => {
      const builder = await Builder.newAsync();
      const definition = builder.getManifestDefinition();
      const configured = await Builder.newAsync(new Context());
      expect(definition).toEqual(configured.getManifestDefinition());
    });

    it("newAsync(context) applies the Context's settings", async () => {
      const dest = { path: path.join(tempDir, "context_new_signed.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");

      // Trust verification disabled via Context.
      const context = new Context({ verify: { verifyTrust: false } });
      const builder = await Builder.newAsync(context);
      builder.updateManifestProperty("claim_version", 2);
      // c2pa-rs requires the first action assertion to be c2pa.created/c2pa.opened,
      // and c2pa.created requires a digitalSourceType.
      builder.addAction(
        JSON.stringify({
          action: "c2pa.created",
          digitalSourceType:
            "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture",
        }),
      );
      await builder.addIngredient(parent_json, source);
      builder.sign(signer, source, dest);

      const reader = await Reader.fromAsset(dest, context);
      const manifestStore = reader!.json();
      expect(manifestStore.validation_status ?? []).not.toContainEqual(
        expect.objectContaining({ code: "signingCredential.untrusted" }),
      );
    });

    it("shares a Context across concurrent readers and builders without changing validation", async () => {
      const manifestData = await fs.readFile(
        "./tests/fixtures/CA/manifest_data.c2pa",
      );
      const buffer = await fs.readFile("./tests/fixtures/CA.jpg");
      const asset = { buffer, mimeType: "jpeg" };
      const context = new Context({
        verify: {
          verifyAfterReading: false,
        },
      });
      const strictContext = new Context({
        verify: {
          verifyAfterReading: true,
        },
      });
      const contextFactory = vi.spyOn(
        getNeonBinary(),
        "contextFromSettings",
      );

      try {
        const [
          reader1,
          reader2,
          builder1,
          builder2,
          strictReader,
          defaultReader,
        ] =
          await Promise.all([
            Reader.fromManifestDataAndAsset(manifestData, asset, context),
            Reader.fromManifestDataAndAsset(manifestData, asset, context),
            Builder.newAsync(context),
            Builder.withJsonAsync(manifestDefinition, context),
            Reader.fromManifestDataAndAsset(manifestData, asset, strictContext),
            Reader.fromManifestDataAndAsset(manifestData, asset),
          ]);

        expect(reader1!.json().validation_status).toBeUndefined();
        expect(reader2!.json().validation_status).toBeUndefined();
        const strictValidation = strictReader!.json().validation_status;
        expect(strictValidation).toEqual(
          defaultReader!.json().validation_status,
        );
        expect(strictValidation).toContainEqual(
          expect.objectContaining({ code: "signingCredential.untrusted" }),
        );
        expect(builder1.getManifestDefinition()).toBeDefined();
        expect(builder2.getManifestDefinition()).toBeDefined();
        expect(contextFactory).toHaveBeenCalledTimes(3);
      } finally {
        contextFactory.mockRestore();
      }
    });

    it("newAsync(context) fetches trust-anchor URLs before creating the Builder", async () => {
      const pem = publicKey.toString();
      const fetch = vi.fn(async () => new Response(pem));
      vi.stubGlobal("fetch", fetch);

      try {
        const context = new Context({
          trust: { trustAnchors: "https://example.com/anchors.pem" },
        });
        await Builder.newAsync(context);

        expect(fetch).toHaveBeenCalledOnce();
        const resolvedSettings = JSON.parse(await context.toJson());
        expect(resolvedSettings.trust.anchors[0].trust_anchors).toBe(pem);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("resolves updated trust settings with a fresh Context while preserving existing instances", async () => {
      const pem1 = publicKey.toString();
      const pem2 = await fs.readFile("./tests/fixtures/certs/ed25519.pub", "utf8");
      const pems = [pem1, pem2];
      let fetchCount = 0;
      const fetch = vi.fn(async () => new Response(pems[fetchCount++] ?? ""));
      const contextFactory = vi.spyOn(
        getNeonBinary(),
        "contextFromSettings",
      );
      vi.stubGlobal("fetch", fetch);

      try {
        const settings = {
          trust: {
            trustAnchors: "https://example.com/anchors-node-context-fresh.pem",
          },
        };
        const context = new Context(settings);

        const firstBuilder = await Builder.newAsync(context);
        const firstSettings = JSON.parse(await context.toJson());
        await Builder.withJsonAsync(manifestDefinition, context);
        expect(fetch).toHaveBeenCalledOnce();

        const freshContext = new Context(settings);
        const refreshedBuilder = await Builder.newAsync(freshContext);
        const refreshedSettings = JSON.parse(await freshContext.toJson());
        await Builder.newAsync(context);

        expect(fetch).toHaveBeenCalledTimes(2);
        expect(firstSettings.trust.anchors[0].trust_anchors).toBe(pem1);
        expect(refreshedSettings.trust.anchors[0].trust_anchors).toBe(pem2);
        expect(JSON.parse(await context.toJson())).toEqual(firstSettings);
        expect(firstBuilder.getManifestDefinition()).toBeDefined();
        expect(refreshedBuilder.getManifestDefinition()).toBeDefined();
        expect(contextFactory).toHaveBeenCalledTimes(2);
        expect(contextFactory.mock.results[0]?.value).not.toBe(
          contextFactory.mock.results[1]?.value,
        );
      } finally {
        contextFactory.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it("does not reuse another Context's native settings when fresh resolution fails", async () => {
      const pem1 = publicKey.toString();
      const pem2 = await fs.readFile("./tests/fixtures/certs/ed25519.pub", "utf8");
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(pem1))
        .mockResolvedValueOnce(new Response("", { status: 503 }))
        .mockResolvedValueOnce(new Response(pem2));
      const contextFactory = vi.spyOn(
        getNeonBinary(),
        "contextFromSettings",
      );
      vi.stubGlobal("fetch", fetch);

      try {
        const settings = {
          trust: {
            trustAnchors:
              "https://example.com/anchors-node-context-fresh-failure.pem",
          },
        };
        const options = { trustFetch: { maxRetries: 0 } };
        const context = new Context(settings, undefined, options);

        await Builder.newAsync(context);
        const freshContext = new Context(settings, undefined, options);
        await expect(Builder.newAsync(freshContext)).rejects.toThrow();
        expect(contextFactory).toHaveBeenCalledOnce();
        await Builder.newAsync(context);
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(contextFactory).toHaveBeenCalledOnce();

        const refreshedBuilder = await Builder.newAsync(freshContext);
        const refreshedSettings = JSON.parse(await freshContext.toJson());
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(contextFactory).toHaveBeenCalledTimes(2);
        expect(refreshedSettings.trust.anchors[0].trust_anchors).toBe(pem2);
        expect(
          JSON.parse(await context.toJson()).trust.anchors[0].trust_anchors,
        ).toBe(pem1);
        expect(refreshedBuilder.getManifestDefinition()).toBeDefined();
      } finally {
        contextFactory.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it("newAsync(context) retries failed trust-anchor fetches", async () => {
      const pem = publicKey.toString();
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response("", { status: 503 }))
        .mockResolvedValueOnce(new Response(pem));
      vi.stubGlobal("fetch", fetch);

      try {
        const context = new Context({
          trust: { trustAnchors: "https://example.com/anchors.pem" },
        });
        await Builder.newAsync(context);

        expect(fetch).toHaveBeenCalledTimes(2);
        const resolvedSettings = JSON.parse(await context.toJson());
        expect(resolvedSettings.trust.anchors[0].trust_anchors).toBe(pem);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("rejects malformed trust anchors without reusing a valid native Context", async () => {
      const context = new Context({
        trust: {
          trustAnchors: publicKey.toString(),
        },
      });
      await Builder.newAsync(context);

      const invalid = new Context({
        trust: {
          trustAnchors:
            "-----BEGIN CERTIFICATE-----\ninvalid\n-----END CERTIFICATE-----",
        },
      });
      await expect(Builder.newAsync(invalid)).rejects.toThrow("Invalid settings");
      await expect(Builder.newAsync(context)).resolves.toBeInstanceOf(Builder);
    });

    it("withJsonAsync(json, context) applies the Context's settings", async () => {
      const dest = { path: path.join(tempDir, "context_withjson_signed.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");

      // Trust verification disabled via Context.
      const context = new Context({ verify: { verifyTrust: false } });
      const builder = await Builder.withJsonAsync(manifestDefinition, context);
      // c2pa-rs requires the first action assertion to be c2pa.created/c2pa.opened,
      // and c2pa.created requires a digitalSourceType.
      builder.addAction(
        JSON.stringify({
          action: "c2pa.created",
          digitalSourceType:
            "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture",
        }),
      );
      await builder.addIngredient(parent_json, source);
      await builder.addResource("thumbnail.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });
      await builder.addResource("ingredient-thumb.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });
      builder.sign(signer, source, dest);

      const reader = await Reader.fromAsset(dest, context);
      const manifestStore = reader!.json();
      expect(manifestStore.validation_status ?? []).not.toContainEqual(
        expect.objectContaining({ code: "signingCredential.untrusted" }),
      );
    });

    it("fromArchive(asset, context) restores a Builder with a Context", async () => {
      const builder = await Builder.withJsonAsync(manifestDefinition);
      await builder.addIngredient(parent_json, source);
      await builder.addResource("thumbnail.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });
      await builder.addResource("ingredient-thumb.jpg", {
        mimeType: "jpeg",
        buffer: testThumbnail,
      });

      const archive: DestinationBufferAsset = { buffer: null };
      await builder.toArchive(archive);

      const context = new Context({ verify: { verifyTrust: false } });
      const restoredBuilder = await Builder.fromArchive(
        { buffer: archive.buffer! as Buffer, mimeType: "application/c2pa" },
        context,
      );

      expect(restoredBuilder.getManifestDefinition().title).toBe(
        manifestDefinition.title,
      );
    });
  });

  describe("Filter actions and ingredients", () => {
    // A manifest carrying an inception action plus two removable actions.
    const actionsManifest = () => ({
      claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
      title: "Test_Filter",
      format: "image/jpeg",
      ingredients: [],
      assertions: [
        {
          label: "c2pa.actions",
          data: {
            actions: [
              {
                action: "c2pa.created",
                digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
              },
              { action: "c2pa.edited" },
              { action: "c2pa.color_adjustments" },
            ],
          },
        },
      ],
      resources: { resources: {} },
    });

    it("filterActions keeps the inception action and drops excluded actions", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());

      // The predicate only keeps c2pa.edited; c2pa.created must survive regardless
      // because it is the inception action.
      builder.filterActions((action) => action.action === "c2pa.edited");

      const definition = builder.getManifestDefinition();
      const actionsAssertion = definition.assertions!.find((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertion).toBeDefined();
      const names = (actionsAssertion!.data as any).actions.map(
        (a: any) => a.action,
      );
      expect(names).toContain("c2pa.created");
      expect(names).toContain("c2pa.edited");
      expect(names).not.toContain("c2pa.color_adjustments");
    });

    it("filterActions surfaces an error thrown by the predicate", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());
      expect(() =>
        builder.filterActions((action) => {
          if (action.action === "c2pa.color_adjustments") {
            throw new Error("boom from predicate");
          }
          return true;
        }),
      ).toThrow("boom from predicate");
    });

    it("filterActions surfaces a non-boolean predicate return", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());
      expect(() =>
        // Returning a non-boolean is a programming error and must not be coerced.
        builder.filterActions(() => "yes" as unknown as boolean),
      ).toThrow(/must return a boolean/);
    });

    it("filterIngredients prunes orphans and passes provenance to the predicate", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_FilterIngredients",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
        ],
        resources: { resources: {} },
      });

      // An orphan ingredient: not referenced by any action, so eligible for pruning.
      builder.addIngredient(
        JSON.stringify({
          title: "orphan",
          format: "image/jpeg",
          instance_id: "orphan-1",
          relationship: "componentOf",
        }),
      );

      const provenanceArgs: unknown[] = [];
      // Rescue nothing, so the orphan should be pruned.
      builder.filterIngredients((_ingredient, provenance) => {
        provenanceArgs.push(provenance);
        return false;
      });

      // The predicate saw the orphan with null provenance, meaning no embedded manifest.
      expect(provenanceArgs).toEqual([null]);
      const definition = builder.getManifestDefinition();
      expect(definition.ingredients ?? []).toHaveLength(0);
    });

    it("filterIngredients surfaces an error thrown by the predicate", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_FilterIngredientsThrow",
        format: "image/jpeg",
        ingredients: [],
        assertions: [],
        resources: { resources: {} },
      });
      builder.addIngredient(
        JSON.stringify({
          title: "orphan",
          format: "image/jpeg",
          relationship: "componentOf",
        }),
      );
      expect(() =>
        builder.filterIngredients(() => {
          throw new Error("ingredient boom");
        }),
      ).toThrow("ingredient boom");
    });

    it("filterActionsAndIngredients rescues an edited action for a kept ingredient", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_FilterActionsAndIngredients",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
                {
                  action: "c2pa.edited",
                  parameters: { ingredientIds: ["my-1"] },
                },
              ],
            },
          },
        ],
        resources: { resources: {} },
      });

      builder.addIngredient(
        JSON.stringify({
          title: "my-ingredient",
          format: "image/jpeg",
          instance_id: "my-1",
          relationship: "inputTo",
        }),
      );

      // The action predicate alone would drop c2pa.edited; the ingredient predicate alone
      // would rescue the ingredient. filterActionsAndIngredients keeps both together.
      builder.filterActionsAndIngredients(
        (action) => action.action !== "c2pa.edited",
        (ingredient) => (ingredient as any).instance_id === "my-1",
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertion = definition.assertions!.find((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      const names = (actionsAssertion!.data as any).actions.map(
        (a: any) => a.action,
      );
      expect(names).toContain("c2pa.created");
      expect(names).toContain("c2pa.edited");
      expect(definition.ingredients ?? []).toHaveLength(1);
    });

    it("filterActionsAndIngredients drops unreferenced and unrescued", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());

      builder.addIngredient(
        JSON.stringify({
          title: "orphan",
          format: "image/jpeg",
          instance_id: "orphan-1",
          relationship: "componentOf",
        }),
      );

      builder.filterActionsAndIngredients(
        (action) => action.action === "c2pa.edited",
        () => false,
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertion = definition.assertions!.find((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      const names = (actionsAssertion!.data as any).actions.map(
        (a: any) => a.action,
      );
      expect(names).toContain("c2pa.created");
      expect(names).toContain("c2pa.edited");
      expect(names).not.toContain("c2pa.color_adjustments");
      expect(definition.ingredients ?? []).toHaveLength(0);
    });

    it("filterActionsAndIngredients surfaces an error thrown by either predicate", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());
      expect(() =>
        builder.filterActionsAndIngredients(
          () => {
            throw new Error("action predicate boom");
          },
          () => false,
        ),
      ).toThrow("action predicate boom");
    });

    it("updateAssertion updates exact label matches in order and preserves metadata", async () => {
      const builder = await Builder.withJsonAsync({
        ...actionsManifest(),
        assertions: [
          { label: "org.test.note", data: { value: 1 }, kind: "Cbor" },
          { label: "org.test.note.extra", data: { value: 9 } },
          { label: "org.test.note", data: { value: 2 }, kind: "Cbor" },
        ],
      } as Manifest);
      const seen: number[] = [];
      builder.updateAssertion("org.test.note", (data) => {
        const value = (data as { value: number }).value;
        seen.push(value);
        return { value: value + 10 };
      });

      expect(seen).toEqual([1, 2]);
      expect(builder.getManifestDefinition().assertions).toEqual([
        { label: "org.test.note", data: { value: 11 }, kind: "Cbor" },
        { label: "org.test.note.extra", data: { value: 9 } },
        { label: "org.test.note", data: { value: 12 }, kind: "Cbor" },
      ]);
    });

    it("updateAssertion preserves JSON and CBOR kinds when signing", async () => {
      const builder = await Builder.withJsonAsync({
        ...actionsManifest(),
        assertions: [
          ...actionsManifest().assertions,
          { label: "org.test.json", data: { value: 1 }, kind: "Json" },
          { label: "org.test.cbor", data: { value: 2 }, kind: "Cbor" },
        ],
      } as Manifest);
      builder.updateAssertion("org.test.json", () => ({ value: 11 }));
      builder.updateAssertion("org.test.cbor", () => ({ value: 22 }));
      expect(builder.getManifestDefinition().assertions).toEqual(
        expect.arrayContaining([
          { label: "org.test.json", data: { value: 11 }, kind: "Json" },
          { label: "org.test.cbor", data: { value: 22 }, kind: "Cbor" },
        ]),
      );

      const dest = { path: path.join(tempDir, "updated_assertion_kinds.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      builder.sign(signer, source, dest);
      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const assertions = reader!.getActive()!.assertions!;
      expect(assertions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            label: "org.test.json",
            data: { value: 11 },
          }),
          expect.objectContaining({
            label: "org.test.cbor",
            data: { value: 22 },
          }),
        ]),
      );
    });

    it("updateAssertion skips null and undefined results without dropping other updates", async () => {
      const builder = await Builder.withJsonAsync({
        ...actionsManifest(),
        assertions: [
          { label: "org.test.note", data: { value: 1 }, kind: "Json" },
          { label: "org.test.note", data: { value: 2 }, kind: "Json" },
          { label: "org.test.note", data: { value: 3 }, kind: "Json" },
        ],
      } as Manifest);
      builder.updateAssertion("org.test.note", (data) => {
        const value = (data as { value: number }).value;
        return value === 1 ? null : value === 2 ? undefined : { value: 33 };
      });
      expect(
        builder.getManifestDefinition().assertions!.map((a) => a.data),
      ).toEqual([{ value: 1 }, { value: 2 }, { value: 33 }]);
    });

    it("updateAssertion is atomic on callback failure and ignores missing labels", async () => {
      const builder = await Builder.withJsonAsync({
        ...actionsManifest(),
        assertions: [
          { label: "org.test.note", data: { value: 1 } },
          { label: "org.test.note", data: { value: 2 } },
        ],
      });
      const before = builder.getManifestDefinition();
      expect(() =>
        builder.updateAssertion("org.test.note", (data) => {
          if ((data as { value: number }).value === 2) {
            throw new Error("transform failed");
          }
          return { value: 10 };
        }),
      ).toThrow("transform failed");
      expect(builder.getManifestDefinition()).toEqual(before);
      expect(() =>
        builder.updateAssertion("org.test.note", (data) =>
          (data as { value: number }).value === 2
            ? () => undefined
            : { value: 10 },
        ),
      ).toThrow();
      expect(builder.getManifestDefinition()).toEqual(before);
      let calls = 0;
      builder.updateAssertion("org.test.missing", () => {
        calls++;
        return {};
      });
      expect(calls).toBe(0);
    });

    it("updateActions patches a parameter on an existing action", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());

      builder.updateActions((actions) =>
        actions.map((action) =>
          action.action === "c2pa.created"
            ? {
                ...action,
                parameters: { ...action.parameters, patchMe: "patch-test" },
              }
            : action,
        ),
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertions).toHaveLength(1);
      // Keep original actions label (no upgrade)
      expect(actionsAssertions[0]!.label).toBe("c2pa.actions");
      const patched = (actionsAssertions[0]!.data as any).actions;
      expect(patched.map((a: any) => a.action)).toEqual([
        "c2pa.created",
        "c2pa.edited",
        "c2pa.color_adjustments",
      ]);
      expect(patched[0].parameters.patchMe).toBe("patch-test");
    });

    it("updateActions adds a new parameter alongside the existing ones", async () => {
      const manifest = actionsManifest();
      (manifest.assertions[0]!.data as any).actions[1].parameters = {
        existingValue: "kept",
      };
      const builder = await Builder.withJsonAsync(manifest);

      builder.updateActions((actions) =>
        actions.map((action) =>
          action.action === "c2pa.edited"
            ? {
                ...action,
                parameters: {
                  ...action.parameters,
                  addedValue: "added-value",
                },
              }
            : action,
        ),
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertions).toHaveLength(1);
      const updated = (actionsAssertions[0]!.data as any).actions;
      expect(updated.map((a: any) => a.action)).toEqual([
        "c2pa.created",
        "c2pa.edited",
        "c2pa.color_adjustments",
      ]);
      expect(updated[1].parameters.addedValue).toBe("added-value");
      expect(updated[1].parameters.existingValue).toBe("kept");
      // The untargeted actions gain nothing.
      expect(updated[0].parameters?.addedValue).toBeUndefined();
      expect(updated[2].parameters?.addedValue).toBeUndefined();
    });

    it("updateActions is no-op when there is no actions assertion", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_NoActions",
        format: "image/jpeg",
        ingredients: [],
        assertions: [],
        resources: { resources: {} },
      });

      let calls = 0;
      builder.updateActions((actions) => {
        calls += 1;
        return [...actions, { action: "c2pa.created" }];
      });

      expect(calls).toBe(0);
      const definition = builder.getManifestDefinition();
      expect(
        (definition.assertions ?? []).filter((a) =>
          a.label.startsWith("c2pa.actions"),
        ),
      ).toHaveLength(0);
    });

    it("updateActions drops an assertion whose transform returns an empty list", async () => {
      // (this means there could be no actions, so in non-test code, something after such a call
      // should make sure the manifest is still valid and inception actions are here as needed!)
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_TwoAssertions",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
          {
            label: "c2pa.actions.v2",
            data: { actions: [{ action: "c2pa.edited" }] },
          },
        ],
        resources: { resources: {} },
      });

      // Empty out the gathered assertion only.
      builder.updateActions((actions) =>
        actions.some((a) => a.action === "c2pa.edited") ? [] : actions,
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertions).toHaveLength(1);
      expect(actionsAssertions[0]!.label).toBe("c2pa.actions");
      expect(
        (actionsAssertions[0]!.data as any).actions.map((a: any) => a.action),
      ).toEqual(["c2pa.created"]);
    });

    it("updateActions rewrites every actions assertion under its own label", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_MultiAssertion",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions",
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
          {
            label: "c2pa.actions.v2",
            data: { actions: [{ action: "c2pa.edited" }] },
          },
        ],
        resources: { resources: {} },
      });

      const seen: string[][] = [];
      builder.updateActions((actions) => {
        seen.push(actions.map((a) => a.action));
        return actions.map((action) => ({
          ...action,
          parameters: { ...action.parameters, addedValue: "added-value" },
        }));
      });

      // The transform runs once per actions assertion, in positional order.
      expect(seen).toEqual([["c2pa.created"], ["c2pa.edited"]]);

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertions.map((a) => a.label)).toEqual([
        "c2pa.actions",
        "c2pa.actions.v2",
      ]);
      for (const assertion of actionsAssertions) {
        const actions = (assertion.data as any).actions;
        expect(actions).toHaveLength(1);
        expect(actions[0].parameters.addedValue).toBe("added-value");
      }
    });

    it("updateActions preserves the created flag", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_CreatedFlag",
        format: "image/jpeg",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions.v2",
            created: true,
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
          {
            label: "c2pa.actions.v2",
            data: { actions: [{ action: "c2pa.color_adjustments" }] },
          },
        ],
        resources: { resources: {} },
      });

      builder.updateActions((actions) => actions);

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      // The created-list assertion keeps its flag and its leading position; a
      // rebuild via add_assertion would reset the flag and move it to the end.
      expect(actionsAssertions).toHaveLength(2);
      expect(actionsAssertions[0]!.created).toBe(true);
      expect(actionsAssertions[1]!.created).toBeFalsy();
      expect(
        (actionsAssertions[0]!.data as any).actions.map((a: any) => a.action),
      ).toEqual(["c2pa.created"]);
    });

    it("updateActions produces a signable manifest", async () => {
      const builder = await Builder.withJsonAsync({
        claim_generator_info: [{ name: "c2pa_test", version: "1.0.0" }],
        title: "Test_UpdateActionsSign",
        format: "image/jpeg",
        instance_id: "update-actions-sign",
        ingredients: [],
        assertions: [
          {
            label: "c2pa.actions.v2",
            created: true,
            data: {
              actions: [
                {
                  action: "c2pa.created",
                  digitalSourceType: "http://c2pa.org/digitalsourcetype/empty",
                },
              ],
            },
          },
          {
            label: "c2pa.actions.v2",
            data: { actions: [{ action: "c2pa.color_adjustments" }] },
          },
        ],
        resources: { resources: {} },
      });

      builder.updateActions((actions) => actions);

      const dest = { path: path.join(tempDir, "update-actions-signed.jpg") };
      const signer = LocalSigner.newSigner(publicKey, privateKey, "es256");
      const bytes = builder.sign(signer, source, dest);
      expect(bytes.length).toBeGreaterThan(0);

      const reader = await Reader.fromAsset(dest);
      expect(reader).not.toBeNull();
      const manifestStore = reader!.json();
      const codes = (manifestStore.validation_status ?? []).map((s) => s.code);
      expect(codes).not.toContain("assertion.action.malformed");
      expect(codes).not.toContain("assertion.action.ingredientMismatch");
    });

    it("updateActions preserves action order when transform patches in place", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());

      // Patch the middle entry; the transform never reorders.
      builder.updateActions((actions) =>
        actions.map((action) =>
          action.action === "c2pa.edited"
            ? { ...action, parameters: { note: "patched" } }
            : action,
        ),
      );

      const definition = builder.getManifestDefinition();
      const actionsAssertion = definition.assertions!.find((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      const names = (actionsAssertion!.data as any).actions.map(
        (a: any) => a.action,
      );
      expect(names).toEqual([
        "c2pa.created",
        "c2pa.edited",
        "c2pa.color_adjustments",
      ]);
    });

    it("updateActions surfaces an error thrown by transform", async () => {
      const builder = await Builder.withJsonAsync(actionsManifest());
      expect(() =>
        builder.updateActions(() => {
          throw new Error("transform boom");
        }),
      ).toThrow("transform boom");
    });

    it("updateActions preserves allActionsIncluded/softwareAgents/templates/metadata not seen by transform", async () => {
      const manifest = actionsManifest();
      (manifest.assertions[0]!.data as any).allActionsIncluded = true;
      (manifest.assertions[0]!.data as any).softwareAgents = [
        { name: "c2pa_test", version: "1.0.0" },
      ];
      (manifest.assertions[0]!.data as any).templates = [
        { action: "c2pa.edited" },
      ];
      (manifest.assertions[0]!.data as any).metadata = {
        dataSource: { type: "humanEdits" },
      };
      const builder = await Builder.withJsonAsync(manifest);

      // transform only ever sees/returns the flattened actions list, never the sibling fields.
      builder.updateActions((actions) => actions);

      const definition = builder.getManifestDefinition();
      const actionsAssertions = definition.assertions!.filter((a) =>
        a.label.startsWith("c2pa.actions"),
      );
      expect(actionsAssertions).toHaveLength(1);
      const data = actionsAssertions[0]!.data as any;
      expect(data.allActionsIncluded).toBe(true);
      expect(data.softwareAgents).toEqual([
        { name: "c2pa_test", version: "1.0.0" },
      ]);
      expect(data.templates).toEqual([{ action: "c2pa.edited" }]);
      expect(data.metadata).toEqual({ dataSource: { type: "humanEdits" } });
    });
  });
});
