"use client";

import React, { useMemo, useState } from "react";
import { useAdmin } from "../../lib/admin-auth";
import { getPrimaryCharacterImage, resolveImageUrl } from "../../lib/media-utils";
import {
  RELATIONSHIP_FAMILY_META,
  getRelationshipFamily,
  getRelationshipLabel,
} from "../../lib/relationship-meta";
import {
  findShortestRelationshipPath,
  getCharacterInitials,
} from "../../lib/relationship-utils";
import type { CharacterDetail, IfRouteConfig } from "../../lib/schema";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Badge, Button, Modal } from "../ui";

interface RelationshipPathModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  characters: CharacterDetail[];
  visibleOptions: SelectOption[];
  defaultFromId: string;
  spoilerArc: number;
  allowedIfRoutes: string[];
  timelineMode: string;
  ifRoutes: IfRouteConfig[];
  onFocusCharacter: (id: string) => void;
}

function PathAvatar({
  name,
  src,
  objectPosition,
  dominantColor,
}: {
  name: string;
  src?: string | null;
  objectPosition?: string;
  dominantColor?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        style={{
          backgroundColor: dominantColor || undefined,
          objectPosition: objectPosition || undefined,
        }}
        onError={() => setFailed(true)}
        className="h-8 w-8 rounded-full object-cover object-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] shrink-0"
      />
    );
  }
  return (
    <span className="h-8 w-8 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-center text-[10px] font-mono font-bold text-[var(--text-main)] shrink-0">
      {getCharacterInitials(name)}
    </span>
  );
}

export function RelationshipPathModal({
  open,
  onOpenChange,
  characters,
  visibleOptions,
  defaultFromId,
  spoilerArc,
  allowedIfRoutes,
  timelineMode,
  ifRoutes,
  onFocusCharacter,
}: RelationshipPathModalProps) {
  const { overlay, apiBase } = useAdmin();
  const [fromId, setFromId] = useState(defaultFromId);
  const [toId, setToId] = useState("");
  const [prevOpen, setPrevOpen] = useState(open);

  const pendingSet = useMemo(
    () => new Set(overlay.pendingMediaIds ?? []),
    [overlay.pendingMediaIds]
  );
  const removedSet = useMemo(
    () => new Set(overlay.removedMediaIds ?? []),
    [overlay.removedMediaIds]
  );

  // Sync default "from" whenever modal opens
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setFromId(defaultFromId);
      if (toId === defaultFromId) setToId("");
    }
  }

  const path = useMemo(() => {
    if (!open || !fromId || !toId) return null;
    return findShortestRelationshipPath({
      fromId,
      toId,
      characters,
      spoilerArc,
      allowedIfRoutes,
      timelineMode,
      ifRoutes,
    });
  }, [open, fromId, toId, characters, spoilerArc, allowedIfRoutes, timelineMode, ifRoutes]);

  const activeRouteName =
    timelineMode !== "canon"
      ? ifRoutes.find((r) => r.slug === timelineMode)?.name ?? timelineMode
      : "Canon";

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="lg"
      title="Find Relationship Path"
      description={`Shortest connection between two spoiler-safe characters (${activeRouteName} · Arc ${spoilerArc}).`}
      contentClassName="overflow-visible"
      bodyClassName="p-4 sm:p-6 overflow-visible"
    >
      <div className="space-y-4">
        {/* Pickers + inline Swap button */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
          <div className="flex-1 min-w-0 space-y-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--text-faint)]">
              From
            </label>
            <CustomSelect
              value={fromId}
              onChange={setFromId}
              options={visibleOptions}
              placeholder="Pick first character..."
              showSearch
            />
          </div>

          <div className="flex justify-center sm:pb-0.5 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              disabled={!fromId && !toId}
              aria-label="Swap characters"
              title="Swap characters"
              className="h-9 w-9 rounded-full t-press--icon"
              onClick={() => {
                const prevFrom = fromId;
                setFromId(toId);
                setToId(prevFrom);
              }}
            >
              <span className="text-xs font-mono leading-none">⇄</span>
            </Button>
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <label className="block text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--text-faint)]">
              To
            </label>
            <CustomSelect
              value={toId}
              onChange={setToId}
              options={visibleOptions}
              placeholder="Pick second character..."
              showSearch
            />
          </div>
        </div>

        {/* Results pane */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 sm:p-5 min-h-[136px] max-h-[46vh] overflow-y-auto ui-scrollbar flex flex-col justify-center">
          {!fromId || !toId ? (
            <p className="text-center text-xs sm:text-sm text-[var(--text-faint)] leading-relaxed max-w-xs mx-auto">
              Select two characters above to trace the shortest chain of bonds between them.
            </p>
          ) : path === null ? (
            <p className="text-center text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed max-w-sm mx-auto">
              No connection path found under your current{" "}
              <strong className="text-[var(--text-main)]">Arc {spoilerArc}</strong> cutoff and{" "}
              <strong className="text-[var(--text-main)]">{activeRouteName}</strong> timeline.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-faint)]">
                <span className="uppercase tracking-wider font-semibold">Shortest Chain</span>
                <Badge variant="mono" size="xs">
                  {path.length - 1} hop{path.length - 1 !== 1 ? "s" : ""}
                </Badge>
              </div>
              <ol className="space-y-2">
                {path.map((step, idx) => {
                  const outType = step.outgoingFromPrev?.active?.type;
                  const inType = step.incomingFromNext?.active?.type;
                  const linkColor = outType
                    ? RELATIONSHIP_FAMILY_META[getRelationshipFamily(outType)].colorVar
                    : undefined;
                  return (
                    <li key={step.character.id} className="space-y-1.5">
                      {idx > 0 && (
                        <div className="ml-4 pl-3 border-l-2 border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5 py-0.5 text-[11px] font-mono">
                          {outType && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-semibold"
                              style={{ color: linkColor }}
                            >
                              ↓ {getRelationshipLabel(outType)}
                            </span>
                          )}
                          {inType && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-muted)]">
                              ↑ {getRelationshipLabel(inType)}
                            </span>
                          )}
                          {!outType && !inType && (
                            <span className="text-[var(--text-faint)]">connected</span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {(() => {
                            const primary = getPrimaryCharacterImage(step.character, {
                              spoilerArc,
                              allowedIfRoutes,
                              removedMediaIds: removedSet,
                            });
                            const avatarSrc = primary
                              ? resolveImageUrl(primary, "thumb", pendingSet, apiBase)
                              : null;
                            const objectPosition = primary?.focalPoint
                              ? `${primary.focalPoint.x * 100}% ${primary.focalPoint.y * 100}%`
                              : undefined;
                            return (
                              <PathAvatar
                                key={`${step.character.id}-${avatarSrc ?? ""}`}
                                name={step.character.name}
                                src={avatarSrc}
                                objectPosition={objectPosition}
                                dominantColor={primary?.dominantColor}
                              />
                            );
                          })()}
                          <span className="text-xs sm:text-sm font-semibold text-[var(--text-main)] truncate">
                            {step.character.name}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-8 px-3 text-[11px] font-mono shrink-0"
                          onClick={() => {
                            onFocusCharacter(step.character.id);
                            onOpenChange(false);
                          }}
                        >
                          Focus
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
