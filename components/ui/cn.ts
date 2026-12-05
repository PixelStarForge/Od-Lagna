export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function mergeClassName<S>(
  base: string,
  extra?: string | ((state: S) => string | undefined)
): string | ((state: S) => string | undefined) {
  if (typeof extra === "function") {
    return (state: S) => cn(base, extra(state));
  }
  return cn(base, extra);
}
