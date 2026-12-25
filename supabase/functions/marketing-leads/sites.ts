/** One entry per UltraForge site. A new site is a new entry, not new code. */

export type SiteConfig = {
  id: string;
  label: string;
  kinds: readonly string[];
  origins: readonly string[];
};

export const SITES: Record<string, SiteConfig> = {
  licenselogger: {
    id: "licenselogger",
    label: "LicenseLogger",
    kinds: ["school_demo", "student_waitlist"],
    origins: [
      "https://licenselogger.com",
      "https://www.licenselogger.com",
      "http://localhost:3000",
      "http://localhost:4173",
      "http://localhost:8080",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:4173",
      "http://127.0.0.1:8080",
    ],
  },
};

/** Comma list from the environment. "*" is never honored. */
export function extraOrigins(): string[] {
  const raw = Deno.env.get("MARKETING_LEADS_EXTRA_ORIGINS") ?? "";
  return raw.split(",").map((part) => part.trim()).filter((part) => part.length > 0 && part !== "*");
}

export function originsFor(site: SiteConfig): string[] {
  return [...site.origins, ...extraOrigins()];
}

export function siteById(id: string): SiteConfig | null {
  return SITES[id] ?? null;
}

export function originAllowedForSite(origin: string, site: SiteConfig): boolean {
  return origin.length > 0 && origin !== "*" && originsFor(site).includes(origin);
}

/** True when any configured site may reflect this origin. Used before the body names a site. */
export function originAllowedAnywhere(origin: string): boolean {
  if (origin.length === 0 || origin === "*") return false;
  return Object.values(SITES).some((site) => originAllowedForSite(origin, site));
}
