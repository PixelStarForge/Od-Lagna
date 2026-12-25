import assert from "node:assert/strict";
import {
  MEDIA_ROLES,
  MEDIA_SOURCE_TYPES,
  mediaImageSchema,
  characterSchema,
  timelineEventSchema,
  timelineIfEventSchema,
  timelineIfRouteSchema,
} from "./schema";
import {
  MEDIA_CDN_BASE,
  resolveImageUrl,
  filterVisibleImages,
  getPrimaryCharacterImage,
  getPrimaryEntityImage,
} from "./media-utils";

const VALID_ID = "0123456789abcdef";
const VALID_ID_2 = "fedcba9876543210";

// Constants exported
assert.ok(MEDIA_ROLES.includes("portrait"));
assert.ok(MEDIA_ROLES.includes("banner"));
assert.ok(MEDIA_ROLES.includes("gallery"));
assert.ok(MEDIA_SOURCE_TYPES.includes("official-ln"));
assert.ok(MEDIA_SOURCE_TYPES.includes("fanart"));

// 1. Managed image requires creditName and sourceUrl keys (missing fails; null passes; "" fails)
const validManagedWithValues = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 1200,
  height: 800,
  creditName: "Otsuka Shinichirou",
  sourceUrl: "https://example.com/source",
  arc: "arc-1",
});
assert.equal(validManagedWithValues.success, true, "Valid managed image should pass");
if (validManagedWithValues.success) {
  assert.equal(validManagedWithValues.data.format, "webp", "format should default to webp");
}

const validManagedWithNulls = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  format: "gif",
  width: 640,
  height: 360,
  creditName: null,
  sourceUrl: null,
  role: "banner",
  dominantColor: "#1a2b3c",
  focalPoint: { x: 0.5, y: 0.25 },
  hasAlpha: true,
  ifRoute: "if-greed",
  spoilerLabel: "Arc 4 appearance",
});
assert.equal(validManagedWithNulls.success, true, "Managed image with explicit nulls should pass");
if (validManagedWithNulls.success) {
  assert.equal(validManagedWithNulls.data.format, "gif");
  assert.equal(validManagedWithNulls.data.arc, "general");
}

const missingCreditNameKey = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 800,
  height: 600,
  sourceUrl: null,
});
assert.equal(missingCreditNameKey.success, false, "Managed image missing creditName key must fail");

const missingSourceUrlKey = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 800,
  height: 600,
  creditName: "Artist",
});
assert.equal(missingSourceUrlKey.success, false, "Managed image missing sourceUrl key must fail");

const emptyCreditName = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 800,
  height: 600,
  creditName: "",
  sourceUrl: null,
});
assert.equal(emptyCreditName.success, false, "Empty string creditName must fail");

const whitespaceCreditName = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 800,
  height: 600,
  creditName: "   ",
  sourceUrl: null,
});
assert.equal(whitespaceCreditName.success, false, "Whitespace-only creditName must fail");

const emptySourceUrl = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  width: 800,
  height: 600,
  creditName: null,
  sourceUrl: "",
});
assert.equal(emptySourceUrl.success, false, "Empty string sourceUrl must fail");

const missingDimensions = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  creditName: null,
  sourceUrl: null,
});
assert.equal(missingDimensions.success, false, "Managed image missing width/height must fail");

const badMediaId = mediaImageSchema.safeParse({
  mediaId: "not-a-hex-hash",
  width: 100,
  height: 100,
  creditName: null,
  sourceUrl: null,
});
assert.equal(badMediaId.success, false, "Invalid mediaId format must fail");

const managedWithLegacyUrl = mediaImageSchema.safeParse({
  mediaId: VALID_ID,
  url: "https://example.com/old.png",
  width: 100,
  height: 100,
  creditName: null,
  sourceUrl: null,
});
assert.equal(managedWithLegacyUrl.success, false, "Managed image with both mediaId and url must fail");

// 2. javascript: and data: URLs rejected on sourceUrl, creditUrl, and legacy url
for (const dangerousUrl of [
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "data:image/svg+xml,<svg/>",
  "ftp://example.com/file.png",
]) {
  const badSource = mediaImageSchema.safeParse({
    mediaId: VALID_ID,
    width: 100,
    height: 100,
    creditName: null,
    sourceUrl: dangerousUrl,
  });
  assert.equal(badSource.success, false, `sourceUrl must reject ${dangerousUrl}`);

  const badCredit = mediaImageSchema.safeParse({
    mediaId: VALID_ID,
    width: 100,
    height: 100,
    creditName: "Artist",
    creditUrl: dangerousUrl,
    sourceUrl: null,
  });
  assert.equal(badCredit.success, false, `creditUrl must reject ${dangerousUrl}`);

  const badLegacy = mediaImageSchema.safeParse({
    url: dangerousUrl,
  });
  assert.equal(badLegacy.success, false, `legacy url must reject ${dangerousUrl}`);
}

// 3. Neither mediaId nor url rejected; legacy url-only object passes
const neither = mediaImageSchema.safeParse({
  caption: "No image source",
  creditName: null,
  sourceUrl: null,
});
assert.equal(neither.success, false, "Record with neither mediaId nor url must fail");

const legacyOnly = mediaImageSchema.safeParse({
  url: "https://static.wikia.nocookie.net/rezero/example.png",
});
assert.equal(legacyOnly.success, true, "Legacy url-only object should pass");

const legacyEmptyCredit = mediaImageSchema.safeParse({
  url: "https://example.com/a.png",
  creditName: "",
});
assert.equal(legacyEmptyCredit.success, false, "Legacy empty creditName must fail");

const legacyEmptySource = mediaImageSchema.safeParse({
  url: "https://example.com/a.png",
  sourceUrl: "",
});
assert.equal(legacyEmptySource.success, false, "Legacy empty sourceUrl must fail");

const legacyEmptySourceLabel = mediaImageSchema.safeParse({
  url: "https://example.com/a.png",
  sourceLabel: "",
});
assert.equal(legacyEmptySourceLabel.success, false, "Legacy empty sourceLabel must fail");

// Entity schema extensions
const charWithImages = characterSchema.safeParse({
  id: "test-char",
  name: "Test",
  arc: "arc-1",
  description: "Desc",
  images: [
    {
      mediaId: VALID_ID,
      width: 400,
      height: 400,
      creditName: null,
      sourceUrl: null,
      role: "portrait",
    },
  ],
});
assert.equal(charWithImages.success, true, "characterSchema should accept images[]");

const evWithImages = timelineEventSchema.safeParse({
  id: "ev-1",
  eraId: "modern-era",
  name: "Event",
  approxStartDate: "Day 1",
  location: "Lugunica",
  topic: "Test",
  importance: 3,
  description: "Desc",
  images: [],
});
assert.equal(evWithImages.success, true, "timelineEventSchema should accept images[]");

const ifEvWithImages = timelineIfEventSchema.safeParse({
  id: "if-ev-1",
  name: "IF Event",
  approxStartDate: "Day 1",
  location: "Lugunica",
  description: "Desc",
});
assert.equal(ifEvWithImages.success, true, "timelineIfEventSchema should default images[]");
if (ifEvWithImages.success) {
  assert.deepEqual(ifEvWithImages.data.images, []);
}

const ifRouteImagesOnly = timelineIfRouteSchema.safeParse({
  slug: "test-if",
  name: "Test IF",
  kanjiTitle: "テスト",
  divergesFromEventId: "ev-1",
  divergencePoint: "Arc 1",
  direction: "up",
  approxDate: "Year 0",
  headline: "Headline",
  description: "Desc",
  href: "/stories/test-if",
  images: [
    {
      mediaId: VALID_ID,
      width: 1200,
      height: 630,
      creditName: null,
      sourceUrl: null,
      role: "banner",
    },
  ],
});
assert.equal(ifRouteImagesOnly.success, true, "timelineIfRouteSchema should allow omitting image when images[] is non-empty");

const ifRouteNoImages = timelineIfRouteSchema.safeParse({
  slug: "test-if-empty",
  name: "Test IF",
  kanjiTitle: "テスト",
  divergesFromEventId: "ev-1",
  divergencePoint: "Arc 1",
  direction: "up",
  approxDate: "Year 0",
  headline: "Headline",
  description: "Desc",
  href: "/stories/test-if",
  images: [],
});
assert.equal(ifRouteNoImages.success, false, "timelineIfRouteSchema should reject missing both image and images[]");

// 4. resolveImageUrl
assert.ok(MEDIA_CDN_BASE.startsWith("https://"), "MEDIA_CDN_BASE should be an https URL");
const pending = new Set([VALID_ID]);

assert.equal(
  resolveImageUrl({ mediaId: VALID_ID, format: "webp" }, "full", pending, "https://api.od-lagna.workers.dev"),
  `https://api.od-lagna.workers.dev/api/media/full/${VALID_ID}.webp`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID, format: "webp" }, "full", pending, "https://api.od-lagna.workers.dev/"),
  `https://api.od-lagna.workers.dev/api/media/full/${VALID_ID}.webp`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID, format: "gif" }, "full", pending, "https://api.example.com"),
  `https://api.example.com/api/media/full/${VALID_ID}.gif`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID, format: "gif" }, "thumb", pending, "https://api.example.com"),
  `https://api.example.com/api/media/thumb/${VALID_ID}.webp`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID, format: "webp" }, "full", pending),
  `/api/media/full/${VALID_ID}.webp`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID_2, format: "webp" }, "full", pending),
  `${MEDIA_CDN_BASE}/v1/${VALID_ID_2}-full.webp`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID_2, format: "gif" }, "full"),
  `${MEDIA_CDN_BASE}/v1/${VALID_ID_2}-full.gif`
);
assert.equal(
  resolveImageUrl({ mediaId: VALID_ID_2, format: "gif" }, "thumb"),
  `${MEDIA_CDN_BASE}/v1/${VALID_ID_2}-thumb.webp`
);
assert.equal(
  resolveImageUrl({ url: "https://example.com/legacy.png" }, "thumb", pending),
  "https://example.com/legacy.png"
);
assert.equal(
  resolveImageUrl({ url: "http://example.com/legacy.png" }, "full"),
  "http://example.com/legacy.png"
);
assert.equal(
  resolveImageUrl({ url: "/images/legacy.png" }, "full"),
  "/images/legacy.png"
);
for (const unsafeUrl of [
  "//evil.com/image.png",
  "/\\evil.com/image.png",
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "data:image/svg+xml,<svg/>",
  "vbscript:msgbox(1)",
  "ftp://example.com/legacy.png",
  "relative/path.png",
  "   ",
]) {
  assert.equal(
    resolveImageUrl({ url: unsafeUrl }, "full"),
    null,
    `resolveImageUrl must reject unsafe legacy url: ${unsafeUrl}`
  );
}
assert.equal(resolveImageUrl({}, "full"), null);

// 5. filterVisibleImages
const removed = new Set([VALID_ID]);
const mixedImages = [
  { mediaId: VALID_ID, width: 100, height: 100, creditName: null, sourceUrl: null, arc: "general" },
  { mediaId: VALID_ID_2, width: 100, height: 100, creditName: null, sourceUrl: null, arc: "general" },
  { url: "https://example.com/legacy.png", arc: "general" },
];
const visible = filterVisibleImages(mixedImages, removed);
assert.equal(visible.length, 2);
assert.equal(visible[0].mediaId, VALID_ID_2);
assert.equal(visible[1].url, "https://example.com/legacy.png");
assert.deepEqual(filterVisibleImages(undefined, removed), []);

// 6. getPrimaryCharacterImage
const charForPrimary = {
  image: "https://example.com/fallback.png",
  images: [
    {
      mediaId: VALID_ID,
      role: "portrait" as const,
      width: 400,
      height: 400,
      creditName: null,
      sourceUrl: null,
      arc: "arc-6",
    },
    {
      mediaId: VALID_ID_2,
      role: "gallery" as const,
      width: 800,
      height: 600,
      creditName: null,
      sourceUrl: null,
      arc: "arc-2",
    },
    {
      mediaId: "aaaaaaaaaaaaaaaa",
      role: "portrait" as const,
      width: 400,
      height: 400,
      creditName: null,
      sourceUrl: null,
      arc: "arc-1",
    },
  ],
};

// Without spoilerArc or removed: first portrait wins
assert.equal(getPrimaryCharacterImage(charForPrimary)?.mediaId, VALID_ID);
// With spoilerArc = "arc-3": skips arc-6 portrait, picks arc-1 portrait
assert.equal(getPrimaryCharacterImage(charForPrimary, { spoilerArc: "arc-3" })?.mediaId, "aaaaaaaaaaaaaaaa");
// With numeric string spoilerArc = "3": parses as 3 (not 0), picks arc-1 portrait
assert.equal(getPrimaryCharacterImage(charForPrimary, { spoilerArc: "3" })?.mediaId, "aaaaaaaaaaaaaaaa");
// With removedMediaIds removing arc-1 portrait and spoilerArc = 3: picks arc-2 gallery
assert.equal(
  getPrimaryCharacterImage(charForPrimary, {
    spoilerArc: 3,
    removedMediaIds: new Set(["aaaaaaaaaaaaaaaa"]),
  })?.mediaId,
  VALID_ID_2
);
// With spoilerArc = "arc-1" and arc-1 portrait removed: falls back to legacy image
assert.equal(
  getPrimaryCharacterImage(charForPrimary, {
    spoilerArc: "arc-1",
    removedMediaIds: new Set(["aaaaaaaaaaaaaaaa"]),
  })?.url,
  "https://example.com/fallback.png"
);
// IF route filtering
const charWithIfPortrait = {
  images: [
    {
      mediaId: VALID_ID,
      role: "portrait" as const,
      width: 400,
      height: 400,
      creditName: null,
      sourceUrl: null,
      arc: "arc-3",
      ifRoute: "if-sloth",
    },
    {
      mediaId: VALID_ID_2,
      role: "portrait" as const,
      width: 400,
      height: 400,
      creditName: null,
      sourceUrl: null,
      arc: "arc-1",
    },
  ],
};
assert.equal(
  getPrimaryCharacterImage(charWithIfPortrait, {
    spoilerArc: 6,
    allowedIfRoutes: new Set<string>(),
  })?.mediaId,
  VALID_ID_2
);
assert.equal(
  getPrimaryCharacterImage(charWithIfPortrait, {
    spoilerArc: 6,
    allowedIfRoutes: ["if-sloth"],
  })?.mediaId,
  VALID_ID
);

// 7. getPrimaryEntityImage
const entity = {
  arc: "arc-2",
  image: "https://example.com/entity-legacy.png",
  images: [
    {
      mediaId: VALID_ID_2,
      role: "gallery" as const,
      width: 800,
      height: 600,
      creditName: null,
      sourceUrl: null,
      arc: "arc-2",
    },
    {
      mediaId: VALID_ID,
      role: "banner" as const,
      width: 1200,
      height: 630,
      creditName: null,
      sourceUrl: null,
      arc: "arc-2",
    },
  ],
};
assert.equal(getPrimaryEntityImage(entity)?.mediaId, VALID_ID);
assert.equal(getPrimaryEntityImage(entity, "banner", { removedMediaIds: new Set([VALID_ID]) })?.mediaId, VALID_ID_2);
assert.equal(
  getPrimaryEntityImage(entity, "banner", { removedMediaIds: new Set([VALID_ID, VALID_ID_2]) })?.url,
  "https://example.com/entity-legacy.png"
);
assert.equal(getPrimaryEntityImage({ arc: "general" }), null);

console.log("✓ lib/media-utils.test.ts passed");
