"use client";

import React from "react";
import dynamic from "next/dynamic";
import { getEditorTargetKey, useAdmin } from "../../lib/admin-auth";

const AdminLoginModal = dynamic(
  () => import("./AdminLoginModal").then((m) => m.AdminLoginModal),
  { ssr: false }
);
const AdminEditorModal = dynamic(
  () => import("./AdminEditorModal").then((m) => m.AdminEditorModal),
  { ssr: false }
);
const AdminBar = dynamic(
  () => import("./AdminBar").then((m) => m.AdminBar),
  { ssr: false }
);

/**
 * Lazy-loads admin UI strictly when login modal is open or an admin session exists.
 * Normal 200k visitors download 0 KB of admin UI bundles.
 */
export function AdminOverlayRoot() {
  const { admin, isLoginOpen, editingTarget } = useAdmin();

  if (!admin && !isLoginOpen && !editingTarget) {
    return null;
  }

  return (
    <>
      {isLoginOpen && <AdminLoginModal />}
      {editingTarget && (
        <AdminEditorModal
          key={getEditorTargetKey(editingTarget)}
        />
      )}
      {admin && <AdminBar />}
    </>
  );
}
