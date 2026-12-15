import assert from "node:assert/strict";
import {
  hasAnyAdvancedCriteria,
  matchesAdvancedQuery,
  parseAdvancedQuery,
} from "./advanced-search";

// 1. Inline -exclude and "exact phrase" parsing
const q1 = parseAdvancedQuery('authority -subaru "unseen hand"');
assert.deepEqual(q1.includeTokens, ["authority"]);
assert.deepEqual(q1.excludeTokens, ["subaru"]);
assert.deepEqual(q1.phrases, ["unseen hand"]);
assert.equal(q1.rawClean, "authority");
assert.equal(hasAnyAdvancedCriteria(q1), true);

// 2. Structured extra fields merge cleanly with inline tokens
const q2 = parseAdvancedQuery("witch", "sloth, greed", "reinhard", "invisible providence");
assert.equal(q2.includeTokens.includes("witch"), true);
assert.equal(q2.includeTokens.includes("sloth"), true);
assert.equal(q2.includeTokens.includes("greed"), true);
assert.deepEqual(q2.excludeTokens, ["reinhard"]);
assert.deepEqual(q2.phrases, ["invisible providence"]);

// 3. Matching checks include, exclude, and exact phrase
const docMatch = "authority of sloth by petelgeuse using unseen hand".toLowerCase();
const docExcluded = "authority of sloth by subaru using unseen hand".toLowerCase();
const docMissingPhrase = "authority of sloth by petelgeuse hand unseen".toLowerCase();

assert.equal(matchesAdvancedQuery(docMatch, q1), true);
assert.equal(matchesAdvancedQuery(docExcluded, q1), false);
assert.equal(matchesAdvancedQuery(docMissingPhrase, q1), false);

// 4. Empty query matches everything when no exclude/phrase is present
const empty = parseAdvancedQuery("");
assert.equal(hasAnyAdvancedCriteria(empty), false);
assert.equal(matchesAdvancedQuery("anything", empty), true);

console.log("✓ lib/advanced-search.test.ts passed");
