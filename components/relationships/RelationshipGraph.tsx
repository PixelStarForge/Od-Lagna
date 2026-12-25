"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { toPng } from "html-to-image";
import {
  RELATIONSHIP_FAMILIES,
  RELATIONSHIP_FAMILY_META,
  RELATIONSHIP_TIER_META,
  RELATIONSHIP_TYPE_META,
  getRelationshipFamily,
  getRelationshipLabel,
  type RelationshipFamily,
} from "../../lib/relationship-meta";
import {
  CENTER_NODE_RADIUS,
  GRAPH_CENTER,
  GRAPH_VIEWBOX,
  computeEdgeCurve,
  getCharacterInitials,
  nodeMatchesSearchQuery,
  type DiffStatus,
  type EgoGraphData,
  type EgoGraphNode,
} from "../../lib/relationship-utils";
import { useAdmin } from "../../lib/admin-auth";
import { getPrimaryCharacterImage, resolveImageUrl } from "../../lib/media-utils";
import { usePreferences } from "../../lib/preferences";
import type { CharacterDetail, RelationshipState } from "../../lib/schema";
import { Button } from "../ui";

export interface RelationshipGraphHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

interface RelationshipGraphProps {
  data: EgoGraphData;
  selectedId: string | null;
  hoveredId: string | null;
  onSelectNode: (id: string | null) => void;
  onHoverNode: (id: string | null) => void;
  onFocusNode: (id: string) => void;
  spoilerArc: number;
  activeIfName: string | null;
  searchQuery?: string;
  diffMode?: boolean;
  diffStatusById?: Record<string, DiffStatus>;
}

const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.2;
const DOUBLE_CLICK_MS = 420;

function getEdgeStyle(state: RelationshipState) {
  const typeMeta = RELATIONSHIP_TYPE_META[state.type];
  const familyMeta = RELATIONSHIP_FAMILY_META[typeMeta.family];
  return {
    family: typeMeta.family,
    color: familyMeta.colorVar,
    dashArray: typeMeta.dashArray,
    strokeWidth: typeMeta.strokeWidth ?? 1.85,
  };
}

function focalPointToSvgAlign(focalPoint?: { x: number; y: number }): string {
  if (!focalPoint) return "xMidYMid slice";
  const xAlign = focalPoint.x < 0.35 ? "xMin" : focalPoint.x > 0.65 ? "xMax" : "xMid";
  const yAlign = focalPoint.y < 0.35 ? "YMin" : focalPoint.y > 0.65 ? "YMax" : "YMid";
  return `${xAlign}${yAlign} slice`;
}

function shortenName(name: string, maxLen = 16): string {
  if (name.length <= maxLen) return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (first.length >= 3 && first.length <= 12) return `${first} ${last[0]}.`;
  }
  return `${name.slice(0, maxLen - 1)}…`;
}

export const RelationshipGraph = forwardRef<RelationshipGraphHandle, RelationshipGraphProps>(
  function RelationshipGraph(
    {
      data,
      selectedId,
      hoveredId,
      onSelectNode,
      onHoverNode,
      onFocusNode,
      spoilerArc,
      activeIfName,
      searchQuery = "",
      diffMode = false,
      diffStatusById,
    },
    ref
  ) {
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

    const getAvatar = useCallback(
      (character: Pick<CharacterDetail, "id" | "image" | "images">) => {
        const primary = getPrimaryCharacterImage(character, {
          spoilerArc,
          allowedIfRoutes,
          removedMediaIds: removedSet,
        });
        if (!primary) return null;
        const url = resolveImageUrl(primary, "thumb", pendingSet, apiBase);
        if (!url) return null;
        return {
          url,
          dominantColor: primary.dominantColor,
          preserveAspectRatio: focalPointToSvgAlign(primary.focalPoint),
        };
      },
      [spoilerArc, allowedIfRoutes, removedSet, pendingSet, apiBase]
    );

    const containerRef = useRef<HTMLDivElement>(null);
    const exportStageRef = useRef<HTMLDivElement>(null);
    const legendRef = useRef<HTMLDivElement>(null);
    const shortcutsRef = useRef<HTMLDivElement>(null);

    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [legendOpen, setLegendOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [exportState, setExportState] = useState<"idle" | "saving" | "done" | "error">("idle");
    const [exportNote, setExportNote] = useState<string | null>(null);
    const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

    const dragRef = useRef<{
      startX: number;
      startY: number;
      panX: number;
      panY: number;
      moved: boolean;
    } | null>(null);
    const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
    // Tracks rapid taps/clicks across pointerup/click/dblclick to guarantee single focus trigger
    const lastTapRef = useRef<{ id: string; time: number } | null>(null);
    const lastFocusFireRef = useRef<{ id: string; time: number } | null>(null);
    const lastCanvasTapRef = useRef<number>(0);

    const focusId = data.focusCharacter?.id ?? null;
    const [prevFocusId, setPrevFocusId] = useState<string | null>(focusId);

    // Reset pan/zoom during render when focus character changes (avoids extra flash frame)
    if (prevFocusId !== focusId) {
      setPrevFocusId(focusId);
      setPan({ x: 0, y: 0 });
      setZoom(1);
    }

    const handleZoomIn = useCallback(() => {
      setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
    }, []);
    const handleZoomOut = useCallback(() => {
      setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
    }, []);
    const handleReset = useCallback(() => {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: handleZoomIn,
        zoomOut: handleZoomOut,
        resetView: handleReset,
      }),
      [handleZoomIn, handleZoomOut, handleReset]
    );

    // Native non-passive wheel zoom so scrolling inside the graph box zooms instead of scrolling page
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        setZoom((prev) =>
          Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev + delta).toFixed(2))))
        );
      };
      el.addEventListener("wheel", onWheel, { passive: false });
      return () => el.removeEventListener("wheel", onWheel);
    }, []);

    // Close Legend / Shortcuts popovers on Escape or outside click
    useEffect(() => {
      if (!legendOpen && !shortcutsOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setLegendOpen(false);
          setShortcutsOpen(false);
        }
      };
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as Node;
        if (legendOpen && legendRef.current && !legendRef.current.contains(target)) {
          setLegendOpen(false);
        }
        if (shortcutsOpen && shortcutsRef.current && !shortcutsRef.current.contains(target)) {
          setShortcutsOpen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("pointerdown", onPointerDown);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("pointerdown", onPointerDown);
      };
    }, [legendOpen, shortcutsOpen]);

    // Compute dynamic viewBox so expanded rings always fit comfortably
    const viewBox = useMemo(() => {
      const maxR = Math.max(data.ringRadii[3] + 95, GRAPH_VIEWBOX.height / 2);
      const halfH = maxR;
      const halfW = Math.max(
        halfH * (GRAPH_VIEWBOX.width / GRAPH_VIEWBOX.height),
        data.ringRadii[3] + 130
      );
      return {
        x: GRAPH_CENTER.x - halfW,
        y: GRAPH_CENTER.y - halfH,
        w: halfW * 2,
        h: halfH * 2,
      };
    }, [data.ringRadii]);

    const activeHighlightId = hoveredId ?? selectedId;
    const trimmedQuery = searchQuery.trim();
    const hasSearch = trimmedQuery.length > 0;

    // Unified double-click trigger guarding against firing twice for the same gesture
    const triggerFocusOnce = useCallback(
      (id: string, timeStamp: number) => {
        const recent = lastFocusFireRef.current;
        if (recent && recent.id === id && timeStamp - recent.time < 260) {
          return;
        }
        lastFocusFireRef.current = { id, time: timeStamp };
        lastTapRef.current = null;
        onFocusNode(id);
      },
      [onFocusNode]
    );

    const handleInteractivePointerUp = useCallback(
      (e: React.PointerEvent, id: string) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        e.stopPropagation();
        const now = e.timeStamp;
        const prev = lastTapRef.current;
        if (prev && prev.id === id && now - prev.time < DOUBLE_CLICK_MS) {
          triggerFocusOnce(id, now);
        } else {
          lastTapRef.current = { id, time: now };
          onSelectNode(id);
        }
      },
      [onSelectNode, triggerFocusOnce]
    );

    const handleInteractiveDoubleClick = useCallback(
      (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        triggerFocusOnce(id, e.timeStamp);
      },
      [triggerFocusOnce]
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const target = e.target as Element;
      if (target.closest("[data-graph-control='true']")) {
        return;
      }
      // Track active pointers for two-finger pinch-to-zoom on touch screens
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        pinchRef.current = {
          startDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
          startZoom: zoom,
        };
        dragRef.current = null;
        setIsDragging(true);
        return;
      }
      if (target.closest("[data-node-interactive='true']")) {
        return;
      }
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        panX: pan.x,
        panY: pan.y,
        moved: false,
      };
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (pinchRef.current && activePointersRef.current.size >= 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const scale = dist / pinchRef.current.startDist;
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, Number((pinchRef.current.startZoom * scale).toFixed(2)))
        );
        setZoom(nextZoom);
        return;
      }
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 4) {
        d.moved = true;
      }
      setPan({ x: d.panX + dx, y: d.panY + dy });
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2 && pinchRef.current) {
        pinchRef.current = null;
        if (activePointersRef.current.size === 0) {
          setIsDragging(false);
        }
        return;
      }
      const d = dragRef.current;
      if (!d) return;
      const wasClick = !d.moved;
      dragRef.current = null;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (wasClick) {
        const now = e.timeStamp;
        if (now - lastCanvasTapRef.current < DOUBLE_CLICK_MS) {
          // Double-click empty canvas resets pan/zoom smoothly to center
          lastCanvasTapRef.current = 0;
          handleReset();
        } else {
          lastCanvasTapRef.current = now;
        }
        lastTapRef.current = null;
        onSelectNode(null);
        setLegendOpen(false);
        setShortcutsOpen(false);
      }
    };

    const handleExportPng = async () => {
      const node = exportStageRef.current;
      const focus = data.focusCharacter;
      if (!node || !focus || exportState === "saving") return;
      setExportState("saving");
      setExportNote(null);
      try {
        const isDark = document.documentElement.classList.contains("dark");
        const dataUrl = await toPng(node, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: isDark ? "#121215" : "#ffffff",
          skipFonts: true,
        });
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `od-lagna-relationships-${focus.id}.png`;
        a.click();
        setExportState("done");
        window.setTimeout(() => setExportState("idle"), 1800);
      } catch {
        setExportState("error");
        setExportNote("External portrait images blocked PNG export. Try again after removing cross-origin portraits.");
        window.setTimeout(() => {
          setExportState("idle");
          setExportNote(null);
        }, 4200);
      }
    };

    const handleNodeKeyDown = (e: React.KeyboardEvent, node: EgoGraphNode) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (selectedId === node.character.id) {
          onFocusNode(node.character.id);
        } else {
          onSelectNode(node.character.id);
        }
      }
    };

    const focus = data.focusCharacter;
    const bloomKey = `${focus?.id ?? "none"}-${data.activeTimelineMode}`;

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full h-[400px] sm:h-[520px] lg:h-[760px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] select-none touch-none ${
          isDragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {/* Exportable stage wrapper (backdrop + SVG) */}
        <div ref={exportStageRef} className="relative w-full h-full">
          {/* Subtle radial dot grid + focus vignette backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--accent) 4.5%, transparent) 0%, transparent 56%), radial-gradient(color-mix(in srgb, var(--border-strong) 45%, transparent) 0.75px, transparent 0.75px)",
              backgroundSize: "100% 100%, 28px 28px",
              backgroundPosition: "center, center",
            }}
          />

          {/* Zoom & Pan stage */}
          <div
            data-dragging={isDragging ? "true" : "false"}
            className="rel-stage w-full h-full flex items-center justify-center"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center center",
            }}
          >
            <svg
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={
                focus
                  ? `Concentric radial relationship graph centered on ${focus.name} with ${data.nodes.length} visible connections`
                  : "Relationship graph"
              }
            >
              <defs>
                {RELATIONSHIP_FAMILIES.map((family) => {
                  const meta = RELATIONSHIP_FAMILY_META[family];
                  return (
                    <marker
                      key={family}
                      id={`rel-arrow-${family}`}
                      viewBox="0 0 10 10"
                      refX="8.2"
                      refY="5"
                      markerUnits="userSpaceOnUse"
                      markerWidth="9"
                      markerHeight="9"
                      orient="auto"
                    >
                      <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={meta.colorVar} />
                    </marker>
                  );
                })}
                <clipPath id="rel-clip-center">
                  <circle cx={0} cy={0} r={CENTER_NODE_RADIUS - 1.5} />
                </clipPath>
                <clipPath id="rel-clip-1">
                  <circle cx={0} cy={0} r={36 - 1.25} />
                </clipPath>
                <clipPath id="rel-clip-2">
                  <circle cx={0} cy={0} r={32 - 1.25} />
                </clipPath>
                <clipPath id="rel-clip-3">
                  <circle cx={0} cy={0} r={27 - 1.25} />
                </clipPath>
              </defs>

              {/* Concentric Guide Rings */}
              {([3, 2, 1] as const).map((ring) => {
                const tierKey = ring === 1 ? "core" : ring === 2 ? "close" : "outer";
                const r = data.ringRadii[ring];
                return (
                  <g key={ring} aria-hidden="true">
                    <circle
                      cx={GRAPH_CENTER.x}
                      cy={GRAPH_CENTER.y}
                      r={r}
                      fill="none"
                      stroke="var(--border-subtle)"
                      strokeWidth={ring === 1 ? 1.25 : 1}
                      strokeDasharray={ring === 1 ? "none" : "4 7"}
                      opacity={ring === 1 ? 0.85 : 0.62}
                      className="rel-guide-ring"
                    />
                    <text
                      x={GRAPH_CENTER.x}
                      y={GRAPH_CENTER.y - r - 9}
                      textAnchor="middle"
                      fill="var(--text-faint)"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                      fontWeight={600}
                      letterSpacing="0.1em"
                      className="uppercase"
                      style={{
                        paintOrder: "stroke",
                        stroke: "var(--bg-surface)",
                        strokeWidth: 5,
                      }}
                    >
                      {RELATIONSHIP_TIER_META[tierKey].label}
                    </text>
                  </g>
                );
              })}

              {/* Relationship Edges */}
              <g key={`edges-layer-${bloomKey}`}>
                {focus &&
                  data.nodes.map((node, idx) => {
                    const hasOut = Boolean(node.outgoing.active);
                    const hasIn = Boolean(node.incoming.active);
                    const isBoth = hasOut && hasIn;
                    const isHighlighted = activeHighlightId === node.character.id;
                    const searchMatch = hasSearch ? nodeMatchesSearchQuery(node, trimmedQuery) : true;
                    const diffStatus = diffMode ? diffStatusById?.[node.character.id] ?? "unchanged" : null;
                    const diffDimmed = diffMode && diffStatus === "unchanged";
                    const isDimmed =
                      (activeHighlightId !== null && !isHighlighted) ||
                      (hasSearch && !searchMatch && !isHighlighted) ||
                      (diffDimmed && !isHighlighted);
                    const curveOffset = isBoth ? 22 : 0;
                    const delayMs = Math.min(idx * 25, 260);

                    const edgeItems: Array<{ dir: "out" | "in"; st: RelationshipState; isIfOverride: boolean }> = [];
                    if (hasOut && node.outgoing.active) {
                      edgeItems.push({ dir: "out", st: node.outgoing.active, isIfOverride: node.outgoing.isIfOverride });
                    }
                    if (hasIn && node.incoming.active) {
                      edgeItems.push({ dir: "in", st: node.incoming.active, isIfOverride: node.incoming.isIfOverride });
                    }

                    return (
                      <g key={`edges-${node.character.id}`}>
                        {edgeItems.map(({ dir, st, isIfOverride }) => {
                          const style = getEdgeStyle(st);
                          const fromCenter = dir === "out";
                          const curve = computeEdgeCurve({
                            fromX: fromCenter ? GRAPH_CENTER.x : node.x,
                            fromY: fromCenter ? GRAPH_CENTER.y : node.y,
                            fromRadius: fromCenter ? CENTER_NODE_RADIUS : node.radius,
                            toX: fromCenter ? node.x : GRAPH_CENTER.x,
                            toY: fromCenter ? node.y : GRAPH_CENTER.y,
                            toRadius: fromCenter ? node.radius : CENTER_NODE_RADIUS,
                            curveOffset,
                            labelT: isBoth ? 0.32 : 0.5,
                          });
                          const pillLabel = `${fromCenter ? "→" : "←"} ${getRelationshipLabel(st.type)}`;
                          const pillW = Math.max(84, pillLabel.length * 6.4 + 20);

                          return (
                            <g
                              key={`${dir}-${node.character.id}`}
                              data-node-interactive="true"
                              onMouseEnter={() => onHoverNode(node.character.id)}
                              onMouseLeave={() => onHoverNode(null)}
                              onPointerUp={(e) => handleInteractivePointerUp(e, node.character.id)}
                              onDoubleClick={(e) => handleInteractiveDoubleClick(e, node.character.id)}
                              className="cursor-pointer rel-edge-bloom"
                              style={{ animationDelay: `${delayMs}ms` }}
                            >
                              <path
                                d={curve.pathD}
                                fill="none"
                                stroke="transparent"
                                strokeWidth={18}
                                pointerEvents="stroke"
                              />
                              <path
                                d={curve.pathD}
                                fill="none"
                                stroke={style.color}
                                strokeWidth={isHighlighted ? style.strokeWidth + 1.15 : style.strokeWidth}
                                strokeDasharray={style.dashArray}
                                strokeLinecap="round"
                                markerEnd={`url(#rel-arrow-${style.family})`}
                                opacity={isDimmed ? 0.12 : isHighlighted ? 1 : 0.78}
                                data-dimmed={isDimmed ? "true" : "false"}
                                data-emphasized={isHighlighted ? "true" : "false"}
                                className="rel-edge pointer-events-none"
                              />
                              {isHighlighted && (
                                <path
                                  d={curve.pathD}
                                  fill="none"
                                  stroke="var(--bg-surface)"
                                  strokeWidth={1.35}
                                  strokeLinecap="round"
                                  opacity={0.72}
                                  className="rel-edge-flow"
                                />
                              )}
                              {isIfOverride && !isDimmed && (
                                <circle
                                  cx={curve.midX}
                                  cy={curve.midY}
                                  r={4}
                                  fill="var(--accent)"
                                  stroke="var(--bg-surface)"
                                  strokeWidth={1.5}
                                  className="pointer-events-none"
                                />
                              )}
                              {isHighlighted && (
                                <g pointerEvents="none" className="rel-pill-in">
                                  <rect
                                    x={curve.labelX - pillW / 2}
                                    y={curve.labelY - 10.5}
                                    width={pillW}
                                    height={21}
                                    rx={10.5}
                                    fill="var(--bg-surface)"
                                    stroke={style.color}
                                    strokeWidth={1.2}
                                  />
                                  <text
                                    x={curve.labelX}
                                    y={curve.labelY + 3.2}
                                    textAnchor="middle"
                                    fontSize="9.5"
                                    fontFamily="var(--font-mono)"
                                    fontWeight={700}
                                    fill={style.color}
                                  >
                                    {pillLabel}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
              </g>

              {/* Neighbor Nodes */}
              <g key={`nodes-layer-${bloomKey}`}>
                {data.nodes.map((node, idx) => {
                  const isSelected = selectedId === node.character.id;
                  const isHighlighted = activeHighlightId === node.character.id;
                  const searchMatch = hasSearch ? nodeMatchesSearchQuery(node, trimmedQuery) : true;
                  const diffStatus = diffMode ? diffStatusById?.[node.character.id] ?? "unchanged" : null;
                  const diffDimmed = diffMode && diffStatus === "unchanged";
                  const isDimmed =
                    (activeHighlightId !== null && !isHighlighted) ||
                    (hasSearch && !searchMatch && !isHighlighted) ||
                    (diffDimmed && !isHighlighted);
                  const primaryState = node.outgoing.active ?? node.incoming.active;
                  const primaryFamily: RelationshipFamily = primaryState
                    ? getRelationshipFamily(primaryState.type)
                    : "neutral";
                  const ringColor =
                    diffMode && (diffStatus === "changed" || diffStatus === "added")
                      ? "var(--accent)"
                      : RELATIONSHIP_FAMILY_META[primaryFamily].colorVar;
                  const initials = getCharacterInitials(node.character.name);
                  const displayLabel = shortenName(node.character.name);
                  const labelSummary = [
                    node.outgoing.active ? `out: ${getRelationshipLabel(node.outgoing.active.type)}` : null,
                    node.incoming.active ? `in: ${getRelationshipLabel(node.incoming.active.type)}` : null,
                  ]
                    .filter(Boolean)
                    .join(", ");
                  const delayMs = Math.min(idx * 32, 320);
                  const nodeAvatar = getAvatar(node.character);
                  const nodeFailKey = nodeAvatar ? `${node.character.id}:${nodeAvatar.url}` : "";

                  return (
                    <g
                      key={node.character.id}
                      data-node-interactive="true"
                      data-dimmed={isDimmed ? "true" : "false"}
                      data-selected={isSelected ? "true" : "false"}
                      className="rel-node cursor-pointer focus:outline-none"
                      style={{ transform: `translate(${node.x}px, ${node.y}px)` }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.character.name} (${labelSummary}). Click to inspect, double-click or press Enter again to focus.`}
                      onMouseEnter={() => onHoverNode(node.character.id)}
                      onMouseLeave={() => onHoverNode(null)}
                      onPointerUp={(e) => handleInteractivePointerUp(e, node.character.id)}
                      onDoubleClick={(e) => handleInteractiveDoubleClick(e, node.character.id)}
                      onKeyDown={(e) => handleNodeKeyDown(e, node)}
                    >
                      <g className="rel-node-bloom" style={{ animationDelay: `${delayMs}ms` }}>
                        <title>{`${node.character.name} — double-click to focus`}</title>
                        {/* Explicit pointer-events="all" hit target for reliable double-clicks */}
                        <circle
                          cx={0}
                          cy={0}
                          r={node.radius + 8}
                          fill="transparent"
                          pointerEvents="all"
                        />

                        {nodeAvatar && !failedImages[nodeFailKey] ? (
                          <>
                            <circle
                              cx={0}
                              cy={0}
                              r={node.radius - 1}
                              fill={nodeAvatar.dominantColor || "var(--bg-elevated)"}
                              className="pointer-events-none"
                            />
                            <image
                              href={nodeAvatar.url}
                              x={-(node.radius - 1.25)}
                              y={-(node.radius - 1.25)}
                              width={(node.radius - 1.25) * 2}
                              height={(node.radius - 1.25) * 2}
                              preserveAspectRatio={nodeAvatar.preserveAspectRatio}
                              clipPath={`url(#rel-clip-${node.ring})`}
                              className="pointer-events-none"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [nodeFailKey]: true }))
                              }
                            />
                            <circle
                              cx={0}
                              cy={0}
                              r={node.radius}
                              fill="none"
                              stroke={
                                isSelected || isHighlighted || (diffMode && diffStatus !== "unchanged")
                                  ? ringColor
                                  : "var(--border-strong)"
                              }
                              strokeWidth={isSelected ? 3.25 : isHighlighted ? 2.75 : 2}
                              className="rel-node-ring pointer-events-none"
                            />
                          </>
                        ) : (
                          <>
                            <circle
                              cx={0}
                              cy={0}
                              r={node.radius}
                              fill="var(--bg-elevated)"
                              stroke={
                                isSelected || isHighlighted || (diffMode && diffStatus !== "unchanged")
                                  ? ringColor
                                  : "var(--border-strong)"
                              }
                              strokeWidth={isSelected ? 3.25 : isHighlighted ? 2.75 : 2}
                              className="rel-node-ring pointer-events-none"
                            />
                            <text
                              x={0}
                              y={1}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={node.ring === 1 ? 13 : node.ring === 2 ? 12 : 11}
                              fontWeight={700}
                              fontFamily="var(--font-mono)"
                              fill="var(--text-main)"
                              className="pointer-events-none"
                            >
                              {initials}
                            </text>
                          </>
                        )}

                        {node.matchesIfOverride && (
                          <circle
                            cx={node.radius * 0.72}
                            cy={-node.radius * 0.72}
                            r={5.5}
                            fill="var(--accent)"
                            stroke="var(--bg-surface)"
                            strokeWidth={1.75}
                            className="pointer-events-none"
                          />
                        )}
                        <text
                          x={0}
                          y={node.radius + 17}
                          textAnchor="middle"
                          fontSize={node.ring === 1 ? 12.5 : 11.5}
                          fontWeight={isHighlighted ? 700 : 600}
                          fontFamily="var(--font-sans)"
                          fill="var(--text-main)"
                          className="pointer-events-none"
                          style={{
                            paintOrder: "stroke",
                            stroke: "var(--bg-surface)",
                            strokeWidth: 4.5,
                            strokeLinejoin: "round",
                          }}
                        >
                          {displayLabel}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>

              {/* Center Ego Node */}
              {focus && (
                <g
                  key={`center-${bloomKey}`}
                  data-node-interactive="true"
                  className="rel-node cursor-pointer focus:outline-none"
                  style={{ transform: `translate(${GRAPH_CENTER.x}px, ${GRAPH_CENTER.y}px)` }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Focus character: ${focus.name}. Click to view overview.`}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onSelectNode(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleReset();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectNode(null);
                    }
                  }}
                >
                  <g className="rel-center-bloom">
                    <circle cx={0} cy={0} r={CENTER_NODE_RADIUS + 4} fill="transparent" pointerEvents="all" />
                    <circle
                      cx={0}
                      cy={0}
                      r={CENTER_NODE_RADIUS + 8}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth={1.5}
                      className="rel-center-aura pointer-events-none"
                    />
                    {(() => {
                      const focusAvatar = getAvatar(focus);
                      const focusFailKey = focusAvatar ? `${focus.id}:${focusAvatar.url}` : "";
                      if (focusAvatar && !failedImages[focusFailKey]) {
                        return (
                          <>
                            <circle
                              cx={0}
                              cy={0}
                              r={CENTER_NODE_RADIUS - 1}
                              fill={focusAvatar.dominantColor || "var(--bg-elevated)"}
                              className="pointer-events-none"
                            />
                            <image
                              href={focusAvatar.url}
                              x={-(CENTER_NODE_RADIUS - 1.5)}
                              y={-(CENTER_NODE_RADIUS - 1.5)}
                              width={(CENTER_NODE_RADIUS - 1.5) * 2}
                              height={(CENTER_NODE_RADIUS - 1.5) * 2}
                              preserveAspectRatio={focusAvatar.preserveAspectRatio}
                              clipPath="url(#rel-clip-center)"
                              className="pointer-events-none"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [focusFailKey]: true }))
                              }
                            />
                            <circle
                              cx={0}
                              cy={0}
                              r={CENTER_NODE_RADIUS}
                              fill="none"
                              stroke="var(--accent)"
                              strokeWidth={3}
                              className="rel-node-ring pointer-events-none"
                            />
                          </>
                        );
                      }
                      return (
                        <>
                          <circle
                            cx={0}
                            cy={0}
                            r={CENTER_NODE_RADIUS}
                            fill="var(--bg-elevated)"
                            stroke="var(--accent)"
                            strokeWidth={3}
                            className="rel-node-ring pointer-events-none"
                          />
                          <text
                            x={0}
                            y={1}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={17}
                            fontWeight={800}
                            fontFamily="var(--font-mono)"
                            fill="var(--text-main)"
                            className="pointer-events-none"
                          >
                            {getCharacterInitials(focus.name)}
                          </text>
                        </>
                      );
                    })()}
                    <text
                      x={0}
                      y={CENTER_NODE_RADIUS + 20}
                      textAnchor="middle"
                      fontSize={13.5}
                      fontWeight={800}
                      fontFamily="var(--font-sans)"
                      fill="var(--text-main)"
                      className="pointer-events-none"
                      style={{
                        paintOrder: "stroke",
                        stroke: "var(--bg-surface)",
                        strokeWidth: 5,
                        strokeLinejoin: "round",
                      }}
                    >
                      {focus.name}
                    </text>
                  </g>
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* Mode / Cutoff floating badge */}
        <div
          data-graph-control="true"
          className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-main)]/90 px-2.5 py-1 text-[11px] font-mono font-semibold text-[var(--text-muted)] shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            Arc {spoilerArc}
          </span>
          {activeIfName && (
            <span className="t-chip-in inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2.5 py-1 text-[11px] font-mono font-semibold text-[var(--accent)] shadow-2xs">
              {activeIfName}
            </span>
          )}
          {diffMode && (
            <span className="t-chip-in inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-mono font-semibold text-[var(--text-main)] shadow-2xs">
              Diff vs Canon
            </span>
          )}
        </div>

        {/* Helpful interaction hint */}
        <div
          data-graph-control="true"
          className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-main)]/85 px-2.5 py-1 text-[10px] sm:text-[11px] font-mono text-[var(--text-faint)]"
        >
          <span className="sm:hidden">Tap · Pinch zoom</span>
          <span className="hidden sm:inline">Click inspect</span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline">Double-click node to focus</span>
          <span className="hidden md:inline" aria-hidden="true">·</span>
          <span className="hidden md:inline">Double-click canvas to reset</span>
        </div>

        {/* Export feedback toast */}
        {exportNote && (
          <div
            data-graph-control="true"
            className="t-panel-in absolute bottom-14 left-3 z-20 max-w-xs rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-2 text-[11px] text-[var(--accent-text)] shadow-md"
          >
            {exportNote}
          </div>
        )}

        {/* Empty state overlay */}
        {focus && data.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-end justify-center p-6 pb-16">
            <div className="t-panel-in pointer-events-auto max-w-sm rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)]/95 px-4 py-3 text-center shadow-lg">
              <p className="text-xs font-mono uppercase tracking-wider text-[var(--text-faint)] font-semibold">
                No Visible Bonds
              </p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                No relationships match your current filter and{" "}
                <strong className="text-[var(--text-main)]">Arc {spoilerArc}</strong> cutoff.
              </p>
            </div>
          </div>
        )}

        {/* Bottom Graph Toolbar (centered on mobile, left-aligned on sm+) */}
        <div
          data-graph-control="true"
          className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 sm:left-3 sm:translate-x-0 z-20 flex max-w-[calc(100%-1.25rem)] items-center gap-0.5 sm:gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)]/95 p-1 shadow-xs"
        >
          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out (-)"
            className="h-9 w-9 sm:h-8 sm:w-8 t-press--icon"
          >
            <span className="text-base font-mono leading-none">−</span>
          </Button>
          <span className="min-w-[40px] sm:min-w-[42px] text-center text-[11px] font-mono font-semibold text-[var(--text-muted)] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in (+)"
            className="h-9 w-9 sm:h-8 sm:w-8 t-press--icon"
          >
            <span className="text-base font-mono leading-none">+</span>
          </Button>
          <div className="h-4 w-px bg-[var(--border-subtle)] mx-0.5" aria-hidden="true" />
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            title="Reset view (0)"
            className="h-9 sm:h-8 px-2.5 text-xs font-mono t-press"
          >
            Reset
          </Button>

          <div className="relative" ref={legendRef}>
            <Button
              variant={legendOpen ? "secondary" : "ghost"}
              size="sm"
              onClick={() => {
                setShortcutsOpen(false);
                setLegendOpen((o) => !o);
              }}
              aria-expanded={legendOpen}
              className="h-9 sm:h-8 px-2.5 text-xs font-mono t-press"
            >
              Legend
            </Button>
            {legendOpen && (
              <div className="t-dropdown-in fixed sm:absolute bottom-16 sm:bottom-10 left-3 right-3 sm:left-0 sm:right-auto sm:w-64 z-30 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-3 shadow-xl">
                <div className="text-[11px] font-mono uppercase tracking-wider font-bold text-[var(--text-faint)] mb-2">
                  Edge Colors &amp; Styles
                </div>
                <ul className="space-y-1.5 text-xs">
                  {RELATIONSHIP_FAMILIES.map((family) => {
                    const meta = RELATIONSHIP_FAMILY_META[family];
                    return (
                      <li key={family} className="flex items-center gap-2.5 text-[var(--text-muted)]">
                        <svg width="26" height="8" className="shrink-0" aria-hidden="true">
                          <line
                            x1="0"
                            y1="4"
                            x2="26"
                            y2="4"
                            stroke={meta.colorVar}
                            strokeWidth={2.25}
                            strokeDasharray={meta.strokeSampleDash}
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>{meta.label}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] space-y-1 text-[11px] text-[var(--text-faint)]">
                  <div>Solid = direct · Dashed = crush/platonic/ally/rival · Dotted = acquaintance</div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]" />
                    <span>Dot indicates active IF-route override</span>
                  </div>
                  <div>Dual curved arrows show asymmetric two-way bonds.</div>
                </div>
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportPng}
            disabled={exportState === "saving"}
            title="Export graph as PNG"
            className="h-8 px-2.5 text-xs font-mono t-press hidden sm:inline-flex"
          >
            {exportState === "saving" ? "Saving…" : exportState === "done" ? "Saved!" : "PNG"}
          </Button>

          <div className="relative hidden sm:block" ref={shortcutsRef}>
            <Button
              variant={shortcutsOpen ? "secondary" : "ghost"}
              size="icon"
              onClick={() => {
                setLegendOpen(false);
                setShortcutsOpen((o) => !o);
              }}
              aria-label="Keyboard shortcuts"
              aria-expanded={shortcutsOpen}
              title="Keyboard shortcuts"
              className="h-8 w-8 font-mono text-xs t-press--icon"
            >
              ?
            </Button>
            {shortcutsOpen && (
              <div className="t-dropdown-in absolute bottom-10 left-0 w-56 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-xl space-y-1.5 text-[11px]">
                <div className="font-mono uppercase tracking-wider font-bold text-[var(--text-faint)] mb-1">
                  Shortcuts
                </div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Cycle node</span><kbd className="font-mono text-[var(--text-main)]">← / →</kbd></div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Focus selected</span><kbd className="font-mono text-[var(--text-main)]">Enter</kbd></div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Previous focus</span><kbd className="font-mono text-[var(--text-main)]">B</kbd></div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Filter nodes</span><kbd className="font-mono text-[var(--text-main)]">F</kbd></div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Zoom / Reset</span><kbd className="font-mono text-[var(--text-main)]">+ − 0</kbd></div>
                <div className="flex justify-between gap-2 text-[var(--text-muted)]"><span>Clear selection</span><kbd className="font-mono text-[var(--text-main)]">Esc</kbd></div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);
