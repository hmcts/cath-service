import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import {
  buildJurisdictionItems,
  buildRegionItems,
  buildSubJurisdictionItemsByJurisdiction,
  getAllJurisdictions,
  getAllRegions,
  getAllSubJurisdictions,
  getLocationsGroupedByLetter,
  getSubJurisdictionsForJurisdiction,
  type Location
} from "@hmcts/location";
import { savePendingSubscriptions } from "@hmcts/subscriptions";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const content = locale === "cy" ? cy : en;

  const filters: SelectedFilters = {
    jurisdictions: parseIdFilter(req.query.jurisdiction),
    regions: parseIdFilter(req.query.region),
    subJurisdictions: parseIdFilter(req.query.subJurisdiction)
  };

  const allJurisdictions = await getAllJurisdictions();
  const allRegions = await getAllRegions();
  const allSubJurisdictions = await getAllSubJurisdictions();

  const effectiveSubJurisdictions = await expandSubJurisdictions(filters);

  if (!res.locals.navigation) {
    res.locals.navigation = {};
  }
  res.locals.navigation.verifiedItems = buildVerifiedUserNavigation(req.path, locale);

  const filteredGroupedLocations: Record<string, Location[]> = await getLocationsGroupedByLetter(locale, {
    regions: filters.regions.length > 0 ? filters.regions : undefined,
    subJurisdictions: effectiveSubJurisdictions.length > 0 ? effectiveSubJurisdictions : undefined
  });

  const jurisdictionItems = await buildJurisdictionItems(filters.jurisdictions, locale, content.subJurisdictionLabels);
  const regionItems = await buildRegionItems(filters.regions, locale);
  const subJurisdictionItemsByJurisdiction = await buildSubJurisdictionItemsByJurisdiction(filters.subJurisdictions, locale);

  const jurisdictionMap = buildNameMap(allJurisdictions, (j) => j.jurisdictionId, locale);
  const regionMap = buildNameMap(allRegions, (r) => r.regionId, locale);
  const subJurisdictionMap = buildNameMap(allSubJurisdictions, (sj) => sj.subJurisdictionId, locale);
  const subJurisdictionToJurisdiction = new Map(allSubJurisdictions.map((sj) => [sj.subJurisdictionId, sj.jurisdictionId]));

  const removeUrl = (type: FilterType, index: number) => buildRemoveUrl(filters, subJurisdictionToJurisdiction, type, index);

  res.render("location-name-search/index", {
    ...content,
    locale,
    selectedJurisdictions: filters.jurisdictions,
    selectedRegions: filters.regions,
    selectedSubJurisdictions: filters.subJurisdictions,
    selectedJurisdictionsDisplay: filters.jurisdictions.map((j) => jurisdictionMap.get(j) || j.toString()),
    selectedRegionsDisplay: filters.regions.map((r) => regionMap.get(r) || r.toString()),
    selectedSubJurisdictionsDisplay: filters.subJurisdictions.map((sj) => subJurisdictionMap.get(sj) || sj.toString()),
    jurisdictionRemoveUrls: filters.jurisdictions.map((_, i) => removeUrl("jurisdiction", i)),
    subJurisdictionRemoveUrls: filters.subJurisdictions.map((_, i) => removeUrl("subJurisdiction", i)),
    regionRemoveUrls: filters.regions.map((_, i) => removeUrl("region", i)),
    jurisdictionItems,
    regionItems,
    subJurisdictionItemsByJurisdiction,
    availableLetters: Object.keys(filteredGroupedLocations),
    locationGroups: Object.entries(filteredGroupedLocations).map(([letter, locations]): LocationGroup => ({ letter, locations })),
    csrfToken: (req as any).csrfToken?.() || ""
  });
};

const postHandler = async (req: Request, res: Response) => {
  const locationIds = req.body.locationIds;

  // Handle both single and multiple selections
  const selectedLocationIds = Array.isArray(locationIds) ? locationIds : locationIds ? [locationIds] : [];

  if (!req.session.emailSubscriptions) {
    req.session.emailSubscriptions = {};
  }

  const existingPending = req.session.emailSubscriptions.pendingSubscriptions || [];
  const existingConfirmed = req.session.emailSubscriptions.confirmedLocations || [];
  req.session.emailSubscriptions.pendingSubscriptions = [...new Set([...existingConfirmed, ...existingPending, ...selectedLocationIds])];

  if (req.user?.id) {
    try {
      await savePendingSubscriptions(req.app.locals.redisClient, req.user.id, req.session.emailSubscriptions.pendingSubscriptions);
    } catch (err) {
      console.error("Failed to persist pending subscriptions to Redis:", err);
    }
  }

  // Save session before redirect to ensure data persists
  req.session.save((err: Error | null) => {
    if (err) {
      console.error("Error saving session:", err);
      return res.redirect("/location-name-search");
    }
    res.redirect("/pending-subscriptions");
  });
};

function parseIdFilter(param: unknown): number[] {
  if (Array.isArray(param)) return param.map(Number).filter(Number.isFinite);
  if (param && Number.isFinite(Number(param))) return [Number(param)];
  return [];
}

// With jurisdictions selected but no sub-jurisdictions, filter by every sub-jurisdiction of
// the selected jurisdictions.
async function expandSubJurisdictions(filters: SelectedFilters): Promise<number[]> {
  const effective = [...filters.subJurisdictions];
  if (filters.jurisdictions.length === 0 || filters.subJurisdictions.length > 0) return effective;

  for (const jurisdictionId of filters.jurisdictions) {
    effective.push(...(await getSubJurisdictionsForJurisdiction(jurisdictionId)));
  }
  return effective;
}

function buildNameMap<T extends { name: string; welshName: string }>(items: T[], getId: (item: T) => number, locale: string): Map<number, string> {
  return new Map(items.map((item) => [getId(item), locale === "cy" ? item.welshName : item.name]));
}

// Removing a jurisdiction also removes the selected sub-jurisdictions that belong to it.
function buildRemoveUrl(filters: SelectedFilters, subJurisdictionToJurisdiction: Map<number, number>, type: FilterType, index: number): string {
  const removedJurisdiction = type === "jurisdiction" ? filters.jurisdictions[index] : undefined;
  const keep = (filterType: FilterType) => (_: number, i: number) => type !== filterType || i !== index;

  const jurisdictions = filters.jurisdictions.filter(keep("jurisdiction"));
  const subJurisdictions = filters.subJurisdictions
    .filter(keep("subJurisdiction"))
    .filter((sj) => !removedJurisdiction || subJurisdictionToJurisdiction.get(sj) !== removedJurisdiction);
  const regions = filters.regions.filter(keep("region"));

  const params = new URLSearchParams();
  for (const j of jurisdictions) params.append("jurisdiction", j.toString());
  for (const sj of subJurisdictions) params.append("subJurisdiction", sj.toString());
  for (const r of regions) params.append("region", r.toString());

  const queryString = params.toString();
  return `/location-name-search${queryString ? `?${queryString}` : ""}`;
}

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), getHandler];
export const POST: RequestHandler[] = [requireAuth(), blockUserAccess(), postHandler];

interface LocationGroup {
  letter: string;
  locations: Location[];
}

interface SelectedFilters {
  jurisdictions: number[];
  regions: number[];
  subJurisdictions: number[];
}

type FilterType = "jurisdiction" | "subJurisdiction" | "region";
