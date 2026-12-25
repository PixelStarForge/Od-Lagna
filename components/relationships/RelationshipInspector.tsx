"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useAdmin } from "../../lib/admin-auth";
import { getArcMetadata } from "../../lib/arc-utils";
import { getPrimaryCharacterImage, resolveImageUrl } from "../../lib/media-utils";
import { usePreferences } from "../../lib/preferences";
import {
  RELATIONSHIP_FAMILY_META,
  RELATIONSHIP_TIER_META,
  getRelationshipFamily,
  getRelationshipLabel,
} from "../../lib/relationship-meta";
import {
  getCharacterInitials,
  type DiffStatus,
  type EgoGraphData,
  type EgoGraphNode,
  type ResolvedDirection,
} from "../../lib/relationship-utils";
import type { IfRouteConfig } from "../../lib/schema";
import { Badge, Button, buttonVariants, Card } from "../ui";

interface RelationshipInspectorProps {
  data: EgoGraphData;
  selectedNode: EgoGraphNode | null;
  spoilerArc: number;
  ifRoutes: IfRouteConfig[];
  onSelectNode: (id: string | null) => void;
  onFocusNode: (id: string) => void;
  onCloseMobile?: () => void;
  inMobileSheet?: boolean;
  diffMode?: boolean;
  diffStatus?: DiffStatus;
  canonMatchNode?: EgoGraphNode | null;
}

function CharacterAvatar({
  name,
  image,
  objectPosition,
  dominantColor,
  sizeClass,
  ringClass,
}: {
  name: string;
  image?: string | null;
  objectPosition?: string;
  dominantColor?: string;
  sizeClass: string;
  ringClass: string;
}) {
  const [failed, setFailed] = useState(false);
  if (image && !failed) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={image}
        alt={name}
        referrerPolicy="no-referrer"
        style={{
          backgroundColor: dominantColor || undefined,
          objectPosition: objectPosition || undefined,
        }}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover object-center bg-[var(--bg-elevated)] ${ringClass}`}
      />
    );
  }
  return (
    <span
      className={`${sizeClass} shrink-0 rounded-full bg-[var(--bg-surface)] flex items-center justify-center font-mono font-extrabold text-[var(--text-main)] ${ringClass}`}
    >
      {getCharacterInitials(name)}
    </span>
  );
}

function DirectionCard({
  title,
  resolved,
  spoilerArc,
  ifRoutes,
  canonBaseline,
}: {
  title: string;
  resolved: ResolvedDirection;
  spoilerArc: number;
  ifRoutes: IfRouteConfig[];
  canonBaseline?: ResolvedDirection | null;
}) {
  const active = resolved.active;
  const ifName = active?.ifRoute
    ? ifRoutes.find((r) => r.slug === active.ifRoute)?.name ?? active.ifRoute
    : null;

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--text-faint)]">
          {title}
        </span>
        {active && (
          <Badge variant={resolved.isIfOverride ? "accent" : "neutral"} size="xs">
            {resolved.isIfOverride && ifName ? ifName : getArcMetadata(active.arc).slug.toUpperCase()}
          </Badge>
        )}
      </div>

      {!active ? (
        <p className="text-xs text-[var(--text-faint)] italic">
          {resolved.hasHiddenLaterStates
            ? `Not yet established as of Arc ${spoilerArc}.`
            : "No relationship declared in this direction."}
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-main)]"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: RELATIONSHIP_FAMILY_META[getRelationshipFamily(active.type)].colorVar }}
                aria-hidden="true"
              />
              {getRelationshipLabel(active.type)}
            </span>
            <Badge variant="mono" size="xs">
              {RELATIONSHIP_TIER_META[active.tier].label}
            </Badge>
            {active.tags?.map((tag) => (
              <Badge key={tag} variant="neutral" size="xs">
                +{getRelationshipLabel(tag)}
              </Badge>
            ))}
          </div>

          {active.label && (
            <div className="text-sm font-semibold text-[var(--text-main)]">{active.label}</div>
          )}
          {active.note && (
            <p className="text-xs leading-relaxed text-[var(--text-muted)] font-prose">{active.note}</p>
          )}

          {resolved.history.length > 1 && (
            <div className="pt-2 mt-2 border-t border-[var(--border-subtle)] space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider font-bold text-[var(--text-faint)]">
                Arc Evolution
              </div>
              <ol className="space-y-1">
                {resolved.history.map((item, idx) => {
                  const routeLabel = item.ifRoute
                    ? ifRoutes.find((r) => r.slug === item.ifRoute)?.name ?? item.ifRoute
                    : null;
                  return (
                    <li
                      key={`${item.arc}-${item.ifRoute ?? "canon"}-${idx}`}
                      className="flex items-start justify-between gap-2 text-[11px]"
                    >
                      <span className="font-mono text-[var(--text-faint)] shrink-0">
                        {item.isIfOverride && routeLabel ? routeLabel : getArcMetadata(item.arc).slug.toUpperCase()}
                      </span>
                      <span className="text-right text-[var(--text-muted)]">
                        <strong className="text-[var(--text-main)]">{getRelationshipLabel(item.type)}</strong>
                        {item.label ? ` — ${item.label}` : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}

      {resolved.hasHiddenLaterStates && (
        <p className="mt-2 pt-2 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-faint)]">
          Later arc updates hidden by your Arc {spoilerArc} cutoff.
        </p>
      )}
      {canonBaseline !== undefined && (
        <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-[var(--text-faint)] uppercase tracking-wider">Canon baseline</span>
          <span className="text-[var(--text-muted)]">
            {canonBaseline?.active
              ? `${getRelationshipLabel(canonBaseline.active.type)} (${RELATIONSHIP_TIER_META[canonBaseline.active.tier].label})`
              : "None"}
          </span>
        </div>
      )}
    </div>
  );
}

export function RelationshipInspector({
  data,
  selectedNode,
  spoilerArc,
  ifRoutes,
  onSelectNode,
  onFocusNode,
  onCloseMobile,
  inMobileSheet = false,
  diffMode = false,
  diffStatus,
  canonMatchNode,
}: RelationshipInspectorProps) {
  const { overlay, apiBase } = useAdmin();
  const { allowedIfRoutes } = usePreferences();

  const pendingSet = useMemo(
    () => new Set(overlay.pendingMediaIds ?? []),
    [overlay.pendingMediaIds]
  );
  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  const focus = data.focusCharacter;
  if (!focus) return null;

  const getAvatar = (character: { image?: string; images?: typeof focus.images }) => {
    const primary = getPrimaryCharacterImage(character, {
      spoilerArc,
      allowedIfRoutes,
      removedMediaIds: removedSet,
    });
    if (!primary) return null;
    const src = resolveImageUrl(primary, "thumb", pendingSet, apiBase);
    if (!src) return null;
    return {
      src,
      dominantColor: primary.dominantColor,
      objectPosition: primary.focalPoint
        ? `${primary.focalPoint.x * 100}% ${primary.focalPoint.y * 100}%`
        : undefined,
    };
  };

  const focusAvatar = getAvatar(focus);
  const selectedAvatar = selectedNode ? getAvatar(selectedNode.character) : null;

  const groupedByRing: Record<1 | 2 | 3, EgoGraphNode[]> = { 1: [], 2: [], 3: [] };
  for (const n of data.nodes) {
    groupedByRing[n.ring].push(n);
  }

  return (
    <Card
      className={`flex flex-col gap-4 ${
        inMobileSheet
          ? "border-0 shadow-none bg-transparent px-3 pt-1 pb-2"
          : "p-4 h-full max-h-[760px] overflow-y-auto ui-scrollbar"
      }`}
    >
      {selectedNode ? (
        <div key={selectedNode.character.id} className="t-text-in space-y-4">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectNode(null)}
              className="text-xs font-mono font-semibold text-[var(--text-faint)] hover:text-[var(--text-main)] transition-colors"
            >
              ← Back to overview
            </button>
            {onCloseMobile && (
              <Button variant="ghost" size="sm" onClick={onCloseMobile} className="lg:hidden h-7 px-2 text-xs">
                Close
              </Button>
            )}
          </div>

          {/* Pair header */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="flex items-center gap-2 min-w-0">
              <CharacterAvatar
                key={`focus-${focus.id}-${focusAvatar?.src ?? ""}`}
                name={focus.name}
                image={focusAvatar?.src}
                objectPosition={focusAvatar?.objectPosition}
                dominantColor={focusAvatar?.dominantColor}
                sizeClass="h-9 w-9 text-xs"
                ringClass="border-2 border-[var(--accent)]"
              />
              <span className="text-xs font-bold text-[var(--text-main)] truncate">{focus.name}</span>
            </div>
            <span className="text-sm text-[var(--text-faint)] shrink-0 font-mono" aria-hidden="true">
              ⟷
            </span>
            <div className="flex items-center gap-2 min-w-0 flex-row-reverse text-right">
              <CharacterAvatar
                key={`sel-${selectedNode.character.id}-${selectedAvatar?.src ?? ""}`}
                name={selectedNode.character.name}
                image={selectedAvatar?.src}
                objectPosition={selectedAvatar?.objectPosition}
                dominantColor={selectedAvatar?.dominantColor}
                sizeClass="h-9 w-9 text-xs"
                ringClass="border border-[var(--border-strong)]"
              />
              <span className="text-xs font-bold text-[var(--text-main)] truncate">
                {selectedNode.character.name}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {diffMode && diffStatus && (
              <div className="flex items-center justify-between rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-1.5 text-[11px] font-mono">
                <span className="text-[var(--accent)] font-semibold uppercase tracking-wider">
                  Diff vs Canon
                </span>
                <Badge variant={diffStatus === "unchanged" ? "neutral" : "accent"} size="xs">
                  {diffStatus === "added"
                    ? "New in IF"
                    : diffStatus === "changed"
                    ? "Changed in IF"
                    : "Unchanged"}
                </Badge>
              </div>
            )}
            <DirectionCard
              title={`${focus.name} → ${selectedNode.character.name}`}
              resolved={selectedNode.outgoing}
              spoilerArc={spoilerArc}
              ifRoutes={ifRoutes}
              canonBaseline={diffMode ? canonMatchNode?.outgoing ?? null : undefined}
            />
            <DirectionCard
              title={`${selectedNode.character.name} → ${focus.name}`}
              resolved={selectedNode.incoming}
              spoilerArc={spoilerArc}
              ifRoutes={ifRoutes}
              canonBaseline={diffMode ? canonMatchNode?.incoming ?? null : undefined}
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="primary"
              size="sm"
              className="flex-1 min-h-10 sm:min-h-0 t-press"
              onClick={() => onFocusNode(selectedNode.character.id)}
            >
              Focus {selectedNode.character.name.split(" ")[0]}
            </Button>
            <Link
              href={`/characters?id=${encodeURIComponent(selectedNode.character.id)}`}
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
                className: "min-h-10 sm:min-h-0 t-press",
              })}
            >
              Profile ↗
            </Link>
          </div>
        </div>
      ) : (
        <div key={`overview-${focus.id}`} className="t-panel-in space-y-4">
          <div className="flex items-start gap-3">
            <CharacterAvatar
              key={`ov-${focus.id}-${focusAvatar?.src ?? ""}`}
              name={focus.name}
              image={focusAvatar?.src}
              objectPosition={focusAvatar?.objectPosition}
              dominantColor={focusAvatar?.dominantColor}
              sizeClass="h-12 w-12 text-sm"
              ringClass="border-2 border-[var(--accent)]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[var(--text-main)] tracking-tight leading-tight">
                  {focus.name}
                </h2>
                <Badge variant="mono" size="xs">
                  {getArcMetadata(focus.arc).slug.toUpperCase()}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)] line-clamp-2">{focus.description}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)] font-semibold">
                Outgoing
              </div>
              <div className="text-lg font-mono font-bold text-[var(--text-main)] tabular-nums">
                {data.nodes.filter((n) => n.outgoing.active).length}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-faint)] font-semibold">
                Incoming
              </div>
              <div className="text-lg font-mono font-bold text-[var(--text-main)] tabular-nums">
                {data.nodes.filter((n) => n.incoming.active).length}
              </div>
            </div>
          </div>

          <Link
            href={`/characters?id=${encodeURIComponent(focus.id)}`}
            className={buttonVariants({ variant: "secondary", size: "sm", className: "w-full t-press" })}
          >
            Open Character Profile ↗
          </Link>

          <div className="space-y-3 pt-1 border-t border-[var(--border-subtle)]">
            {([1, 2, 3] as const).map((ring) => {
              const items = groupedByRing[ring];
              if (items.length === 0) return null;
              const tierKey = ring === 1 ? "core" : ring === 2 ? "close" : "outer";
              return (
                <div key={ring} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--text-faint)] font-semibold">
                    <span>{RELATIONSHIP_TIER_META[tierKey].label} Ring</span>
                    <span>{items.length}</span>
                  </div>
                  <div className="space-y-1">
                    {items.map((node) => {
                      const outType = node.outgoing.active?.type;
                      const inType = node.incoming.active?.type;
                      const badgeType = outType ?? inType!;
                      const color = RELATIONSHIP_FAMILY_META[getRelationshipFamily(badgeType)].colorVar;
                      return (
                        <button
                          key={node.character.id}
                          type="button"
                          onClick={() => onSelectNode(node.character.id)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg border border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] px-2.5 py-2.5 sm:py-1.5 text-left transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-medium text-[var(--text-main)] truncate">
                              {node.character.name}
                            </span>
                            {node.matchesIfOverride && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] shrink-0" title="IF route override" />
                            )}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--text-faint)] shrink-0">
                            {outType && inType && outType !== inType
                              ? `${getRelationshipLabel(outType)} / ${getRelationshipLabel(inType)}`
                              : outType && !inType
                              ? `→ ${getRelationshipLabel(outType)}`
                              : !outType && inType
                              ? `← ${getRelationshipLabel(inType)}`
                              : getRelationshipLabel(badgeType)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {data.nodes.length === 0 && (
              <p className="text-xs text-[var(--text-faint)] py-2">
                No visible connections for {focus.name} under your current filter and Arc {spoilerArc} cutoff.
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
