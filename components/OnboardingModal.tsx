"use client";

import React from "react";
import { usePreferences } from "../lib/preferences";
import { SpoilerControls } from "./SpoilerControls";
import { Badge, Button, Modal } from "./ui";

export function OnboardingModal() {
  const { mounted, onboardingSeen, setOnboardingSeen } = usePreferences();

  if (!mounted || onboardingSeen) {
    return null;
  }

  const handleDismiss = () => {
    setOnboardingSeen(true);
  };

  return (
    <Modal
      open={true}
      onOpenChange={(open) => {
        if (!open) handleDismiss();
      }}
      maxWidth="lg"
      closeLabel="Close spoiler setup"
      headerExtra={
        <Badge variant="accent" size="sm" className="mb-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <span>Spoiler Protection Active</span>
        </Badge>
      }
      title="Welcome to Od-Lagna"
      description="This archive indexes author Q&As across the entire Re:Zero storyline. To protect your reading experience, spoilers are filtered by default. Select your current story progress below:"
      bodyClassName="p-4 sm:p-6"
      footer={
        <>
          <p className="text-xs text-[var(--text-muted)] text-center sm:text-left">
            You can change this anytime via the Settings icon in the header.
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={handleDismiss}
            className="w-full sm:w-auto shrink-0"
          >
            Confirm &amp; Enter Archive
          </Button>
        </>
      }
    >
      <SpoilerControls compact idPrefix="onboarding" />
    </Modal>
  );
}
