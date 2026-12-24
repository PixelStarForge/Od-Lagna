import { isArcSpoiler } from "./arc-utils";
import {
  RELATIONSHIP_FAMILIES,
  RELATIONSHIP_TIER_META,
  getRelationshipFamily,
  type RelationshipFamily,
} from "./relationship-meta";
import type { CharacterDetail, IfRouteConfig, RelationshipState } from "./schema";

export const DEFAULT_FOCUS_CHARACTER_ID = "natsuki-subaru";

export const GRAPH_VIEWBOX = { width: 1200, height: 900 } as const;
export const GRAPH_CENTER = { x: 600, y: 450 } as const;

export const CENTER_NODE_RADIUS = 50;
export const RING_NODE_RADII: Record<1 | 2 | 3, number> = {
  1: 36,
  2: 32,
  3: 27,
};
export const BASE_RING_RADII: Record<1 | 2 | 3, number> = {
  1: 205,
  2: 345,
  3: 470,
};

export interface RelationshipHistoryItem extends RelationshipState {
  isIfOverride: boolean;
}

export interface ResolvedDirection {
  active: RelationshipState | null;
  isIfOverride: boolean;
  history: RelationshipHistoryItem[];
  hasHiddenLaterStates: boolean;
}

export interface EgoGraphNode {
  character: CharacterDetail;
  ring: 1 | 2 | 3;
  x: number;
  y: number;
  radius: number;
  angle: number;
  outgoing: ResolvedDirection;
  incoming: ResolvedDirection;
  matchesIfOverride: boolean;
}

export type BondFilterMode = "all" | "two-way" | "asymmetric" | "one-way";

export interface RelationshipPathStep {
  character: CharacterDetail;
  outgoingFromPrev: ResolvedDirection | null;
  incomingFromNext: ResolvedDirection | null;
}

export type DiffStatus = "unchanged" | "changed" | "added";

export interface CanonVsIfDiff {
  statusById: Record<string, DiffStatus>;
  canonNodeById: Record<string, EgoGraphNode>;
  removedNodes: EgoGraphNode[];
  changedCount: number;
  addedCount: number;
  removedCount: number;
}

export interface EgoGraphData {
  focusCharacter: CharacterDetail | null;
  nodes: EgoGraphNode[];
  ringRadii: { 1: number; 2: number; 3: number };
  familyCounts: Record<RelationshipFamily | "all", number>;
  activeTimelineMode: string;
  blockedTimelineMode: string | null;
}

export interface CharacterOverlayPatch {
  id?: string;
  deleted?: boolean;
  entry: CharacterDetail;
}

export interface IncomingRelationshipRef {
  sourceId: string;
  sourceName: string;
  states: RelationshipState[];
}

export function getCanonArcRank(arcSlug: string): number {
  if (arcSlug === "general") return 0;
  const match = /^arc-(\d+)$/.exec(arcSlug);
  if (match) {
    return parseInt(match[1], 10);
  }
  return 0;
}

export function mergeCharactersWithOverlay(
  base: CharacterDetail[],
  edits?: CharacterOverlayPatch[]
): CharacterDetail[] {
  if (!edits || edits.length === 0) return base;
  const byId = new Map<string, CharacterDetail>();
  for (const ch of base) {
    byId.set(ch.id, ch);
  }
  for (const patch of edits) {
    const id = patch.id ?? patch.entry.id;
    if (patch.deleted) {
      byId.delete(id);
    } else {
      byId.set(id, {
        ...patch.entry,
        relationships: patch.entry.relationships ?? [],
      });
    }
  }
  return Array.from(byId.values());
}

export function resolveRelationshipStates(params: {
  states: RelationshipState[];
  spoilerArc: number;
  allowedIfRoutes: string[];
  timelineMode: string;
  ifRoutes: IfRouteConfig[];
}): ResolvedDirection {
  const { states, spoilerArc, allowedIfRoutes, timelineMode, ifRoutes } = params;
  if (!states || states.length === 0) {
    return { active: null, isIfOverride: false, history: [], hasHiddenLaterStates: false };
  }

  const isValidIfMode =
    timelineMode !== "canon" &&
    allowedIfRoutes.includes(timelineMode) &&
    ifRoutes.some((r) => r.slug === timelineMode && r.type === "if");

  const canonStates = states.filter((st) => !st.ifRoute);

  if (!isValidIfMode) {
    const visibleCanon = canonStates
      .filter((st) => getCanonArcRank(st.arc) <= spoilerArc)
      .sort((a, b) => getCanonArcRank(a.arc) - getCanonArcRank(b.arc));

    const hasHiddenLaterStates = canonStates.some((st) => getCanonArcRank(st.arc) > spoilerArc);
    const active = visibleCanon.length > 0 ? visibleCanon[visibleCanon.length - 1] : null;
    return {
      active,
      isIfOverride: false,
      history: visibleCanon.map((st) => ({ ...st, isIfOverride: false })),
      hasHiddenLaterStates,
    };
  }

  // IF mode: canon fallback capped by route's divergesFrom (or 0 / "general" only when null)
  const routeMeta = ifRoutes.find((r) => r.slug === timelineMode);
  const canonCap = routeMeta?.divergesFrom
    ? Math.min(spoilerArc, getCanonArcRank(routeMeta.divergesFrom))
    : 0;

  const fallbackCanon = canonStates
    .filter((st) => getCanonArcRank(st.arc) <= canonCap)
    .sort((a, b) => getCanonArcRank(a.arc) - getCanonArcRank(b.arc));

  const ifStates = states
    .filter((st) => st.ifRoute === timelineMode)
    .sort((a, b) => getCanonArcRank(a.arc) - getCanonArcRank(b.arc));

  const history: RelationshipHistoryItem[] = [
    ...fallbackCanon.map((st) => ({ ...st, isIfOverride: false })),
    ...ifStates.map((st) => ({ ...st, isIfOverride: true })),
  ];

  if (ifStates.length > 0) {
    return {
      active: ifStates[ifStates.length - 1],
      isIfOverride: true,
      history,
      hasHiddenLaterStates: false,
    };
  }

  const fallbackActive = fallbackCanon.length > 0 ? fallbackCanon[fallbackCanon.length - 1] : null;
  return {
    active: fallbackActive,
    isIfOverride: false,
    history,
    hasHiddenLaterStates: false,
  };
}

function getStateFamilies(state: RelationshipState | null): Set<RelationshipFamily> {
  const result = new Set<RelationshipFamily>();
  if (!state) return result;
  result.add(getRelationshipFamily(state.type));
  if (state.tags) {
    for (const tag of state.tags) {
      result.add(getRelationshipFamily(tag));
    }
  }
  return result;
}

function getNodeFamilies(outgoing: ResolvedDirection, incoming: ResolvedDirection): Set<RelationshipFamily> {
  const result = new Set<RelationshipFamily>();
  for (const f of getStateFamilies(outgoing.active)) result.add(f);
  for (const f of getStateFamilies(incoming.active)) result.add(f);
  return result;
}

function getPrimaryFamilyOrder(node: { outgoing: ResolvedDirection; incoming: ResolvedDirection }): number {
  const primary = node.outgoing.active?.type ?? node.incoming.active?.type;
  if (!primary) return RELATIONSHIP_FAMILIES.length;
  return RELATIONSHIP_FAMILIES.indexOf(getRelationshipFamily(primary));
}

function emptyFamilyCounts(): Record<RelationshipFamily | "all", number> {
  return {
    all: 0,
    romantic: 0,
    family: 0,
    bond: 0,
    loyalty: 0,
    conflict: 0,
    neutral: 0,
  };
}

export function buildEgoGraph(params: {
  focusId: string;
  characters: CharacterDetail[];
  spoilerArc: number;
  allowedIfRoutes: string[];
  timelineMode: string;
  ifRoutes: IfRouteConfig[];
  familyFilter: RelationshipFamily | "all";
  bondFilter?: BondFilterMode;
}): EgoGraphData {
  const {
    focusId,
    characters,
    spoilerArc,
    allowedIfRoutes,
    timelineMode,
    ifRoutes,
    familyFilter,
    bondFilter = "all",
  } = params;

  const isRequestedIf = timelineMode !== "canon";
  const isAllowedIf =
    isRequestedIf &&
    allowedIfRoutes.includes(timelineMode) &&
    ifRoutes.some((r) => r.slug === timelineMode && r.type === "if");

  const activeTimelineMode = isAllowedIf ? timelineMode : "canon";
  const blockedTimelineMode = isRequestedIf && !isAllowedIf ? timelineMode : null;

  const charById = new Map<string, CharacterDetail>();
  for (const ch of characters) {
    charById.set(ch.id, ch);
  }

  const focusCharacter = charById.get(focusId) ?? null;
  if (!focusCharacter) {
    return {
      focusCharacter: null,
      nodes: [],
      ringRadii: { ...BASE_RING_RADII },
      familyCounts: emptyFamilyCounts(),
      activeTimelineMode,
      blockedTimelineMode,
    };
  }

  // Collect candidate neighbor IDs from both outgoing and incoming edges
  const outgoingMap = new Map<string, RelationshipState[]>();
  for (const rel of focusCharacter.relationships ?? []) {
    if (rel.targetId !== focusId) {
      outgoingMap.set(rel.targetId, rel.states);
    }
  }

  const incomingMap = new Map<string, RelationshipState[]>();
  for (const ch of characters) {
    if (ch.id === focusId) continue;
    const relToFocus = (ch.relationships ?? []).find((r) => r.targetId === focusId);
    if (relToFocus) {
      incomingMap.set(ch.id, relToFocus.states);
    }
  }

  const candidateIds = new Set<string>([...outgoingMap.keys(), ...incomingMap.keys()]);

  interface RawNode {
    character: CharacterDetail;
    ring: 1 | 2 | 3;
    outgoing: ResolvedDirection;
    incoming: ResolvedDirection;
    families: Set<RelationshipFamily>;
    matchesIfOverride: boolean;
  }

  const allVisible: RawNode[] = [];
  const familyCounts = emptyFamilyCounts();

  for (const neighborId of candidateIds) {
    const neighbor = charById.get(neighborId);
    if (!neighbor) continue; // Ignore dangling / soft-deleted targetId

    const outgoing = resolveRelationshipStates({
      states: outgoingMap.get(neighborId) ?? [],
      spoilerArc,
      allowedIfRoutes,
      timelineMode: activeTimelineMode,
      ifRoutes,
    });
    const incoming = resolveRelationshipStates({
      states: incomingMap.get(neighborId) ?? [],
      spoilerArc,
      allowedIfRoutes,
      timelineMode: activeTimelineMode,
      ifRoutes,
    });

    if (!outgoing.active && !incoming.active) continue;

    const matchesIfOverride = outgoing.isIfOverride || incoming.isIfOverride;
    const isNeighborSpoiled = isArcSpoiler(neighbor.arc, spoilerArc, allowedIfRoutes);
    // In IF mode, an explicit allowed IF override unlocks the neighbor referenced by that IF bond
    if (isNeighborSpoiled && !matchesIfOverride) continue;

    const tiers: Array<1 | 2 | 3> = [];
    if (outgoing.active) tiers.push(RELATIONSHIP_TIER_META[outgoing.active.tier].ring);
    if (incoming.active) tiers.push(RELATIONSHIP_TIER_META[incoming.active.tier].ring);
    const ring = Math.min(...tiers) as 1 | 2 | 3;

    const families = getNodeFamilies(outgoing, incoming);
    familyCounts.all += 1;
    for (const fam of families) {
      familyCounts[fam] += 1;
    }

    allVisible.push({
      character: neighbor,
      ring,
      outgoing,
      incoming,
      families,
      matchesIfOverride,
    });
  }

  const filtered = allVisible.filter((item) => {
    if (familyFilter !== "all" && !item.families.has(familyFilter)) return false;
    if (bondFilter !== "all") {
      const hasOut = Boolean(item.outgoing.active);
      const hasIn = Boolean(item.incoming.active);
      if (bondFilter === "two-way" && !(hasOut && hasIn)) return false;
      if (bondFilter === "one-way" && !((hasOut && !hasIn) || (!hasOut && hasIn))) return false;
      if (
        bondFilter === "asymmetric" &&
        !(hasOut && hasIn && item.outgoing.active!.type !== item.incoming.active!.type)
      ) {
        return false;
      }
    }
    return true;
  });

  // Group by ring and sort deterministically
  const byRing: Record<1 | 2 | 3, RawNode[]> = { 1: [], 2: [], 3: [] };
  for (const item of filtered) {
    byRing[item.ring].push(item);
  }
  for (const ring of [1, 2, 3] as const) {
    byRing[ring].sort((a, b) => {
      const famDiff = getPrimaryFamilyOrder(a) - getPrimaryFamilyOrder(b);
      if (famDiff !== 0) return famDiff;
      return a.character.name.localeCompare(b.character.name);
    });
  }

  // Expand radii dynamically when rings get crowded so labels/nodes never overlap
  const ringRadii = { ...BASE_RING_RADII };
  const minCircumferenceSpacing = (r: 1 | 2 | 3) => RING_NODE_RADII[r] * 2 + 78;
  for (const ring of [1, 2, 3] as const) {
    const count = byRing[ring].length;
    if (count > 0) {
      const requiredR = (count * minCircumferenceSpacing(ring)) / (2 * Math.PI);
      if (requiredR > ringRadii[ring]) {
        ringRadii[ring] = Math.ceil(requiredR);
      }
    }
  }
  // Maintain minimum radial clearance between adjacent rings
  if (ringRadii[2] < ringRadii[1] + 128) ringRadii[2] = ringRadii[1] + 128;
  if (ringRadii[3] < ringRadii[2] + 118) ringRadii[3] = ringRadii[2] + 118;

  const nodes: EgoGraphNode[] = [];
  for (const ring of [1, 2, 3] as const) {
    const items = byRing[ring];
    const count = items.length;
    if (count === 0) continue;
    const step = (2 * Math.PI) / count;
    const stagger = ring === 2 ? step / 2 : ring === 3 ? step / 3 : 0;
    const r = ringRadii[ring];
    const nodeRadius = RING_NODE_RADII[ring];

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + stagger + i * step;
      const x = GRAPH_CENTER.x + r * Math.cos(angle);
      const y = GRAPH_CENTER.y + r * Math.sin(angle);
      const item = items[i];
      nodes.push({
        character: item.character,
        ring,
        x,
        y,
        radius: nodeRadius,
        angle,
        outgoing: item.outgoing,
        incoming: item.incoming,
        matchesIfOverride: item.matchesIfOverride,
      });
    }
  }

  return {
    focusCharacter,
    nodes,
    ringRadii,
    familyCounts,
    activeTimelineMode,
    blockedTimelineMode,
  };
}

export function getIncomingRelationships(
  targetId: string,
  characters: CharacterDetail[]
): IncomingRelationshipRef[] {
  const refs: IncomingRelationshipRef[] = [];
  for (const ch of characters) {
    if (ch.id === targetId) continue;
    const match = (ch.relationships ?? []).find((r) => r.targetId === targetId);
    if (match) {
      refs.push({
        sourceId: ch.id,
        sourceName: ch.name,
        states: match.states,
      });
    }
  }
  refs.sort((a, b) => a.sourceName.localeCompare(b.sourceName));
  return refs;
}

export function getCharacterInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0 && !p.endsWith("."));
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function computeEdgeCurve(params: {
  fromX: number;
  fromY: number;
  fromRadius: number;
  toX: number;
  toY: number;
  toRadius: number;
  curveOffset: number;
  labelT?: number;
}): { pathD: string; midX: number; midY: number; labelX: number; labelY: number; endX: number; endY: number } {
  const { fromX, fromY, fromRadius, toX, toY, toRadius, curveOffset, labelT = 0.5 } = params;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  // Perpendicular unit vector
  const nx = -uy;
  const ny = ux;

  // Trim start/end neatly just outside each node circle (leaving tiny gap for arrowhead at target)
  const startGap = fromRadius + 3;
  const endGap = toRadius + 6;
  const sx = fromX + ux * startGap;
  const sy = fromY + uy * startGap;
  const ex = toX - ux * endGap;
  const ey = toY - uy * endGap;

  // Midpoint & quadratic Bézier control point
  const chordMidX = (sx + ex) / 2;
  const chordMidY = (sy + ey) / 2;
  const cx = chordMidX + nx * curveOffset;
  const cy = chordMidY + ny * curveOffset;

  // Point on quadratic Bézier at t = 0.5
  const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

  // Label anchor point at parameter labelT
  const u = 1 - labelT;
  const labelX = u * u * sx + 2 * u * labelT * cx + labelT * labelT * ex;
  const labelY = u * u * sy + 2 * u * labelT * cy + labelT * labelT * ey;

  const pathD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  return { pathD, midX, midY, labelX, labelY, endX: ex, endY: ey };
}

export function matchesBondFilter(node: EgoGraphNode, mode: BondFilterMode): boolean {
  const hasOut = Boolean(node.outgoing.active);
  const hasIn = Boolean(node.incoming.active);
  if (mode === "all") return true;
  if (mode === "two-way") return hasOut && hasIn;
  if (mode === "one-way") return (hasOut && !hasIn) || (!hasOut && hasIn);
  if (mode === "asymmetric") {
    return hasOut && hasIn && node.outgoing.active!.type !== node.incoming.active!.type;
  }
  return true;
}

export function nodeMatchesSearchQuery(node: EgoGraphNode, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (node.character.name.toLowerCase().includes(q)) return true;
  if (node.character.id.toLowerCase().includes(q)) return true;
  const checkState = (st: RelationshipState | null) => {
    if (!st) return false;
    if (st.type.toLowerCase().includes(q)) return true;
    if (st.tags?.some((t) => t.toLowerCase().includes(q))) return true;
    if (st.label?.toLowerCase().includes(q)) return true;
    if (st.note?.toLowerCase().includes(q)) return true;
    return false;
  };
  return checkState(node.outgoing.active) || checkState(node.incoming.active);
}

function directionSignature(state: RelationshipState | null): string {
  if (!state) return "none";
  const tags = state.tags ? [...state.tags].sort().join(",") : "";
  return `${state.type}|${state.tier}|${tags}|${state.label ?? ""}`;
}

export function computeCanonVsIfDiff(params: {
  focusId: string;
  characters: CharacterDetail[];
  spoilerArc: number;
  allowedIfRoutes: string[];
  ifMode: string;
  ifRoutes: IfRouteConfig[];
}): CanonVsIfDiff {
  const { focusId, characters, spoilerArc, allowedIfRoutes, ifMode, ifRoutes } = params;
  const routeMeta = ifRoutes.find((r) => r.slug === ifMode);
  const canonCutoff = routeMeta?.divergesFrom
    ? Math.min(spoilerArc, getCanonArcRank(routeMeta.divergesFrom))
    : 0;

  const ifGraph = buildEgoGraph({
    focusId,
    characters,
    spoilerArc,
    allowedIfRoutes,
    timelineMode: ifMode,
    ifRoutes,
    familyFilter: "all",
  });
  const canonGraph = buildEgoGraph({
    focusId,
    characters,
    spoilerArc: canonCutoff,
    allowedIfRoutes,
    timelineMode: "canon",
    ifRoutes,
    familyFilter: "all",
  });

  const canonNodeById: Record<string, EgoGraphNode> = {};
  for (const n of canonGraph.nodes) {
    canonNodeById[n.character.id] = n;
  }

  const ifIds = new Set(ifGraph.nodes.map((n) => n.character.id));
  const statusById: Record<string, DiffStatus> = {};
  let changedCount = 0;
  let addedCount = 0;

  for (const n of ifGraph.nodes) {
    const canonMatch = canonNodeById[n.character.id];
    if (!canonMatch) {
      statusById[n.character.id] = "added";
      addedCount += 1;
      continue;
    }
    const outChanged =
      directionSignature(n.outgoing.active) !== directionSignature(canonMatch.outgoing.active);
    const inChanged =
      directionSignature(n.incoming.active) !== directionSignature(canonMatch.incoming.active);
    if (outChanged || inChanged) {
      statusById[n.character.id] = "changed";
      changedCount += 1;
    } else {
      statusById[n.character.id] = "unchanged";
    }
  }

  const removedNodes = canonGraph.nodes.filter((n) => !ifIds.has(n.character.id));

  return {
    statusById,
    canonNodeById,
    removedNodes,
    changedCount,
    addedCount,
    removedCount: removedNodes.length,
  };
}

export function findShortestRelationshipPath(params: {
  fromId: string;
  toId: string;
  characters: CharacterDetail[];
  spoilerArc: number;
  allowedIfRoutes: string[];
  timelineMode: string;
  ifRoutes: IfRouteConfig[];
}): RelationshipPathStep[] | null {
  const { fromId, toId, characters, spoilerArc, allowedIfRoutes, timelineMode, ifRoutes } = params;
  if (!fromId || !toId) return null;

  const charById = new Map<string, CharacterDetail>();
  for (const c of characters) charById.set(c.id, c);
  const startChar = charById.get(fromId);
  const endChar = charById.get(toId);
  if (!startChar || !endChar) return null;
  if (fromId === toId) {
    return [{ character: startChar, outgoingFromPrev: null, incomingFromNext: null }];
  }

  // BFS over undirected spoiler-safe active connections
  const visited = new Set<string>([fromId]);
  const parent = new Map<string, { prevId: string; edgeOut: ResolvedDirection; edgeIn: ResolvedDirection }>();
  const queue: string[] = [fromId];

  // Cache adjacency per visited character
  const graphCache = new Map<string, EgoGraphNode[]>();
  const getNeighbors = (id: string) => {
    const cached = graphCache.get(id);
    if (cached) return cached;
    const ego = buildEgoGraph({
      focusId: id,
      characters,
      spoilerArc,
      allowedIfRoutes,
      timelineMode,
      ifRoutes,
      familyFilter: "all",
    });
    graphCache.set(id, ego.nodes);
    return ego.nodes;
  };

  let found = false;
  while (queue.length > 0 && !found) {
    const currentId = queue.shift()!;
    const neighbors = getNeighbors(currentId);
    for (const node of neighbors) {
      const nextId = node.character.id;
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      parent.set(nextId, {
        prevId: currentId,
        edgeOut: node.outgoing,
        edgeIn: node.incoming,
      });
      if (nextId === toId) {
        found = true;
        break;
      }
      queue.push(nextId);
    }
  }

  if (!found) return null;

  const ids: string[] = [];
  let cursor: string | undefined = toId;
  while (cursor) {
    ids.unshift(cursor);
    if (cursor === fromId) break;
    cursor = parent.get(cursor)?.prevId;
  }

  return ids.map((id, idx) => {
    const character = charById.get(id)!;
    const incomingLink = idx > 0 ? parent.get(id) : undefined;
    const nextLink = idx < ids.length - 1 ? parent.get(ids[idx + 1]) : undefined;
    return {
      character,
      outgoingFromPrev: incomingLink?.edgeOut ?? null,
      incomingFromNext: nextLink?.edgeIn ?? null,
    };
  });
}

export function validateRelationshipRefs(params: {
  relationships: CharacterDetail["relationships"];
  validCharacterIds: Set<string>;
  validCanonArcSlugs: Set<string>;
  validIfRouteSlugs: Set<string>;
}): string[] {
  const { relationships, validCharacterIds, validCanonArcSlugs, validIfRouteSlugs } = params;
  const errors: string[] = [];
  for (const rel of relationships) {
    if (!validCharacterIds.has(rel.targetId)) {
      errors.push(`Unknown relationship targetId "${rel.targetId}".`);
    }
    for (const st of rel.states) {
      if (!validCanonArcSlugs.has(st.arc)) {
        errors.push(
          `Invalid relationship state arc "${st.arc}" for target "${rel.targetId}". Only "general" or canon arc slugs are allowed.`
        );
      }
      if (st.ifRoute !== undefined && !validIfRouteSlugs.has(st.ifRoute)) {
        errors.push(
          `Invalid relationship state ifRoute "${st.ifRoute}" for target "${rel.targetId}". Must be a type:"if" route slug.`
        );
      }
    }
  }
  return errors;
}
