"use client";

import React from "react";
import {
  Dialog as UiDialog,
  DialogBackdrop as UiDialogBackdrop,
  DialogClose as UiDialogClose,
  DialogContent as UiDialogContent,
  DialogDescription as UiDialogDescription,
  DialogTitle as UiDialogTitle,
  DialogTrigger as UiDialogTrigger,
  DialogViewport as UiDialogViewport,
  type DialogProps,
} from "@ui-sdk/react/dialog";
import { buttonVariants } from "./Button";
import { cn, mergeClassName } from "./cn";

export type DialogMaxWidth = "sm" | "md" | "lg" | "2xl" | "3xl" | "4xl";

const MAX_WIDTH_CLASSES: Record<DialogMaxWidth, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  "2xl": "sm:max-w-2xl",
  "3xl": "sm:max-w-2xl md:max-w-3xl",
  "4xl": "sm:max-w-2xl md:max-w-3xl lg:max-w-4xl",
};

export function Dialog(props: DialogProps) {
  return <UiDialog {...props} />;
}

export const DialogTrigger = UiDialogTrigger;
export const DialogClose = UiDialogClose;

export function DialogBackdrop({
  className,
  ...props
}: React.ComponentProps<typeof UiDialogBackdrop>) {
  return (
    <UiDialogBackdrop
      className={mergeClassName(
        "t-modal-backdrop fixed inset-0 z-50 bg-black/65 backdrop-blur-xs",
        className
      )}
      {...props}
    />
  );
}

export interface DialogContentProps extends React.ComponentProps<typeof UiDialogContent> {
  maxWidth?: DialogMaxWidth;
  align?: "center" | "top";
}

export function DialogViewport({
  align = "center",
  className,
  ...props
}: React.ComponentProps<typeof UiDialogViewport> & { align?: "center" | "top" }) {
  return (
    <UiDialogViewport
      className={mergeClassName(
        cn("ui-modal-viewport", align === "top" && "ui-modal-viewport--top"),
        className
      )}
      {...props}
    />
  );
}

export function DialogContent({
  maxWidth = "lg",
  align = "center",
  className,
  ...props
}: DialogContentProps) {
  return (
    <UiDialogContent
      className={mergeClassName(
        cn(
          "relative flex flex-col overflow-hidden p-0 gap-0",
          "w-full mx-auto",
          align === "top"
            ? "mt-0 mb-auto sm:mt-10 ui-modal-dialog--top"
            : "my-auto ui-modal-dialog",
          MAX_WIDTH_CLASSES[maxWidth],
          "t-modal-surface rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] shadow-2xl",
          "focus:outline-none overscroll-contain"
        ),
        className
      )}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof UiDialogTitle>) {
  return (
    <UiDialogTitle
      className={mergeClassName("text-lg sm:text-xl font-bold tracking-tight text-[var(--text-main)]", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof UiDialogDescription>) {
  return (
    <UiDialogDescription
      className={mergeClassName("text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed", className)}
      {...props}
    />
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "shrink-0 flex items-start justify-between gap-3 px-4 py-3 sm:px-6 sm:py-5 border-b border-[var(--border-subtle)]",
        className
      )}
      {...props}
    />
  );
}

export function DialogBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("ui-modal-body flex-auto min-h-0 overflow-y-auto ui-scrollbar overscroll-contain", className)}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "shrink-0 px-4 py-3 sm:px-6 sm:py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 sm:gap-3",
        className
      )}
      {...props}
    />
  );
}

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  ariaLabel?: string;
  maxWidth?: DialogMaxWidth;
  align?: "center" | "top";
  dismissible?: boolean;
  closeLabel?: string;
  hideCloseButton?: boolean;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  contentClassName?: string;
  bodyClassName?: string;
  onContentKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  ariaLabel,
  maxWidth = "lg",
  align = "center",
  dismissible = true,
  closeLabel = "Close dialog",
  hideCloseButton = false,
  headerExtra,
  footer,
  contentClassName,
  bodyClassName,
  onContentKeyDown,
  children,
}: ModalProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)} dismissible={dismissible}>
      <DialogBackdrop />
      <DialogViewport align={align}>
        <DialogContent
          maxWidth={maxWidth}
          align={align}
          aria-label={!title ? ariaLabel : undefined}
          onKeyDown={onContentKeyDown}
          className={contentClassName}
        >
          {(title || description || !hideCloseButton || headerExtra) && (
            <DialogHeader>
              <div className="min-w-0 flex-1 space-y-1">
                {headerExtra}
                {title && <DialogTitle>{title}</DialogTitle>}
                {description && <DialogDescription>{description}</DialogDescription>}
              </div>
              {!hideCloseButton && (
                <UiDialogClose
                  aria-label={closeLabel}
                  className={buttonVariants({ variant: "ghost", size: "icon", className: "shrink-0 -mr-1 -mt-0.5" })}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </UiDialogClose>
              )}
            </DialogHeader>
          )}
          <DialogBody className={bodyClassName}>{children}</DialogBody>
          {footer && <DialogFooter>{footer}</DialogFooter>}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}
