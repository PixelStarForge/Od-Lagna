import assert from "node:assert/strict";
import { mergeOverlayEntries } from "./shard-client";

console.log("Running lib/shard-client.test.ts...");

const base = [
  { id: "0001", text: "original 1" },
  { id: "0002", text: "original 2" },
  { id: "0003", text: "original 3" },
];

const merged = mergeOverlayEntries(base, [
  { deleted: false, entry: { id: "0002", text: "edited 2" } },
  { deleted: true, entry: { id: "0003", text: "original 3" } },
  { deleted: false, entry: { id: "0004", text: "new 4" } },
  { deleted: true, entry: { id: "0005", text: "deleted new 5" } },
]);

assert.deepEqual(merged, [
  { id: "0004", text: "new 4" },
  { id: "0001", text: "original 1" },
  { id: "0002", text: "edited 2" },
]);

console.log("✓ mergeOverlayEntries create/update/soft-delete passed");
