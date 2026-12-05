"use client";

import type React from "react";
import { CustomSelect, type SelectOption } from "../CustomSelect";
import { CustomMultiSelect, type MultiSelectOption } from "../CustomMultiSelect";

export type SelectOptionItem = MultiSelectOption;
export type SelectProps = React.ComponentProps<typeof CustomSelect>;
export type MultiSelectProps = React.ComponentProps<typeof CustomMultiSelect>;

export {
  CustomSelect as Select,
  CustomMultiSelect as MultiSelect,
  type SelectOption,
  type MultiSelectOption,
};
