"use client";

import React, { useMemo, useState } from "react";
import {
  RELATIONSHIP_TIERS,
  RELATIONSHIP_TYPES,
  type CharacterRelationship,
  type IfRouteConfig,
  type RelationshipState,
  type RelationshipTier,
  type RelationshipType,
} from "../../lib/schema";
import {
  RELATIONSHIP_TIER_META,
  getRelationshipLabel,
} from "../../lib/relationship-meta";
import type { IncomingRelationshipRef } from "../../lib/relationship-utils";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { Badge, Button, inputVariants } from "../ui";

interface RelationshipEditorSectionProps {
  currentCharacterId: string;
  relationships: CharacterRelationship[];
  onChange: (next: CharacterRelationship[]) => void;
  allCharacters: Array<{ id: string; name: string }>;
  charactersLoadError?: string | null;
  incoming: IncomingRelationshipRef[];
  canonArcOptions: SelectOption[];
  ifRoutes: IfRouteConfig[];
  onEditCharacter?: (id: string) => void;
}

const TYPE_OPTIONS: SelectOption[] = RELATIONSHIP_TYPES.map((t) => ({
  value: t,
  label: getRelationshipLabel(t),
}));

const TIER_OPTIONS: SelectOption[] = RELATIONSHIP_TIERS.map((t) => ({
  value: t,
  label: `${RELATIONSHIP_TIER_META[t].label} (Ring ${RELATIONSHIP_TIER_META[t].ring})`,
}));

export function RelationshipEditorSection({
  currentCharacterId,
  relationships,
  onChange,
  allCharacters,
  charactersLoadError,
  incoming,
  canonArcOptions,
  ifRoutes,
  onEditCharacter,
}: RelationshipEditorSectionProps) {
  const [newTargetId, setNewTargetId] = useState("");
  const [expandedTargets, setExpandedTargets] = useState<Record<string, boolean>>({});

  const charNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allCharacters) map.set(c.id, c.name);
    return map;
  }, [allCharacters]);

  const ifRouteOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Canon timeline" },
      ...ifRoutes
        .filter((r) => r.type === "if")
        .map((r) => ({ value: r.slug, label: r.name })),
    ],
    [ifRoutes]
  );

  const availableTargets = useMemo<SelectOption[]>(() => {
    const used = new Set(relationships.map((r) => r.targetId));
    return allCharacters
      .filter((c) => c.id !== currentCharacterId && !used.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ value: c.id, label: c.name, group: c.id }));
  }, [allCharacters, currentCharacterId, relationships]);

  const handleAddTarget = () => {
    if (!newTargetId) return;
    if (relationships.some((r) => r.targetId === newTargetId)) return;
    const next: CharacterRelationship[] = [
      ...relationships,
      {
        targetId: newTargetId,
        states: [{ arc: "general", type: "acquaintance", tier: "outer" }],
      },
    ];
    onChange(next);
    setExpandedTargets((prev) => ({ ...prev, [newTargetId]: true }));
    setNewTargetId("");
  };

  const handleRemoveTarget = (targetId: string) => {
    onChange(relationships.filter((r) => r.targetId !== targetId));
  };

  const updateState = (
    targetId: string,
    stateIdx: number,
    patch: Partial<RelationshipState>
  ) => {
    onChange(
      relationships.map((rel) => {
        if (rel.targetId !== targetId) return rel;
        const states = rel.states.map((st, idx) => {
          if (idx !== stateIdx) return st;
          const merged = { ...st, ...patch };
          // Clean optional empty fields
          if (!merged.ifRoute) delete merged.ifRoute;
          if (!merged.label) delete merged.label;
          if (!merged.note) delete merged.note;
          if (merged.tags && merged.tags.length === 0) delete merged.tags;
          // Ensure tags never repeat primary type
          if (merged.tags) {
            merged.tags = merged.tags.filter((t) => t !== merged.type);
            if (merged.tags.length === 0) delete merged.tags;
          }
          return merged;
        });
        return { ...rel, states };
      })
    );
  };

  const addState = (targetId: string) => {
    onChange(
      relationships.map((rel) => {
        if (rel.targetId !== targetId) return rel;
        return {
          ...rel,
          states: [
            ...rel.states,
            { arc: "arc-1", type: "friendship", tier: "close" },
          ],
        };
      })
    );
  };

  const removeState = (targetId: string, stateIdx: number) => {
    onChange(
      relationships.map((rel) => {
        if (rel.targetId !== targetId) return rel;
        if (rel.states.length <= 1) return rel;
        return {
          ...rel,
          states: rel.states.filter((_, idx) => idx !== stateIdx),
        };
      })
    );
  };

  const toggleTag = (targetId: string, stateIdx: number, tag: RelationshipType) => {
    const rel = relationships.find((r) => r.targetId === targetId);
    const st = rel?.states[stateIdx];
    if (!st || tag === st.type) return;
    const current = st.tags ?? [];
    const next = current.includes(tag)
      ? current.filter((t) => t !== tag)
      : [...current, tag];
    updateState(targetId, stateIdx, { tags: next });
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Outgoing Relationships ({relationships.length})
        </span>
      </div>

      {/* Add new target */}
      {charactersLoadError && (
        <p className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-2 text-xs text-[var(--accent-text)]">
          Could not load character list ({charactersLoadError}). Incoming references and delete warnings may be incomplete.
        </p>
      )}
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <CustomSelect
            value={newTargetId}
            onChange={setNewTargetId}
            options={availableTargets}
            placeholder={
              charactersLoadError
                ? "Character list unavailable"
                : allCharacters.length === 0
                ? "Loading characters..."
                : "Select character to link..."
            }
            compact
            showSearch
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!newTargetId}
          onClick={handleAddTarget}
        >
          + Add
        </Button>
      </div>

      {/* Outgoing relationship cards */}
      {relationships.length > 0 && (
        <div className="space-y-2.5">
          {relationships.map((rel) => {
            const isOpen = expandedTargets[rel.targetId] ?? false;
            const targetName = charNameById.get(rel.targetId) ?? rel.targetId;
            return (
              <div
                key={rel.targetId}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--bg-elevated)]/60">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTargets((prev) => ({
                        ...prev,
                        [rel.targetId]: !isOpen,
                      }))
                    }
                    className="flex-1 min-w-0 text-left flex items-center gap-2"
                  >
                    <span className="text-xs font-mono text-[var(--text-faint)]">
                      {isOpen ? "▾" : "▸"}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-main)] truncate">
                      {targetName}
                    </span>
                    <Badge variant="mono" size="xs">
                      {rel.states.length} state{rel.states.length !== 1 ? "s" : ""}
                    </Badge>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-[var(--accent)]"
                    onClick={() => handleRemoveTarget(rel.targetId)}
                  >
                    Remove
                  </Button>
                </div>

                {isOpen && (
                  <div className="p-3 space-y-3 border-t border-[var(--border-subtle)]">
                    {rel.states.map((st, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[var(--text-faint)]">
                            State #{idx + 1}
                          </span>
                          {rel.states.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="text-[var(--text-faint)] hover:text-[var(--accent)]"
                              onClick={() => removeState(rel.targetId, idx)}
                            >
                              Delete state
                            </Button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                              Canon Arc
                            </label>
                            <CustomSelect
                              value={st.arc}
                              onChange={(val) => updateState(rel.targetId, idx, { arc: val })}
                              options={canonArcOptions}
                              compact
                              showSearch={false}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                              Timeline
                            </label>
                            <CustomSelect
                              value={st.ifRoute ?? ""}
                              onChange={(val) =>
                                updateState(rel.targetId, idx, {
                                  ifRoute: val || undefined,
                                })
                              }
                              options={ifRouteOptions}
                              compact
                              showSearch={false}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                              Primary Type
                            </label>
                            <CustomSelect
                              value={st.type}
                              onChange={(val) =>
                                updateState(rel.targetId, idx, {
                                  type: val as RelationshipType,
                                })
                              }
                              options={TYPE_OPTIONS}
                              compact
                              showSearch
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                              Ring Tier
                            </label>
                            <CustomSelect
                              value={st.tier}
                              onChange={(val) =>
                                updateState(rel.targetId, idx, {
                                  tier: val as RelationshipTier,
                                })
                              }
                              options={TIER_OPTIONS}
                              compact
                              showSearch={false}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                            Secondary Tags (optional)
                          </label>
                          <div className="flex flex-wrap gap-1">
                            {RELATIONSHIP_TYPES.filter((t) => t !== st.type).map((t) => {
                              const active = Boolean(st.tags?.includes(t));
                              return (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => toggleTag(rel.targetId, idx, t)}
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-mono transition-colors ${
                                    active
                                      ? "border-[var(--accent-border)] bg-[var(--accent-bg)] text-[var(--accent)] font-semibold"
                                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-faint)] hover:text-[var(--text-main)]"
                                  }`}
                                >
                                  {getRelationshipLabel(t)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                            Short Label (max 80)
                          </label>
                          <input
                            className={inputVariants({ size: "sm" })}
                            maxLength={80}
                            value={st.label ?? ""}
                            onChange={(e) =>
                              updateState(rel.targetId, idx, {
                                label: e.target.value || undefined,
                              })
                            }
                            placeholder="e.g., Devoted partner"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                            Note (max 600)
                          </label>
                          <textarea
                            rows={2}
                            maxLength={600}
                            value={st.note ?? ""}
                            onChange={(e) =>
                              updateState(rel.targetId, idx, {
                                note: e.target.value || undefined,
                              })
                            }
                            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            placeholder="Context shown in the relationship inspector..."
                          />
                        </div>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => addState(rel.targetId)}
                    >
                      + Add arc / IF state
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Read-only Incoming relationships */}
      {incoming.length > 0 && (
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-faint)]">
            Incoming References ({incoming.length})
          </div>
          <p className="text-[11px] text-[var(--text-faint)]">
            Read-only — owned by each source character&apos;s JSON.
          </p>
          <div className="space-y-1.5">
            {incoming.map((inc) => (
              <div
                key={inc.sourceId}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5"
              >
                <div className="min-w-0">
                  <span className="text-xs font-medium text-[var(--text-main)] truncate block">
                    {inc.sourceName}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-faint)]">
                    {inc.states.length} state{inc.states.length !== 1 ? "s" : ""}
                  </span>
                </div>
                {onEditCharacter && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onEditCharacter(inc.sourceId)}
                  >
                    Jump to edit
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
