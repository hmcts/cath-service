import type { Jurisdiction, Region, SubJurisdiction } from "./repository/model.js";

// Locations are not seeded: they come from OG reference data CSVs (shared within the team, not
// committed), loaded with `yarn db:seed:locations <csv>` or System Admin > Reference data upload.
// That upload resolves regions and sub-jurisdictions by name, so these must stay seeded.
export const locationData: {
  regions: Region[];
  jurisdictions: Jurisdiction[];
  subJurisdictions: SubJurisdiction[];
  locationMetadata: SeedLocationMetadata[];
} = {
  regions: [
    {
      regionId: 1,
      name: "London",
      welshName: "Llundain"
    },
    {
      regionId: 2,
      name: "Midlands",
      welshName: "Canolbarth Lloegr"
    },
    {
      regionId: 3,
      name: "South East",
      welshName: "De-ddwyrain Lloegr"
    },
    {
      regionId: 4,
      name: "North West",
      welshName: "Gogledd Orllewin Lloegr"
    },
    {
      regionId: 5,
      name: "Wales",
      welshName: "Cymru"
    },
    {
      regionId: 6,
      name: "Yorkshire",
      welshName: "Swydd Efrog Lloegr"
    },
    {
      regionId: 7,
      name: "East of England",
      welshName: "Dwyrain Lloegr"
    },
    {
      regionId: 8,
      name: "National",
      welshName: "Cenedlaethol"
    },
    {
      regionId: 9,
      name: "North East",
      welshName: "Gogledd-ddwyrain Lloegr"
    },
    {
      regionId: 10,
      name: "Northern Ireland",
      welshName: "Gogledd Iwerddon"
    },
    {
      regionId: 11,
      name: "Royal Courts of Justice Group",
      welshName: "Grŵp y Llysoedd Barn Brenhinol"
    },
    {
      regionId: 12,
      name: "Scotland",
      welshName: "Yr Alban"
    },
    {
      regionId: 13,
      name: "South West",
      welshName: "De-orllewin Lloegr"
    },
    {
      regionId: 14,
      name: "East Midlands",
      welshName: "Dwyrain Canolbarth Lloegr"
    },
    {
      regionId: 15,
      name: "West Midlands",
      welshName: "Gorllewin Canolbarth Lloegr"
    }
  ],
  jurisdictions: [
    {
      jurisdictionId: 1,
      name: "Civil",
      welshName: "Sifil"
    },
    {
      jurisdictionId: 2,
      name: "Family",
      welshName: "Teulu"
    },
    {
      jurisdictionId: 3,
      name: "Crime",
      welshName: "Troseddau"
    },
    {
      jurisdictionId: 4,
      name: "Tribunal",
      welshName: "Tribiwnlys"
    }
  ],
  subJurisdictions: [
    {
      subJurisdictionId: 1,
      name: "Civil Court",
      welshName: "Llys Sifil",
      jurisdictionId: 1
    },
    {
      subJurisdictionId: 2,
      name: "Family Court",
      welshName: "Llys Teulu",
      jurisdictionId: 2
    },
    {
      subJurisdictionId: 3,
      name: "Employment Tribunal",
      welshName: "Tribiwnlys Cyflogaeth",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 4,
      name: "Crown Court",
      welshName: "Llys y Goron",
      jurisdictionId: 3
    },
    {
      subJurisdictionId: 5,
      name: "Court of Appeal (Civil Division)",
      welshName: "Y Llys Apêl (Adran Sifil)",
      jurisdictionId: 1
    },
    {
      subJurisdictionId: 6,
      name: "Immigration and Asylum Chamber",
      welshName: "Siambr Mewnfudo a Lloches",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 7,
      name: "Magistrates Court",
      welshName: "Llys Ynadon",
      jurisdictionId: 3
    },
    {
      subJurisdictionId: 8,
      name: "Social Security and Child Support",
      welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 9,
      name: "Care Standards Tribunal",
      welshName: "Tribiwnlys Safonau Gofal",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 10,
      name: "High Court",
      welshName: "Yr Uchel Lys",
      jurisdictionId: 1
    },
    {
      subJurisdictionId: 11,
      name: "High Court of the Family Division",
      welshName: "Adran Deulu yr Uchel Lys",
      jurisdictionId: 2
    },
    {
      subJurisdictionId: 12,
      name: "Court of Appeal (Criminal Division)",
      welshName: "Y Llys Apêl (Adran Troseddol)",
      jurisdictionId: 3
    },
    {
      subJurisdictionId: 13,
      name: "Asylum Support Tribunal",
      welshName: "Tribiwnlys Cefnogi Ceiswyr Lloches",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 14,
      name: "Criminal Injuries Compensation Tribunal",
      welshName: "Tribiwnlys Digolledu am Anafiadau Troseddol",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 15,
      name: "First-Tier Tribunal (Land Registration Tribunal)",
      welshName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Cofrestru Tir)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 16,
      name: "First-Tier Tribunal (Tax Chamber)",
      welshName: "Tribiwnlys Haen Gyntaf (Siambr Treth)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 17,
      name: "First-Tier Tribunal (War Pensions and Armed Forces Compensation)",
      welshName: "Tribiwnlys Haen Gyntaf (Iawndal Pensiynau Rhyfel a'r Lluoedd Arfog)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 18,
      name: "First-tier Tribunal (Special Educational Needs and Disability)",
      welshName: "Tribiwnlys Haen Gyntaf (Anghenion Addysgol Arbennig ac Anabledd)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 19,
      name: "General Regulatory Chamber",
      welshName: "Siambr Rheoleiddio Cyffredinol",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 20,
      name: "Mental Health Tribunal",
      welshName: "Tribiwnlys Iechyd Meddwl",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 21,
      name: "Pathogens Access Appeal Commission",
      welshName: "Comisiwn Apeliadau Mynediad Pathogenau",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 22,
      name: "Primary Health Tribunal",
      welshName: "Tribiwnlys Iechyd Sylfaenol",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 23,
      name: "Proscribed Organisations Appeal Commission",
      welshName: "Comisiwn Apeliadau Sefydliadau Gwaharddedig",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 24,
      name: "First-tier Tribunal (Property Chamber) - Residential Property Division",
      welshName: "Tribiwnlys Haen Gyntaf (Siambr Eiddo) – Adran Eiddo Preswyl",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 25,
      name: "Special Immigration Appeals Commission",
      welshName: "Comisiwn Apeliadau Mewnfudo Arbennig",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 26,
      name: "Upper Tribunal (Administrative Appeals Chamber)",
      welshName: "Uwch Dribiwnlys (Siambr Apeliadau Gweinyddol)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 27,
      name: "Upper Tribunal (Immigration and Asylum) - Judicial Review",
      welshName: "Siambr Uwch Dribiwnlys (Mewnfudo a Lloches) - Adolygiadau Barnwrol",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 28,
      name: "Upper Tribunal (Immigration and Asylum) - Statutory Appeal",
      welshName: "Siambr Uwch Dribiwnlys (Mewnfudo a Lloches) - Apeliadau Statudol",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 29,
      name: "Upper Tribunal (Lands Chamber)",
      welshName: "Uwch Dribiwnlys (Siambr Tiroedd)",
      jurisdictionId: 4
    },
    {
      subJurisdictionId: 30,
      name: "Upper Tribunal (Tax and Chancery Chamber)",
      welshName: "Uwch Dribiwnlys (Siambr Treth a Siawnsri)",
      jurisdictionId: 4
    }
  ],
  locationMetadata: [
    {
      // OG CaTH uses location 9 for Single Justice Procedure in every environment
      locationId: 9,
      cautionMessage:
        "<strong>Please note:</strong> SJP hearing lists are published up until 10:15am. If no lists are currently displayed, please check again after this time.",
      welshCautionMessage:
        "<strong>Sylwer:</strong> Caiff rhestrau gwrandawiadau'r Weithdrefn Un Ynad (SJP) eu cyhoeddi tan 10:15am. Os nad oes unrhyw restrau yn ymddangos ar hyn o bryd, gwiriwch eto ar ôl yr amser hwn."
    }
  ]
};

// Seeded into location_metadata only once the location exists and has no metadata row, so admin
// edits made through location-metadata-manage are never overwritten by a later deploy.
interface SeedLocationMetadata {
  locationId: number;
  cautionMessage: string;
  welshCautionMessage: string;
}
