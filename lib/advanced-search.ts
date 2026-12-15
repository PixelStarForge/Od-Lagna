export interface ParsedAdvancedQuery {
  includeTokens: string[];
  excludeTokens: string[];
  phrases: string[];
  rawClean: string;
}

function splitWordList(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function parseAdvancedQuery(
  rawQuery: string,
  extraInclude = "",
  extraExclude = "",
  exactPhrase = ""
): ParsedAdvancedQuery {
  const includeSet = new Set<string>();
  const excludeSet = new Set<string>();
  const phraseSet = new Set<string>();

  const trimmedPhrase = exactPhrase.trim().toLowerCase();
  if (trimmedPhrase) {
    phraseSet.add(trimmedPhrase);
  }

  for (const tok of splitWordList(extraInclude)) {
    const clean = tok.replace(/^\+/, "");
    if (clean) includeSet.add(clean);
  }
  for (const tok of splitWordList(extraExclude)) {
    const clean = tok.replace(/^-/, "");
    if (clean) excludeSet.add(clean);
  }

  // Extract quoted phrases first from rawQuery
  let remaining = rawQuery || "";
  const quoteRegex = /"([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = quoteRegex.exec(remaining)) !== null) {
    const ph = match[1].trim().toLowerCase();
    if (ph) phraseSet.add(ph);
  }
  remaining = remaining.replace(quoteRegex, " ");

  const cleanParts: string[] = [];
  for (const rawTok of remaining.split(/\s+/)) {
    const tok = rawTok.trim();
    if (!tok) continue;
    if (tok.startsWith("-") && tok.length > 1) {
      excludeSet.add(tok.slice(1).toLowerCase());
    } else if (tok.startsWith("+") && tok.length > 1) {
      const clean = tok.slice(1).toLowerCase();
      includeSet.add(clean);
      cleanParts.push(clean);
    } else {
      const low = tok.toLowerCase();
      includeSet.add(low);
      cleanParts.push(low);
    }
  }

  return {
    includeTokens: Array.from(includeSet),
    excludeTokens: Array.from(excludeSet),
    phrases: Array.from(phraseSet),
    rawClean: cleanParts.join(" "),
  };
}

export function hasAnyAdvancedCriteria(parsed: ParsedAdvancedQuery): boolean {
  return (
    parsed.includeTokens.length > 0 ||
    parsed.excludeTokens.length > 0 ||
    parsed.phrases.length > 0
  );
}

export function matchesAdvancedQuery(
  haystackLower: string,
  parsed: ParsedAdvancedQuery
): boolean {
  for (const ex of parsed.excludeTokens) {
    if (haystackLower.includes(ex)) return false;
  }
  for (const ph of parsed.phrases) {
    if (!haystackLower.includes(ph)) return false;
  }
  for (const inc of parsed.includeTokens) {
    if (!haystackLower.includes(inc)) return false;
  }
  return true;
}
