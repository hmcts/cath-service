// The courts the fixtures are published to, at the IDs publications.json pins. These were AI CaTH's
// seeded locations until locations came from OG's reference data CSVs; ui-baseline keeps them as its
// own fixture data so pip and CaTH are seeded with the same court at the same ID. Region and
// sub-jurisdiction IDs are the ones location-data.ts seeds.
export const fixtureLocations: FixtureLocation[] = [
  {
    locationId: 1,
    name: "Oxford Combined Court Centre",
    welshName: "Canolfan Llysoedd Cyfun Rhydychen",
    regions: [3],
    subJurisdictions: [1, 4]
  },
  {
    locationId: 2,
    name: "Birmingham Civil and Family Justice Centre",
    welshName: "Canolfan Cyfiawnder Sifil a Theulu Birmingham",
    regions: [2],
    subJurisdictions: [1, 2]
  },
  {
    locationId: 3,
    name: "Manchester Civil Justice Centre",
    welshName: "Canolfan Cyfiawnder Sifil Manceinion",
    regions: [4],
    subJurisdictions: [1]
  },
  {
    locationId: 4,
    name: "Royal Courts of Justice",
    welshName: "Llysoedd Barn Brenhinol",
    regions: [1],
    subJurisdictions: [1, 5, 10, 11, 12]
  },
  {
    locationId: 5,
    name: "Cardiff Civil and Family Justice Centre",
    welshName: "Canolfan Cyfiawnder Sifil a Theulu Caerdydd",
    regions: [5],
    subJurisdictions: [1, 2]
  },
  {
    locationId: 6,
    name: "Leeds Combined Court Centre",
    welshName: "Canolfan Llysoedd Cyfun Leeds",
    regions: [6],
    subJurisdictions: [1, 4]
  },
  {
    locationId: 7,
    name: "Bristol Civil and Family Justice Centre",
    welshName: "Canolfan Cyfiawnder Sifil a Theulu Bryste",
    regions: [3],
    subJurisdictions: [1, 2]
  },
  {
    locationId: 8,
    name: "Liverpool Civil and Family Court",
    welshName: "Llys Sifil a Theulu Lerpwl",
    regions: [4],
    subJurisdictions: [1, 2]
  },
  {
    locationId: 9,
    name: "Single Justice Procedure",
    welshName: "Gweithdrefn Un Ynad",
    regions: [1, 2, 3, 4, 5],
    subJurisdictions: [7]
  },
  {
    locationId: 10,
    name: "Newcastle Combined Court Centre",
    welshName: "Canolfan Llysoedd Cyfun Newcastle",
    regions: [9],
    subJurisdictions: [1, 4]
  },
  {
    locationId: 11,
    name: "Birmingham Crown Court",
    welshName: "Llys y Goron Birmingham",
    regions: [2],
    subJurisdictions: [4]
  },
  {
    locationId: 12,
    name: "Birmingham Magistrates' Court",
    welshName: "Llys Ynadon Birmingham",
    regions: [2],
    subJurisdictions: [7]
  },
  {
    locationId: 13,
    name: "First-tier Tribunal (Special Educational Needs and Disability)",
    welshName: "Tribiwnlys Haen Gyntaf (Anghenion Addysgol Arbennig ac Anabledd)",
    regions: [8],
    subJurisdictions: [18]
  },
  {
    locationId: 14,
    name: "Criminal Injuries Compensation Tribunal",
    welshName: "Tribiwnlys Iawndal am Anafiadau Troseddol",
    regions: [8],
    subJurisdictions: [14]
  },
  {
    locationId: 15,
    name: "East London Tribunal Service",
    welshName: "Gwasanaeth Tribiwnlys Dwyrain Llundain",
    regions: [1],
    subJurisdictions: [13]
  },
  {
    locationId: 16,
    name: "Asylum Support Tribunal",
    welshName: "Tribiwnlys Cefnogi Ceiswyr Lloches",
    regions: [1],
    subJurisdictions: [13]
  },
  {
    locationId: 17,
    name: "Midlands Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Canolbarth Lloegr",
    regions: [2],
    subJurisdictions: [8]
  },
  {
    locationId: 18,
    name: "South East Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant De Ddwyrain",
    regions: [3],
    subJurisdictions: [8]
  },
  {
    locationId: 19,
    name: "Wales and South West Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Cymru a De Orllewin Lloegr",
    regions: [5, 13],
    subJurisdictions: [8]
  },
  {
    locationId: 20,
    name: "Scotland Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Yr Alban",
    regions: [12],
    subJurisdictions: [8]
  },
  {
    locationId: 21,
    name: "North East Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Ddwyrain Lloegr",
    regions: [9],
    subJurisdictions: [8]
  },
  {
    locationId: 22,
    name: "North West Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Gogledd Orllewin Lloegr",
    regions: [4],
    subJurisdictions: [8]
  },
  {
    locationId: 23,
    name: "London Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Llundain",
    regions: [1],
    subJurisdictions: [8]
  },
  {
    locationId: 24,
    name: "Liverpool Social Security and Child Support Tribunal",
    welshName: "Tribiwnlys Nawdd Cymdeithasol a Chynhaliaeth Plant Lerpwl",
    regions: [4],
    subJurisdictions: [8]
  },
  {
    locationId: 25,
    name: "Primary Health Tribunal",
    welshName: "Tribiwnlys Iechyd Sylfaenol",
    regions: [8],
    subJurisdictions: [22]
  },
  {
    locationId: 26,
    name: "Business and Property Division Rolls Building",
    welshName: "Adran Busnes ac Eiddo - Adeilad Rolls",
    regions: [11],
    subJurisdictions: [10]
  },
  {
    locationId: 27,
    name: "First-tier Tribunal (Property Chamber) - Residential Property Division",
    welshName: "Tribiwnlys Haen Gyntaf (Siambr Eiddo) – Adran Eiddo Preswyl",
    regions: [8],
    subJurisdictions: [24]
  }
];

export interface FixtureLocation {
  locationId: number;
  name: string;
  welshName: string;
  regions: number[];
  subJurisdictions: number[];
}
