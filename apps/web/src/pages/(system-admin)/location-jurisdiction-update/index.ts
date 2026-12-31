import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  getLocationJurisdictionDetails,
  type JurisdictionDataSession,
  listJurisdictionsWithSubJurisdictions,
  listRegions,
  updateLocationJurisdictionData
} from "@hmcts/system-admin-pages";
import { toArray } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as JurisdictionDataSession;

  if (!session.locationJurisdiction) {
    return res.redirect("/location-jurisdiction-search");
  }

  const { locationId, locationName } = session.locationJurisdiction;
  const [jurisdictionsWithSubs, regions, locationData] = await Promise.all([
    listJurisdictionsWithSubJurisdictions(),
    listRegions(),
    getLocationJurisdictionDetails(locationId)
  ]);

  const currentSubJurisdictionIds = locationData?.locationSubJurisdictions?.map((lsj: any) => lsj.subJurisdiction?.subJurisdictionId) || [];
  const currentRegionIds = locationData?.locationRegions?.map((lr: any) => lr.region?.regionId) || [];

  const jurisdictionLabelMap: Record<string, string> = {
    Civil: en.civilCourtLabel,
    Crime: en.criminalCourtLabel,
    Family: en.familyCourtLabel,
    Tribunal: en.tribunalLabel
  };

  const subJurisdictionGroups = jurisdictionsWithSubs
    .filter((j) => j.subJurisdictions.length > 0)
    .map((j) => ({
      heading: jurisdictionLabelMap[j.name] || j.name,
      items: j.subJurisdictions.map((s) => ({
        id: `subJurisdiction-${s.subJurisdictionId}`,
        value: s.subJurisdictionId.toString(),
        text: s.name,
        checked: currentSubJurisdictionIds.includes(s.subJurisdictionId)
      }))
    }));

  const regionCheckboxes = regions.map((r) => ({
    id: `region-${r.regionId}`,
    value: r.regionId.toString(),
    text: r.name,
    checked: currentRegionIds.includes(r.regionId)
  }));

  res.render("location-jurisdiction-update/index-dropdowns", {
    ...en,
    locationName,
    subJurisdictionGroups,
    regionCheckboxes,
    cancelHref: en.cancelHref
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as JurisdictionDataSession;

  if (!session.locationJurisdiction) {
    return res.redirect("/location-jurisdiction-search");
  }

  const { locationId } = session.locationJurisdiction;
  const user = {
    userId: req.user?.id || "unknown",
    userEmail: req.user?.email || "unknown",
    userRole: req.user?.role || "SYSTEM_ADMIN",
    userProvenance: req.user?.provenance || "azure-ad"
  };

  const subJurisdictionIds = toNumberIds(req.body.subJurisdictionIds);
  const regionIds = toNumberIds(req.body.regionIds);

  await updateLocationJurisdictionData(locationId, { subJurisdictionIds, regionIds }, user);

  res.redirect("/location-jurisdiction-update-success");
};

function toNumberIds(value: unknown): number[] {
  return toArray(value)
    .map(Number)
    .filter((n) => !Number.isNaN(n));
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
