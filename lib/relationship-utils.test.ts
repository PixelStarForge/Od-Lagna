import type { CharacterDetail, IfRouteConfig, RelationshipState } from "./schema";
import {
  DEFAULT_FOCUS_CHARACTER_ID,
  GRAPH_CENTER,
  getCanonArcRank,
  mergeCharactersWithOverlay,
  resolveRelationshipStates,
  buildEgoGraph,
  getIncomingRelationships,
  getCharacterInitials,
  computeEdgeCurve,
  validateRelationshipRefs,
  matchesBondFilter,
  nodeMatchesSearchQuery,
  computeCanonVsIfDiff,
  findShortestRelationshipPath,
} from "./relationship-utils";
import {
  characterSchema,
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TIERS,
  characterRelationshipSchema,
} from "./schema";
import { validateCharactersDirectory } from "../scripts/validate-content";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log("Running lib/relationship-utils.test.ts...\n");

// 0. Schema + cross-file validator edge cases (Task 1 verification)
console.log("0. Testing schema & validator edge cases...");
assert(RELATIONSHIP_TYPES.includes("husband") && RELATIONSHIP_TYPES.includes("wife"), "Expected husband/wife types");
assert(RELATIONSHIP_TIERS.length === 3, "Expected 3 tiers");
const base = { id: "a", name: "Alpha", arc: "arc-1", description: "desc" };
assert(characterSchema.parse(base).relationships.length === 0, "Expected default []");
assert(!characterRelationshipSchema.safeParse({ targetId: "b", states: [] }).success, "Expected empty states failure");
assert(
  !characterSchema.safeParse({
    ...base,
    relationships: [{ targetId: "a", states: [{ arc: "arc-1", type: "platonic", tier: "core" }] }],
  }).success,
  "Expected self-loop failure"
);
assert(
  !characterSchema.safeParse({
    ...base,
    relationships: [
      { targetId: "b", states: [{ arc: "arc-1", type: "platonic", tier: "core" }] },
      { targetId: "b", states: [{ arc: "arc-2", type: "friendship", tier: "core" }] },
    ],
  }).success,
  "Expected duplicate targetId failure"
);
assert(
  !characterSchema.safeParse({
    ...base,
    relationships: [
      {
        targetId: "b",
        states: [
          { arc: "arc-1", type: "crush", tier: "core" },
          { arc: "arc-1", type: "romantic", tier: "core" },
        ],
      },
    ],
  }).success,
  "Expected duplicate (arc, canon) failure"
);
assert(
  !characterSchema.safeParse({
    ...base,
    relationships: [
      {
        targetId: "b",
        states: [{ arc: "arc-1", type: "romantic", tags: ["ally", "ally"], tier: "core" }],
      },
    ],
  }).success,
  "Expected duplicate tags failure"
);
assert(
  !characterSchema.safeParse({
    ...base,
    relationships: [
      {
        targetId: "b",
        states: [{ arc: "arc-1", type: "romantic", tags: ["romantic"], tier: "core" }],
      },
    ],
  }).success,
  "Expected tag repeating primary type failure"
);

// Temp directory check for strict arc vs ifRoute validation
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "od-lagna-rel-val-"));
try {
  fs.writeFileSync(
    path.join(tmpDir, "alpha.json"),
    JSON.stringify({
      id: "alpha",
      name: "Alpha",
      arc: "arc-1",
      description: "desc",
      relationships: [
        {
          targetId: "missing-char",
          states: [{ arc: "if-sloth", type: "husband", tier: "core" }],
        },
      ],
    })
  );
  fs.writeFileSync(
    path.join(tmpDir, "beta.json"),
    JSON.stringify({
      id: "beta",
      name: "Beta",
      arc: "arc-1",
      description: "desc",
      relationships: [
        {
          targetId: "alpha",
          states: [{ arc: "arc-2", ifRoute: "scorpion-tales", type: "ally", tier: "close" }],
        },
      ],
    })
  );
  const valRes = validateCharactersDirectory(tmpDir);
  assert(!valRes.valid, "Expected invalid temp characters dir to fail");
  assert(
    valRes.errors.some((e) => e.includes('targetId "missing-char"')),
    "Expected missing targetId error"
  );
  assert(
    valRes.errors.some((e) => e.includes('Invalid relationship state arc "if-sloth"')),
    "Expected IF slug in state.arc error"
  );
  assert(
    valRes.errors.some((e) => e.includes('Invalid relationship state ifRoute "scorpion-tales"')),
    "Expected side-story slug in state.ifRoute error"
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log("✓ Schema & validator edge cases passed");

const IF_ROUTES: IfRouteConfig[] = [
  { slug: "if-sloth", name: "Sloth IF", type: "if", divergesFrom: "arc-3" },
  { slug: "if-greed", name: "Greed IF", type: "if", divergesFrom: "arc-4" },
  { slug: "if-lust", name: "Lust IF", type: "if", divergesFrom: null },
  { slug: "scorpion-tales", name: "Scorpion Tales", type: "side-story", divergesFrom: null },
];

// 1. Arc rank
assert(DEFAULT_FOCUS_CHARACTER_ID === "natsuki-subaru", "Expected default focus Subaru");
assert(getCanonArcRank("general") === 0, "Expected general -> 0");
assert(getCanonArcRank("arc-1") === 1, "Expected arc-1 -> 1");
assert(getCanonArcRank("arc-10") === 10, "Expected arc-10 -> 10");

// 2. Canon resolution & hasHiddenLaterStates
const evolvingStates: RelationshipState[] = [
  { arc: "arc-2", type: "acquaintance", tier: "outer", label: "Suspicious" },
  { arc: "arc-3", type: "friendship", tags: ["ally"], tier: "core", label: "Trusted" },
  { arc: "arc-3", ifRoute: "if-sloth", type: "husband", tier: "core", label: "Married" },
  { arc: "arc-5", type: "platonic", tier: "core", label: "Future bond" },
];
const resArc2 = resolveRelationshipStates({
  states: evolvingStates,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
});
assert(resArc2.active?.type === "acquaintance", "Expected arc-2 acquaintance");
assert(!resArc2.isIfOverride, "Expected canon state not IF override");
assert(resArc2.hasHiddenLaterStates === true, "Expected hidden later states notice at arc 2");
assert(resArc2.history.length === 1, "Expected 1 history item at arc 2");

const resArc6 = resolveRelationshipStates({
  states: evolvingStates,
  spoilerArc: 6,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
});
assert(resArc6.active?.type === "platonic", "Expected arc-5 platonic at cutoff 6");
assert(resArc6.hasHiddenLaterStates === false, "Expected no hidden later states at cutoff 6");
assert(resArc6.history.length === 3, "Expected 3 canon history items at cutoff 6");

// 3. IF-route divergence cap, null divergence & independent IF unlock
const postDivergenceOnly: RelationshipState[] = [
  { arc: "arc-4", type: "contract", tier: "core", label: "Post-divergence contract" },
];
const slothPostDiv = resolveRelationshipStates({
  states: postDivergenceOnly,
  spoilerArc: 6,
  allowedIfRoutes: ["if-sloth"],
  timelineMode: "if-sloth",
  ifRoutes: IF_ROUTES,
});
assert(slothPostDiv.active === null, "Expected Arc 4 canon bond NOT to leak into Sloth IF");

const slothOverrideLowArc = resolveRelationshipStates({
  states: evolvingStates,
  spoilerArc: 2,
  allowedIfRoutes: ["if-sloth"],
  timelineMode: "if-sloth",
  ifRoutes: IF_ROUTES,
});
assert(slothOverrideLowArc.active?.type === "husband", "Expected allowed if-sloth to unlock even at Arc 2");
assert(slothOverrideLowArc.isIfOverride === true, "Expected isIfOverride=true");
assert(slothOverrideLowArc.hasHiddenLaterStates === false, "Expected no hidden future canon notice in IF mode");

const lustFallback = resolveRelationshipStates({
  states: [
    { arc: "general", type: "relative", tier: "outer" },
    { arc: "arc-1", type: "romantic", tier: "core" },
  ],
  spoilerArc: 6,
  allowedIfRoutes: ["if-lust"],
  timelineMode: "if-lust",
  ifRoutes: IF_ROUTES,
});
assert(lustFallback.active?.type === "relative", "Expected null divergesFrom route to fall back only to general");
assert(!lustFallback.isIfOverride, "Expected canon fallback isIfOverride=false");

// 4. Overlay merging
const charA: CharacterDetail = {
  id: "natsuki-subaru",
  name: "Natsuki Subaru",
  arc: "arc-1",
  aliases: [],
  affiliation: [],
  description: "Hero",
  images: [],
  relationships: [
    {
      targetId: "emilia",
      states: [{ arc: "arc-1", type: "romantic", tier: "core" }],
    },
    {
      targetId: "ghost",
      states: [{ arc: "arc-1", type: "ally", tier: "outer" }],
    },
    {
      targetId: "shaula",
      states: [{ arc: "arc-6", type: "friendship", tier: "close" }],
    },
  ],
};
const charB: CharacterDetail = {
  id: "emilia",
  name: "Emilia",
  arc: "arc-1",
  aliases: [],
  affiliation: [],
  description: "Heroine",
  images: [],
  relationships: [
    {
      targetId: "natsuki-subaru",
      states: [{ arc: "arc-1", type: "platonic", tier: "core" }],
    },
  ],
};
const charIncomingOnly: CharacterDetail = {
  id: "petra",
  name: "Petra Leyte",
  arc: "arc-2",
  aliases: [],
  affiliation: [],
  description: "Maid",
  images: [],
  relationships: [
    {
      targetId: "natsuki-subaru",
      states: [{ arc: "arc-2", type: "crush", tier: "close" }],
    },
  ],
};
const charSpoiled: CharacterDetail = {
  id: "shaula",
  name: "Shaula",
  arc: "arc-6",
  aliases: [],
  affiliation: [],
  description: "Sage apprentice",
  images: [],
  relationships: [],
};
const charGhost: CharacterDetail = {
  id: "ghost",
  name: "Ghost Deleted",
  arc: "arc-1",
  aliases: [],
  affiliation: [],
  description: "Deleted",
  images: [],
  relationships: [],
};

const merged = mergeCharactersWithOverlay(
  [charA, charB, charIncomingOnly, charSpoiled, charGhost],
  [{ deleted: true, entry: charGhost }]
);
assert(merged.every((c) => c.id !== "ghost"), "Expected soft-deleted char removed");

// 5. buildEgoGraph: asymmetry, incoming-only, spoiled hiding, dangling target, disallowed mode
const ego = buildEgoGraph({
  focusId: "natsuki-subaru",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "if-sloth",
  ifRoutes: IF_ROUTES,
  familyFilter: "all",
});
assert(ego.activeTimelineMode === "canon", "Expected disallowed mode fallback to canon");
assert(ego.blockedTimelineMode === "if-sloth", "Expected blockedTimelineMode reported");
assert(ego.nodes.some((n) => n.character.id === "emilia"), "Expected emilia visible");
assert(ego.nodes.some((n) => n.character.id === "petra"), "Expected incoming-only petra visible");
assert(!ego.nodes.some((n) => n.character.id === "shaula"), "Expected arc-6 shaula hidden at arc 2");
assert(!ego.nodes.some((n) => n.character.id === "ghost"), "Expected deleted ghost ignored");

const emiliaNode = ego.nodes.find((n) => n.character.id === "emilia")!;
assert(emiliaNode.outgoing.active?.type === "romantic", "Expected outgoing romantic");
assert(emiliaNode.incoming.active?.type === "platonic", "Expected incoming platonic");
assert(emiliaNode.ring === 1, "Expected emilia on ring 1 (core)");

const petraNode = ego.nodes.find((n) => n.character.id === "petra")!;
assert(petraNode.outgoing.active === null, "Expected no outgoing to petra");
assert(petraNode.incoming.active?.type === "crush", "Expected incoming crush from petra");
assert(petraNode.ring === 2, "Expected petra on ring 2 (close)");

// Family filter keeps counts unfiltered while hiding non-matching nodes
const romanticFiltered = buildEgoGraph({
  focusId: "natsuki-subaru",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
  familyFilter: "romantic",
});
assert(romanticFiltered.familyCounts.all === 2, "Expected unfiltered all count=2");
assert(romanticFiltered.familyCounts.bond === 1, "Expected unfiltered bond count=1 (emilia incoming)");
assert(romanticFiltered.nodes.length === 2, "Expected both emilia (outgoing romantic) and petra (incoming crush)");

const bondFiltered = buildEgoGraph({
  focusId: "natsuki-subaru",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
  familyFilter: "bond",
});
assert(bondFiltered.nodes.length === 1 && bondFiltered.nodes[0].character.id === "emilia", "Expected only emilia for bond filter");

// 6. Dynamic radius expansion when ring 2 has >14 nodes
const manyChars: CharacterDetail[] = [
  {
    id: "center",
    name: "Center",
    arc: "arc-1",
    aliases: [],
    affiliation: [],
    description: "Center",
    images: [],
    relationships: Array.from({ length: 16 }, (_, i) => ({
      targetId: `n-${i}`,
      states: [{ arc: "arc-1", type: "ally" as const, tier: "close" as const }],
    })),
  },
  ...Array.from({ length: 16 }, (_, i) => ({
    id: `n-${i}`,
    name: `Neighbor ${String(i).padStart(2, "0")}`,
    arc: "arc-1",
    aliases: [],
    affiliation: [],
    description: "Neighbor",
    images: [],
    relationships: [],
  })),
];
const crowded = buildEgoGraph({
  focusId: "center",
  characters: manyChars,
  spoilerArc: 5,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
  familyFilter: "all",
});
assert(crowded.ringRadii[2] > 345, `Expected ring 2 radius to expand >345, got ${crowded.ringRadii[2]}`);
for (let i = 0; i < crowded.nodes.length; i++) {
  for (let j = i + 1; j < crowded.nodes.length; j++) {
    const a = crowded.nodes[i];
    const b = crowded.nodes[j];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    assert(dist >= a.radius + b.radius, `Expected no overlap between ${a.character.id} and ${b.character.id}`);
  }
}

// 7. Incoming lookup & initials
const incoming = getIncomingRelationships("natsuki-subaru", merged);
assert(incoming.length === 2, "Expected 2 incoming relationships to Subaru");
assert(getCharacterInitials("Natsuki Subaru") === "NS", "Expected NS");
assert(getCharacterInitials("Rem") === "RE", "Expected RE");
assert(getCharacterInitials("Roswaal L. Mathers") === "RM", "Expected RM");

// 8. computeEdgeCurve geometry
const curvePos = computeEdgeCurve({
  fromX: GRAPH_CENTER.x,
  fromY: GRAPH_CENTER.y,
  fromRadius: 44,
  toX: GRAPH_CENTER.x + 148,
  toY: GRAPH_CENTER.y,
  toRadius: 30,
  curveOffset: 14,
});
const curveNeg = computeEdgeCurve({
  fromX: GRAPH_CENTER.x,
  fromY: GRAPH_CENTER.y,
  fromRadius: 44,
  toX: GRAPH_CENTER.x + 148,
  toY: GRAPH_CENTER.y,
  toRadius: 30,
  curveOffset: -14,
});
assert(curvePos.midY !== curveNeg.midY, "Expected opposite offsets to produce distinct midpoints");
const endDist = Math.hypot(curvePos.endX - (GRAPH_CENTER.x + 148), curvePos.endY - GRAPH_CENTER.y);
assert(endDist >= 29.5, `Expected edge end outside target circle, got dist=${endDist}`);

// Vertical two-way staggered labels should not overlap (labelT = 0.34 on opposite directions)
const vertOut = computeEdgeCurve({
  fromX: 480,
  fromY: 360,
  fromRadius: 44,
  toX: 480,
  toY: 112,
  toRadius: 26,
  curveOffset: 16,
  labelT: 0.32,
});
const vertIn = computeEdgeCurve({
  fromX: 480,
  fromY: 112,
  fromRadius: 26,
  toX: 480,
  toY: 360,
  toRadius: 44,
  curveOffset: 16,
  labelT: 0.32,
});
const vertLabelGap = Math.hypot(vertOut.labelX - vertIn.labelX, vertOut.labelY - vertIn.labelY);
assert(vertLabelGap >= 40, `Expected staggered vertical labels well separated, got ${vertLabelGap}`);

// 9. validateRelationshipRefs (shared by Worker API)
const refErrors = validateRelationshipRefs({
  relationships: [
    {
      targetId: "ghost",
      states: [
        { arc: "if-sloth", ifRoute: "scorpion-tales", type: "ally", tier: "close" },
      ],
    },
  ],
  validCharacterIds: new Set(["natsuki-subaru", "emilia"]),
  validCanonArcSlugs: new Set(["general", "arc-1", "arc-2", "arc-3"]),
  validIfRouteSlugs: new Set(["if-sloth"]),
});
assert(refErrors.length === 3, `Expected 3 ref validation errors, got ${refErrors.length}: ${refErrors.join("; ")}`);

// 10. Bond symmetry filters, search match, Canon vs IF diff & BFS shortest path
const asymFilterGraph = buildEgoGraph({
  focusId: "natsuki-subaru",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
  familyFilter: "all",
  bondFilter: "asymmetric",
});
assert(
  asymFilterGraph.nodes.length === 1 && asymFilterGraph.nodes[0].character.id === "emilia",
  "Expected asymmetric filter to return only emilia (romantic vs platonic)"
);
const oneWayGraph = buildEgoGraph({
  focusId: "natsuki-subaru",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
  familyFilter: "all",
  bondFilter: "one-way",
});
assert(
  oneWayGraph.nodes.length === 1 && oneWayGraph.nodes[0].character.id === "petra",
  "Expected one-way filter to return only petra"
);
assert(matchesBondFilter(emiliaNode, "two-way"), "Expected emilia two-way");
assert(matchesBondFilter(petraNode, "one-way"), "Expected petra one-way");
assert(nodeMatchesSearchQuery(emiliaNode, "platonic"), "Expected search to match incoming type");
assert(!nodeMatchesSearchQuery(emiliaNode, "nonexistent"), "Expected non-match false");

// Shortest path across two hops: petra -> natsuki-subaru -> emilia
const pathFound = findShortestRelationshipPath({
  fromId: "petra",
  toId: "emilia",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
});
assert(pathFound !== null && pathFound.length === 3, `Expected 3-node path, got ${pathFound?.length}`);
assert(pathFound![1].character.id === "natsuki-subaru", "Expected Subaru in middle of path");

// Spoiled target unreachable at Arc 2
const pathSpoiled = findShortestRelationshipPath({
  fromId: "petra",
  toId: "shaula",
  characters: merged,
  spoilerArc: 2,
  allowedIfRoutes: [],
  timelineMode: "canon",
  ifRoutes: IF_ROUTES,
});
assert(pathSpoiled === null, "Expected spoiled Arc 6 target unreachable at Arc 2");

// Canon vs IF diff
const diffChars: CharacterDetail[] = [
  {
    id: "natsuki-subaru",
    name: "Natsuki Subaru",
    arc: "arc-1",
    aliases: [],
    affiliation: [],
    description: "Hero",
    images: [],
    relationships: [
      {
        targetId: "rem",
        states: [
          { arc: "arc-3", type: "romantic", tier: "core" },
          { arc: "arc-3", ifRoute: "if-sloth", type: "husband", tier: "core" },
        ],
      },
      {
        targetId: "emilia",
        states: [{ arc: "arc-1", type: "crush", tier: "core" }],
      },
    ],
  },
  {
    id: "rem",
    name: "Rem",
    arc: "arc-2",
    aliases: [],
    affiliation: [],
    description: "Maid",
    images: [],
    relationships: [
      {
        targetId: "natsuki-subaru",
        states: [
          { arc: "arc-3", type: "romantic", tier: "core" },
          { arc: "arc-3", ifRoute: "if-sloth", type: "wife", tier: "core" },
        ],
      },
    ],
  },
  {
    id: "emilia",
    name: "Emilia",
    arc: "arc-1",
    aliases: [],
    affiliation: [],
    description: "Heroine",
    images: [],
    relationships: [],
  },
];
const diffRes = computeCanonVsIfDiff({
  focusId: "natsuki-subaru",
  characters: diffChars,
  spoilerArc: 4,
  allowedIfRoutes: ["if-sloth"],
  ifMode: "if-sloth",
  ifRoutes: IF_ROUTES,
});
assert(diffRes.statusById["rem"] === "changed", "Expected rem marked changed in Sloth IF diff");
assert(diffRes.statusById["emilia"] === "unchanged", "Expected emilia unchanged in Sloth IF diff");
assert(diffRes.changedCount === 1, "Expected changedCount=1");

console.log("✓ ALL RELATIONSHIP UTILS TESTS PASSED!");
