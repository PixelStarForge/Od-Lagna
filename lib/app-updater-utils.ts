export type MobilePlatform = "ios" | "android";

export function getMobileAppPlatform(): MobilePlatform | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(platform) && navigator.maxTouchPoints > 1)) {
    return "ios";
  }
  if (/android/i.test(ua)) {
    return "android";
  }
  return null;
}

function parseVersionParts(version: string): [number, number, number] | null {
  const cleaned = version.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".");
  if (parts.length < 2) return null;
  const nums = [0, 1, 2].map((i) => Number.parseInt(parts[i] ?? "0", 10));
  if (nums.some((n) => Number.isNaN(n))) return null;
  return [nums[0], nums[1], nums[2]];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersionParts(latest);
  const b = parseVersionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

export interface MobileReleaseCheckResult {
  version: string;
  body?: string;
  downloadUrl: string;
  releaseUrl: string;
}

const GITHUB_RELEASE_API = "https://api.github.com/repos/PixelStarForge/Od-Lagna/releases/latest";
const GITHUB_RELEASES_PAGE = "https://github.com/PixelStarForge/Od-Lagna/releases/latest";

export async function checkLatestMobileRelease(
  currentVersion: string,
  platform: MobilePlatform
): Promise<MobileReleaseCheckResult | null> {
  const res = await fetch(GITHUB_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    tag_name?: string;
    body?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const tag = String(data.tag_name || "").replace(/^v/i, "");
  if (!tag || !isNewerVersion(tag, currentVersion)) {
    return null;
  }

  const ext = platform === "ios" ? ".ipa" : ".apk";
  const matchedAsset = (data.assets || []).find((a) =>
    String(a.name || "").toLowerCase().endsWith(ext)
  );
  const releaseUrl = data.html_url || GITHUB_RELEASES_PAGE;
  return {
    version: tag,
    body: data.body ? data.body.trim().slice(0, 220) : undefined,
    downloadUrl: matchedAsset?.browser_download_url || releaseUrl,
    releaseUrl,
  };
}

export async function openExternalReleaseUrl(url: string): Promise<void> {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } catch {
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }
}
