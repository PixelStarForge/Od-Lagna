import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  applyMediaSyncPlan,
  type MediaManifest,
  type PendingMediaRecord,
  type RemovedMediaRecord,
} from "./sync-remote-media";

function makeTempMediaDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "od-lagna-media-test-"));
}

function readManifest(mediaDir: string): MediaManifest {
  const raw = fs.readFileSync(path.join(mediaDir, "public", "manifest.json"), "utf-8");
  return JSON.parse(raw) as MediaManifest;
}

const WEBP_ID = "bbbbbbbbbbbbbbbb";
const GIF_ID = "aaaaaaaaaaaaaaaa";
const REMOVED_ID = "cccccccccccccccc";
const MISSING_REMOVED_ID = "dddddddddddddddd";

// Minimal valid magic-byte fixtures
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x04, 0x00, 0x00, 0x00, // size
  0x57, 0x45, 0x42, 0x50, // WEBP
]);
const WEBP_THUMB_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46,
  0x04, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
  0x01,
]);
const GIF89_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01]);
const GIF87_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01]);

async function runTests() {
  console.log("Running scripts/sync-remote-media.test.ts...\n");

  // 1. Pending WebP and animated GIF write expected filenames, _headers, and sorted manifest.json
  {
    console.log("1. Testing pending WebP + animated GIF write and sorted manifest...");
    const mediaDir = makeTempMediaDir();
    try {
      const pending: PendingMediaRecord[] = [
        {
          mediaId: WEBP_ID,
          format: "webp",
          width: 1200,
          height: 800,
          dominantColor: "#112233",
          hasAlpha: false,
          fullSize: 4,
          thumbSize: 3,
          creditName: "Artist B",
          creditUrl: "https://example.com/b",
          sourceLabel: "Source B",
          sourceUrl: "https://example.com/source-b",
          sourceType: "official",
        },
        {
          mediaId: GIF_ID,
          format: "gif",
          width: 640,
          height: 360,
          dominantColor: "#445566",
          hasAlpha: true,
          fullSize: 6,
          thumbSize: 3,
          creditName: null,
          creditUrl: null,
          sourceLabel: null,
          sourceUrl: null,
          sourceType: "other",
        },
      ];

      const calls: string[] = [];
      const blobMap: Record<string, Uint8Array> = {
        [`${WEBP_ID}:full`]: WEBP_BYTES,
        [`${WEBP_ID}:thumb`]: WEBP_THUMB_BYTES,
        [`${GIF_ID}:full`]: GIF89_BYTES,
        [`${GIF_ID}:thumb`]: WEBP_THUMB_BYTES,
      };

      const result = await applyMediaSyncPlan({
        mediaDir,
        pending,
        removed: [],
        fetchBlob: async (mediaId, variant) => {
          calls.push(`${mediaId}:${variant}`);
          return blobMap[`${mediaId}:${variant}`];
        },
      });

      assert.deepEqual(
        result.written.sort(),
        [
          `v1/${GIF_ID}-full.gif`,
          `v1/${GIF_ID}-thumb.webp`,
          `v1/${WEBP_ID}-full.webp`,
          `v1/${WEBP_ID}-thumb.webp`,
        ].sort()
      );
      assert.deepEqual(result.skipped, []);
      assert.deepEqual(result.deleted, []);
      assert.equal(result.manifestCount, 2);
      assert.equal(calls.length, 4);

      // Verify bytes written verbatim
      assert.deepEqual(
        new Uint8Array(fs.readFileSync(path.join(mediaDir, "public", "v1", `${GIF_ID}-full.gif`))),
        blobMap[`${GIF_ID}:full`]
      );
      assert.deepEqual(
        new Uint8Array(fs.readFileSync(path.join(mediaDir, "public", "v1", `${GIF_ID}-thumb.webp`))),
        blobMap[`${GIF_ID}:thumb`]
      );
      assert.deepEqual(
        new Uint8Array(fs.readFileSync(path.join(mediaDir, "public", "v1", `${WEBP_ID}-full.webp`))),
        blobMap[`${WEBP_ID}:full`]
      );

      // Verify manifest keys sorted by mediaId
      const manifest = readManifest(mediaDir);
      assert.equal(manifest.version, 1);
      assert.ok(manifest.updatedAt);
      assert.deepEqual(Object.keys(manifest.assets), [GIF_ID, WEBP_ID]);
      assert.equal(manifest.assets[GIF_ID].fullPath, `v1/${GIF_ID}-full.gif`);
      assert.equal(manifest.assets[GIF_ID].thumbPath, `v1/${GIF_ID}-thumb.webp`);
      assert.equal(manifest.assets[GIF_ID].creditName, null);
      assert.equal(manifest.assets[WEBP_ID].fullPath, `v1/${WEBP_ID}-full.webp`);
      assert.equal(manifest.assets[WEBP_ID].creditName, "Artist B");

      // Verify default _headers created when missing
      const headersContent = fs.readFileSync(path.join(mediaDir, "public", "_headers"), "utf-8");
      assert.ok(headersContent.includes("/v1/*"));
      assert.ok(headersContent.includes("max-age=31536000, immutable"));
      assert.ok(headersContent.includes("/manifest.json"));
      assert.ok(headersContent.includes("max-age=60"));
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 2. Existing identical hash file is skipped (not overwritten) and existing _headers untouched
  {
    console.log("2. Testing skip on existing file and preserving existing _headers...");
    const mediaDir = makeTempMediaDir();
    try {
      const publicDir = path.join(mediaDir, "public");
      const v1Dir = path.join(publicDir, "v1");
      fs.mkdirSync(v1Dir, { recursive: true });

      const existingFullBytes = new Uint8Array([9, 9, 9, 9]);
      fs.writeFileSync(path.join(v1Dir, `${WEBP_ID}-full.webp`), existingFullBytes);

      const customHeaders = "# custom headers\n/v1/*\n  X-Custom: keep-me\n";
      fs.writeFileSync(path.join(publicDir, "_headers"), customHeaders, "utf-8");

      const calls: string[] = [];
      const result = await applyMediaSyncPlan({
        mediaDir,
        pending: [
          {
            mediaId: WEBP_ID,
            format: "webp",
            width: 800,
            height: 600,
            fullSize: 4,
            thumbSize: 2,
          },
        ],
        removed: [],
        fetchBlob: async (mediaId, variant) => {
          calls.push(`${mediaId}:${variant}`);
          return WEBP_THUMB_BYTES;
        },
      });

      assert.deepEqual(result.skipped, [`v1/${WEBP_ID}-full.webp`]);
      assert.deepEqual(result.written, [`v1/${WEBP_ID}-thumb.webp`]);
      assert.deepEqual(calls, [`${WEBP_ID}:thumb`]);

      // Original file content must NOT be overwritten
      assert.deepEqual(
        new Uint8Array(fs.readFileSync(path.join(v1Dir, `${WEBP_ID}-full.webp`))),
        existingFullBytes
      );
      // Existing _headers must NOT be overwritten
      assert.equal(fs.readFileSync(path.join(publicDir, "_headers"), "utf-8"), customHeaders);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 3. Removed item deletes both variants, updates manifest, ignores already-missing files
  {
    console.log("3. Testing removed items delete files, drop manifest entries, ignore ENOENT...");
    const mediaDir = makeTempMediaDir();
    try {
      const publicDir = path.join(mediaDir, "public");
      const v1Dir = path.join(publicDir, "v1");
      fs.mkdirSync(v1Dir, { recursive: true });

      fs.writeFileSync(path.join(v1Dir, `${REMOVED_ID}-full.gif`), new Uint8Array([1, 2]));
      fs.writeFileSync(path.join(v1Dir, `${REMOVED_ID}-thumb.webp`), new Uint8Array([3, 4]));
      fs.writeFileSync(path.join(v1Dir, `${WEBP_ID}-full.webp`), new Uint8Array([5, 6]));
      fs.writeFileSync(path.join(v1Dir, `${WEBP_ID}-thumb.webp`), new Uint8Array([7, 8]));

      const seedManifest: MediaManifest = {
        version: 1,
        updatedAt: "2026-12-25T00:00:00.000Z",
        assets: {
          [REMOVED_ID]: {
            format: "gif",
            width: 100,
            height: 100,
            dominantColor: null,
            hasAlpha: false,
            fullSize: 2,
            thumbSize: 2,
            fullPath: `v1/${REMOVED_ID}-full.gif`,
            thumbPath: `v1/${REMOVED_ID}-thumb.webp`,
            creditName: null,
            creditUrl: null,
            sourceLabel: null,
            sourceUrl: null,
            sourceType: "other",
            syncedAt: "2026-12-25T00:00:00.000Z",
          },
          [WEBP_ID]: {
            format: "webp",
            width: 200,
            height: 200,
            dominantColor: "#000000",
            hasAlpha: false,
            fullSize: 2,
            thumbSize: 2,
            fullPath: `v1/${WEBP_ID}-full.webp`,
            thumbPath: `v1/${WEBP_ID}-thumb.webp`,
            creditName: "Keep Artist",
            creditUrl: null,
            sourceLabel: null,
            sourceUrl: null,
            sourceType: "fanart",
            syncedAt: "2026-12-25T00:00:00.000Z",
          },
        },
      };
      fs.writeFileSync(
        path.join(publicDir, "manifest.json"),
        JSON.stringify(seedManifest, null, 2) + "\n",
        "utf-8"
      );

      const removed: RemovedMediaRecord[] = [
        { mediaId: REMOVED_ID, format: "gif" },
        { mediaId: MISSING_REMOVED_ID, format: "webp" },
      ];

      const result = await applyMediaSyncPlan({
        mediaDir,
        pending: [],
        removed,
        fetchBlob: async () => {
          throw new Error("fetchBlob must not be called for removals");
        },
      });

      assert.deepEqual(
        result.deleted.sort(),
        [`v1/${REMOVED_ID}-full.gif`, `v1/${REMOVED_ID}-thumb.webp`].sort()
      );
      assert.equal(result.manifestCount, 1);
      assert.equal(fs.existsSync(path.join(v1Dir, `${REMOVED_ID}-full.gif`)), false);
      assert.equal(fs.existsSync(path.join(v1Dir, `${REMOVED_ID}-thumb.webp`)), false);
      assert.equal(fs.existsSync(path.join(v1Dir, `${WEBP_ID}-full.webp`)), true);

      const manifest = readManifest(mediaDir);
      assert.deepEqual(Object.keys(manifest.assets), [WEBP_ID]);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 4. Empty pending + removed lists produce zero writes and keep manifest intact
  {
    console.log("4. Testing empty pending + removed leaves disk untouched...");
    const mediaDir = makeTempMediaDir();
    try {
      const publicDir = path.join(mediaDir, "public");
      fs.mkdirSync(publicDir, { recursive: true });
      const originalManifestRaw = JSON.stringify(
        {
          version: 1,
          updatedAt: "2026-12-25T00:00:00Z",
          assets: {
            [WEBP_ID]: {
              format: "webp",
              width: 10,
              height: 10,
              dominantColor: null,
              hasAlpha: false,
              fullSize: 1,
              thumbSize: 1,
              fullPath: `v1/${WEBP_ID}-full.webp`,
              thumbPath: `v1/${WEBP_ID}-thumb.webp`,
              creditName: null,
              creditUrl: null,
              sourceLabel: null,
              sourceUrl: null,
              sourceType: "other",
              syncedAt: "2026-12-25T00:00:00Z",
            },
          },
        },
        null,
        2
      );
      const manifestPath = path.join(publicDir, "manifest.json");
      fs.writeFileSync(manifestPath, originalManifestRaw, "utf-8");

      const result = await applyMediaSyncPlan({
        mediaDir,
        pending: [],
        removed: [],
        fetchBlob: async () => {
          throw new Error("fetchBlob must not be called when empty");
        },
      });

      assert.deepEqual(result, {
        written: [],
        skipped: [],
        deleted: [],
        manifestCount: 1,
      });
      assert.equal(fs.readFileSync(manifestPath, "utf-8"), originalManifestRaw);
      assert.equal(fs.existsSync(path.join(publicDir, "v1")), false);
      assert.equal(fs.existsSync(path.join(publicDir, "_headers")), false);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 5. Rejects invalid mediaId (prevents path traversal)
  {
    console.log("5. Testing invalid mediaId rejection...");
    const mediaDir = makeTempMediaDir();
    try {
      await assert.rejects(
        () =>
          applyMediaSyncPlan({
            mediaDir,
            pending: [
              {
                mediaId: "../evil",
                format: "webp",
                width: 1,
                height: 1,
                fullSize: 1,
                thumbSize: 1,
              },
            ],
            removed: [],
            fetchBlob: async () => new Uint8Array([1]),
          }),
        /Invalid mediaId/
      );
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 6. Removal wins if an ID appears in both pending and removed
  {
    console.log("6. Testing removal wins over pending for same mediaId...");
    const mediaDir = makeTempMediaDir();
    try {
      const result = await applyMediaSyncPlan({
        mediaDir,
        pending: [
          {
            mediaId: REMOVED_ID,
            format: "webp",
            width: 10,
            height: 10,
            fullSize: 1,
            thumbSize: 1,
          },
        ],
        removed: [{ mediaId: REMOVED_ID, format: "webp" }],
        fetchBlob: async () => {
          throw new Error("Should not fetch blob for removed item");
        },
      });

      assert.deepEqual(result.written, []);
      assert.equal(result.manifestCount, 0);
      assert.deepEqual(Object.keys(readManifest(mediaDir).assets), []);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 7. Corrupt or malformed manifest.json throws instead of silently wiping
  {
    console.log("7. Testing corrupt/invalid manifest.json throws instead of wiping...");
    const mediaDir = makeTempMediaDir();
    try {
      const publicDir = path.join(mediaDir, "public");
      fs.mkdirSync(publicDir, { recursive: true });
      const manifestPath = path.join(publicDir, "manifest.json");

      const corruptRaw = "{not valid json";
      fs.writeFileSync(manifestPath, corruptRaw, "utf-8");
      await assert.rejects(
        () =>
          applyMediaSyncPlan({
            mediaDir,
            pending: [
              {
                mediaId: WEBP_ID,
                format: "webp",
                width: 10,
                height: 10,
                fullSize: 1,
                thumbSize: 1,
              },
            ],
            removed: [],
            fetchBlob: async () => new Uint8Array([1]),
          }),
        /Corrupt manifest\.json/
      );
      assert.equal(fs.readFileSync(manifestPath, "utf-8"), corruptRaw);

      const badShapeRaw = JSON.stringify({ version: 1, assets: [] });
      fs.writeFileSync(manifestPath, badShapeRaw, "utf-8");
      await assert.rejects(
        () =>
          applyMediaSyncPlan({
            mediaDir,
            pending: [],
            removed: [],
            fetchBlob: async () => new Uint8Array([1]),
          }),
        /Invalid manifest\.json/
      );
      assert.equal(fs.readFileSync(manifestPath, "utf-8"), badShapeRaw);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  // 8. Empty (0-byte) and forged/non-WebP/non-GIF blobs throw before writing files or updating manifest.json
  {
    console.log("8. Testing empty and forged magic-byte blob rejection...");
    const mediaDir = makeTempMediaDir();
    try {
      const publicDir = path.join(mediaDir, "public");
      const v1Dir = path.join(publicDir, "v1");
      const manifestPath = path.join(publicDir, "manifest.json");

      const cases: Array<{
        label: string;
        format: "webp" | "gif";
        full: Uint8Array;
        thumb: Uint8Array;
        expectedError: RegExp;
      }> = [
        {
          label: "0-byte webp full",
          format: "webp",
          full: new Uint8Array([]),
          thumb: WEBP_THUMB_BYTES,
          expectedError: /empty blob/,
        },
        {
          label: "0-byte webp thumb",
          format: "webp",
          full: WEBP_BYTES,
          thumb: new Uint8Array([]),
          expectedError: /empty blob/,
        },
        {
          label: "forged html as webp full",
          format: "webp",
          full: new TextEncoder().encode("<html>502 Bad Gateway</html>"),
          thumb: WEBP_THUMB_BYTES,
          expectedError: /invalid WebP magic bytes/,
        },
        {
          label: "RIFF without WEBP signature",
          format: "webp",
          full: new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]),
          thumb: WEBP_THUMB_BYTES,
          expectedError: /invalid WebP magic bytes/,
        },
        {
          label: "forged png as webp thumb",
          format: "webp",
          full: WEBP_BYTES,
          thumb: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
          expectedError: /invalid WebP magic bytes/,
        },
        {
          label: "forged gif as webp full",
          format: "webp",
          full: GIF89_BYTES,
          thumb: WEBP_THUMB_BYTES,
          expectedError: /invalid WebP magic bytes/,
        },
        {
          label: "forged webp as gif full",
          format: "gif",
          full: WEBP_BYTES,
          thumb: WEBP_THUMB_BYTES,
          expectedError: /invalid GIF magic bytes/,
        },
        {
          label: "0-byte gif full",
          format: "gif",
          full: new Uint8Array([]),
          thumb: WEBP_THUMB_BYTES,
          expectedError: /empty blob/,
        },
        {
          label: "forged gif header GIF88a",
          format: "gif",
          full: new TextEncoder().encode("GIF88a\x01\x00"),
          thumb: WEBP_THUMB_BYTES,
          expectedError: /invalid GIF magic bytes/,
        },
      ];

      for (const c of cases) {
        await assert.rejects(
          () =>
            applyMediaSyncPlan({
              mediaDir,
              pending: [
                {
                  mediaId: WEBP_ID,
                  format: c.format,
                  width: 100,
                  height: 100,
                  fullSize: c.full.length,
                  thumbSize: c.thumb.length,
                },
              ],
              removed: [],
              fetchBlob: async (_id, variant) => (variant === "full" ? c.full : c.thumb),
            }),
          c.expectedError,
          `Expected rejection for ${c.label}`
        );

        assert.equal(
          fs.existsSync(path.join(v1Dir, `${WEBP_ID}-full.${c.format}`)),
          false,
          `Must not write full file on ${c.label}`
        );
        assert.equal(
          fs.existsSync(path.join(v1Dir, `${WEBP_ID}-thumb.webp`)),
          false,
          `Must not write thumb file on ${c.label}`
        );
        assert.equal(
          fs.existsSync(manifestPath),
          false,
          `Must not create/update manifest.json on ${c.label}`
        );
      }

      // GIF87a should be accepted as valid
      const okGif87 = await applyMediaSyncPlan({
        mediaDir,
        pending: [
          {
            mediaId: GIF_ID,
            format: "gif",
            width: 64,
            height: 64,
            fullSize: GIF87_BYTES.length,
            thumbSize: WEBP_THUMB_BYTES.length,
          },
        ],
        removed: [],
        fetchBlob: async (_id, variant) => (variant === "full" ? GIF87_BYTES : WEBP_THUMB_BYTES),
      });
      assert.equal(okGif87.written.length, 2);
      assert.equal(okGif87.manifestCount, 1);
    } finally {
      fs.rmSync(mediaDir, { recursive: true, force: true });
    }
  }

  console.log("\nAll sync-remote-media tests passed!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
