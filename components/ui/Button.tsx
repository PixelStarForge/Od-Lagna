"use client";

import React from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import {
  buttonVariants,
  type ButtonSize,
  type ButtonVariant,
} from "./button-variants";

type UiButtonProps = React.ComponentProps<typeof UiButton>;

export { buttonVariants, type ButtonSize, type ButtonVariant };

export interface ButtonProps extends Omit<UiButtonProps, "className"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ButtonProps) {
  return (
    <UiButton
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
