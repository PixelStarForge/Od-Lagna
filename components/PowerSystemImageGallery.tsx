"use client";

import React from "react";
import type { PowerSystemImage } from "../lib/power-system-schema";
import { ImageGallery } from "./ImageGallery";

interface PowerSystemImageGalleryProps {
  images: PowerSystemImage[];
  fallbackArc: string;
  fallbackAlt: string;
  compact?: boolean;
}

export function PowerSystemImageGallery({
  images,
  fallbackArc,
  fallbackAlt,
  compact = false,
}: PowerSystemImageGalleryProps) {
  return (
    <ImageGallery
      images={images}
      fallbackArc={fallbackArc}
      fallbackAlt={fallbackAlt}
      compact={compact}
    />
  );
}
