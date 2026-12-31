import {
  buildJurisdictionItems,
  buildRegionItems,
  buildSubJurisdictionItemsByJurisdiction,
  getAllJurisdictions,
  getAllRegions,
  getAllSubJurisdictions,
  getLocationsGroupedByLetter,
  getSubJurisdictionsForJurisdiction,
  resolveFilterValues
} from "@hmcts/location";
import { toArray } from "@hmcts/web-core";
import type { Request, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const GET = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const content = locale === "cy" ? cy : en;

  const jurisdictionParam = req.query.jurisdiction;
  const regionParam = req.query.region;
  const subJurisdictionParam = req.query.subJurisdiction;

  const namedFilters = await resolveFilterValues(req.query.filterValues, req.query.clear);

  const selectedJurisdictions = mergeIds(toIds(jurisdictionParam), namedFilters.jurisdictions);
  const selectedRegions = mergeIds(toIds(regionParam), namedFilters.regions);
  const selectedSubJurisdictions = mergeIds(toIds(subJurisdictionParam), namedFilters.subJurisdictions);

  const allJurisdictions = await getAllJurisdictions();
  const allRegions = await getAllRegions();
  const allSubJurisdictions = await getAllSubJurisdictions();

  // If jurisdictions are selected but no sub-jurisdictions, include all sub-jurisdictions from selected jurisdictions
  const effectiveSubJurisdictions = [...selectedSubJurisdictions];
  if (selectedJurisdictions.length > 0 && selectedSubJurisdictions.length === 0) {
    for (const jurisdictionId of selectedJurisdictions) {
      const subJuris = await getSubJurisdictionsForJurisdiction(jurisdictionId);
      effectiveSubJurisdictions.push(...subJuris);
    }
  }

  // Recalculate grouped locations with effective filters
  const filteredGroupedLocations = await getLocationsGroupedByLetter(locale, {
    regions: selectedRegions.length > 0 ? selectedRegions : undefined,
    subJurisdictions: effectiveSubJurisdictions.length > 0 ? effectiveSubJurisdictions : undefined
  });

  // Build jurisdiction items
  const jurisdictionItems = await buildJurisdictionItems(selectedJurisdictions, locale, content.subJurisdictionLabels);

  // Build region items
  const regionItems = await buildRegionItems(selectedRegions, locale);

  // Build sub-jurisdiction items grouped by jurisdiction
  const subJurisdictionItemsByJurisdiction = await buildSubJurisdictionItemsByJurisdiction(selectedSubJurisdictions, locale);

  // Build display name maps
  const jurisdictionMap: Record<number, string> = {};
  allJurisdictions.forEach((j) => {
    jurisdictionMap[j.jurisdictionId] = locale === "cy" ? j.welshName : j.name;
  });

  const regionMap: Record<number, string> = {};
  allRegions.forEach((r) => {
    regionMap[r.regionId] = locale === "cy" ? r.welshName : r.name;
  });

  const subJurisdictionMap: Record<number, string> = {};
  const subJurisdictionToJurisdiction: Record<number, number> = {};
  allSubJurisdictions.forEach((s) => {
    subJurisdictionMap[s.subJurisdictionId] = locale === "cy" ? s.welshName : s.name;
    subJurisdictionToJurisdiction[s.subJurisdictionId] = s.jurisdictionId;
  });

  // Map selected values to display names
  const selectedJurisdictionsDisplay = selectedJurisdictions.map((j) => jurisdictionMap[j] || j.toString());
  const selectedRegionsDisplay = selectedRegions.map((r) => regionMap[r] || r.toString());
  const selectedSubJurisdictionsDisplay = selectedSubJurisdictions.map((s) => subJurisdictionMap[s] || s.toString());

  // Build remove URLs for each filter
  const buildRemoveUrl = (type: string, index: number) => {
    const params = new URLSearchParams();

    let removedJurisdiction: number | null = null;

    if (type === "jurisdiction") {
      selectedJurisdictions.forEach((j, i) => {
        if (i !== index) {
          params.append("jurisdiction", j.toString());
        } else {
          removedJurisdiction = j;
        }
      });
    } else {
      selectedJurisdictions.forEach((j) => {
        params.append("jurisdiction", j.toString());
      });
    }

    if (type === "subJurisdiction") {
      selectedSubJurisdictions.forEach((s, i) => {
        if (i !== index) {
          params.append("subJurisdiction", s.toString());
        }
      });
    } else {
      selectedSubJurisdictions.forEach((s) => {
        // If we're removing a jurisdiction, also remove its associated sub-jurisdictions
        if (removedJurisdiction && subJurisdictionToJurisdiction[s] === removedJurisdiction) {
          return;
        }
        params.append("subJurisdiction", s.toString());
      });
    }

    if (type === "region") {
      selectedRegions.forEach((r, i) => {
        if (i !== index) {
          params.append("region", r.toString());
        }
      });
    } else {
      selectedRegions.forEach((r) => {
        params.append("region", r.toString());
      });
    }

    const queryString = params.toString();
    return queryString ? `/alphabetical-search?${queryString}` : "/alphabetical-search";
  };

  const jurisdictionRemoveUrls = selectedJurisdictions.map((_, i) => buildRemoveUrl("jurisdiction", i));
  const subJurisdictionRemoveUrls = selectedSubJurisdictions.map((_, i) => buildRemoveUrl("subJurisdiction", i));
  const regionRemoveUrls = selectedRegions.map((_, i) => buildRemoveUrl("region", i));

  // Get available letters
  const availableLetters = Object.keys(filteredGroupedLocations);

  // Build table rows for court listings
  const tableRows: any[] = [];
  Object.entries(filteredGroupedLocations).forEach(([letter, locations]) => {
    locations.forEach((location: any, index: number) => {
      tableRows.push({
        letter: index === 0 ? letter : "",
        location,
        isFirst: index === 0
      });
    });
  });

  res.render("alphabetical-search/index", {
    en,
    cy,
    groupedLocations: filteredGroupedLocations,
    selectedJurisdictions,
    selectedRegions,
    selectedSubJurisdictions,
    selectedJurisdictionsDisplay,
    selectedRegionsDisplay,
    selectedSubJurisdictionsDisplay,
    jurisdictionRemoveUrls,
    subJurisdictionRemoveUrls,
    regionRemoveUrls,
    jurisdictionItems,
    regionItems,
    subJurisdictionItemsByJurisdiction,
    availableLetters,
    tableRows
  });
};

function toIds(param: unknown): number[] {
  return toArray(param)
    .map(Number)
    .filter((id) => Number.isInteger(id));
}

function mergeIds(ids: number[], extraIds: number[]): number[] {
  return [...new Set([...ids, ...extraIds])];
}
