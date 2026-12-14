export interface ListTypeData {
  name: string;
  englishFriendlyName: string;
  welshFriendlyName: string;
  provenance: string[];
  urlPath?: string;
  isNonStrategic: boolean;
  defaultSensitivity: string | null;
  shortenedFriendlyName?: string;
  subJurisdictionIds: number[];
  isScheduledSubscription?: boolean;
}

export const listTypeData: ListTypeData[] = [
  {
    name: "CIVIL_DAILY_CAUSE_LIST",
    englishFriendlyName: "Civil Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Sifil",
    provenance: ["CFT_IDAM"],
    urlPath: "civil-daily-cause-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "FAMILY_DAILY_CAUSE_LIST",
    englishFriendlyName: "Family Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Teulu",
    provenance: ["CFT_IDAM"],
    urlPath: "family-daily-cause-list",
    isNonStrategic: false,
    defaultSensitivity: "Private",
    subJurisdictionIds: [2]
  },
  {
    name: "MAGISTRATES_PUBLIC_LIST",
    englishFriendlyName: "Magistrates Public List",
    welshFriendlyName: "Rhestr Gyhoeddus y Llys Ynadon",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-public-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [7]
  },
  {
    name: "CROWN_ADVANCE_PDDA_LIST",
    englishFriendlyName: "Crown Advance List",
    welshFriendlyName: "Rhestr Ymlaen Llaw Llys y Goron",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "crown-advance-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    subJurisdictionIds: [4]
  },
  {
    name: "CROWN_DAILY_PDDA_LIST",
    englishFriendlyName: "Crown Daily List",
    welshFriendlyName: "Rhestr Ddyddiol Llys y Goron",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "crown-daily-cause-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [4]
  },
  {
    name: "CROWN_FIRM_PDDA_LIST",
    englishFriendlyName: "Crown Firm List",
    welshFriendlyName: "Rhestr Cwmni Llys y Goron",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "crown-firm-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    subJurisdictionIds: [4]
  },
  {
    name: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
    englishFriendlyName: "Civil and Family Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Sifil a Theulu",
    provenance: ["CFT_IDAM"],
    urlPath: "civil-and-family-daily-cause-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "Civil And Family Daily Cause List",
    subJurisdictionIds: [1, 2]
  },
  {
    name: "COP_DAILY_CAUSE_LIST",
    englishFriendlyName: "Court of Protection Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Gwarchod",
    provenance: ["CFT_IDAM"],
    urlPath: "cop-daily-cause-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "COP Daily Cause List",
    subJurisdictionIds: [2, 11]
  },
  {
    name: "PCOL_DAILY_CAUSE_LIST",
    englishFriendlyName: "Possession Claim Online Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Hawliadau Meddiant Ar-lein",
    provenance: ["CFT_IDAM"],
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "PCOL Daily Cause List",
    subJurisdictionIds: [1]
  },
  {
    name: "ET_DAILY_LIST",
    englishFriendlyName: "Employment Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr Gwrandawiadau Dyddiol y Tribiwnlys Cyflogaeth",
    provenance: ["CFT_IDAM"],
    urlPath: "et-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "ET Daily Hearing List",
    subJurisdictionIds: [3]
  },
  {
    name: "ET_FORTNIGHTLY_PRESS_LIST",
    englishFriendlyName: "Employment Tribunal Advance Hearing List",
    welshFriendlyName: "Rhestr Gwrandawiadau Ymlaen llaw y Tribiwnlys Cyflogaeth",
    provenance: ["CFT_IDAM"],
    urlPath: "et-fortnightly-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "ET Advance Hearing List",
    subJurisdictionIds: [3]
  },
  {
    name: "CST_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Care Standards Tribunal Weekly Hearing List",
    welshFriendlyName: "Rhestr Gwrandawiadau Wythnosol y Tribiwnlys Safonau Gofal",
    provenance: ["CFT_IDAM"],
    urlPath: "care-standards-tribunal-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "CST Weekly Hearing List",
    subJurisdictionIds: [9]
  },
  {
    name: "MENTAL_HEALTH_TRIBUNAL_HEARING_LIST",
    englishFriendlyName: "Mental Health Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr Wrandawiadau Dyddiol y Tribiwnlys Iechyd Meddwl",
    provenance: ["PI_AAD"],
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "Mental Health Tribunal Daily Hearing List",
    subJurisdictionIds: [20]
  },
  // RCJ Standard Format
  {
    name: "CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST",
    englishFriendlyName: "Civil Courts at the RCJ Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Sifil yn y Llysoedd Barn Brenhinol",
    provenance: ["CFT_IDAM"],
    urlPath: "civil-courts-rcj-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST",
    englishFriendlyName: "County Court at Central London Civil Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Sifil yn y Llys Sirol yng Nghanol Llundain",
    provenance: ["CFT_IDAM"],
    urlPath: "county-court-central-london-civil-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST",
    englishFriendlyName: "Court of Appeal (Criminal Division) Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Apêl (Adran Troseddol)",
    provenance: ["CRIME_IDAM"],
    urlPath: "court-of-appeal-criminal-division-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [12]
  },
  {
    name: "FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Family Division of the High Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Adran Deulu yr Uchel Lys",
    provenance: ["CFT_IDAM"],
    urlPath: "family-division-high-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [2]
  },
  {
    name: "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST",
    englishFriendlyName: "King's Bench Division Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Adran Mainc y Brenin",
    provenance: ["CFT_IDAM"],
    urlPath: "kings-bench-division-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST",
    englishFriendlyName: "King's Bench Masters Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Meistri Mainc y Brenin",
    provenance: ["CFT_IDAM"],
    urlPath: "kings-bench-masters-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST",
    englishFriendlyName: "Mayor & City Civil Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Sifil y Maer a'r Ddinas",
    provenance: ["CFT_IDAM"],
    urlPath: "mayor-city-civil-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "Mayor & City Civil Daily Cause List",
    subJurisdictionIds: [1]
  },
  {
    name: "SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST",
    englishFriendlyName: "Senior Courts Costs Office Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Swyddfa Costau'r Uwchlysoedd",
    provenance: ["CFT_IDAM"],
    urlPath: "senior-courts-costs-office-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  // RCJ Special Format - London Administrative Court
  {
    name: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "London Administrative Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Gweinyddol Llundain",
    provenance: ["CFT_IDAM"],
    urlPath: "london-administrative-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  // RCJ Special Format - Court of Appeal Civil
  {
    name: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST",
    englishFriendlyName: "Court of Appeal (Civil Division) Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol y Llys Apêl (Adran Sifil)",
    provenance: ["CFT_IDAM"],
    urlPath: "court-of-appeal-civil-division-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [5]
  },
  // Administrative Courts
  {
    name: "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Birmingham Administrative Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Gweinyddol Birmingham",
    provenance: ["CFT_IDAM"],
    urlPath: "birmingham-administrative-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Leeds Administrative Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Gweinyddol Leeds",
    provenance: ["CFT_IDAM"],
    urlPath: "leeds-administrative-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Bristol and Cardiff Administrative Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Gweinyddol Bryste a Chaerdydd",
    provenance: ["CFT_IDAM"],
    urlPath: "bristol-cardiff-administrative-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "Bristol and Cardiff Administrative Court Daily Cause List",
    subJurisdictionIds: [1]
  },
  {
    name: "MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Manchester Administrative Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Gweinyddol Manceinion",
    provenance: ["CFT_IDAM"],
    urlPath: "manchester-administrative-court-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [1]
  },
  {
    name: "SJP_PRESS_LIST",
    englishFriendlyName: "Single Justice Procedure Press List (Full List)",
    welshFriendlyName: "Rhestr y Wasg Y Weithdrefn Un Ynad (Rhestr Lawn)",
    provenance: ["PI_AAD"],
    urlPath: "sjp-press-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    shortenedFriendlyName: "SJP Press List (Full list)",
    subJurisdictionIds: [7]
  },
  {
    name: "SJP_PUBLIC_LIST",
    englishFriendlyName: "Single Justice Procedure Public List (Full List)",
    welshFriendlyName: "Rhestr Gyhoeddus Y Weithdrefn Un Ynad (Rhestr Lawn)",
    provenance: ["PI_AAD"],
    urlPath: "sjp-public-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SJP Public List (Full list)",
    subJurisdictionIds: [7]
  },
  {
    name: "SJP_DELTA_PRESS_LIST",
    englishFriendlyName: "Single Justice Procedure Press List (New Cases)",
    welshFriendlyName: "Rhestr y Wasg Y Weithdrefn Un Ynad (Achosion Newydd)",
    provenance: ["PI_AAD"],
    urlPath: "sjp-delta-press-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    shortenedFriendlyName: "SJP Press List (New cases)",
    subJurisdictionIds: [7]
  },
  {
    name: "SJP_DELTA_PUBLIC_LIST",
    englishFriendlyName: "Single Justice Procedure Public List (New Cases)",
    welshFriendlyName: "Rhestr Gyhoeddus Y Weithdrefn Un Ynad (Achosion Newydd)",
    provenance: ["PI_AAD"],
    urlPath: "sjp-delta-public-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SJP Public List (New cases)",
    subJurisdictionIds: [7]
  },
  {
    name: "SIAC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Special Immigration Appeals Commission Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol y Comisiwn Apeliadau Mewnfudo Arbennig",
    provenance: ["CFT_IDAM"],
    urlPath: "siac-poac-paac-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SIAC Weekly Hearing List",
    subJurisdictionIds: [25]
  },
  {
    name: "POAC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Proscribed Organisations Appeal Commission Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol y Comisiwn Apeliadau Sefydliadau Gwaharddedig",
    provenance: ["CFT_IDAM"],
    urlPath: "siac-poac-paac-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "POAC Weekly Hearing List",
    subJurisdictionIds: [23]
  },
  {
    name: "PAAC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Pathogens Access Appeal Commission Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol y Comisiwn Apeliadau Mynediad Pathogenau",
    provenance: ["CFT_IDAM"],
    urlPath: "siac-poac-paac-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "PAAC Weekly Hearing List",
    subJurisdictionIds: [21]
  },
  {
    name: "FTT_TAX_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Tax Chamber) Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol Tribiwnlys Haen Gyntaf (Siambr Treth)",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-tax-chamber-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT Tax Weekly Hearing List",
    subJurisdictionIds: [16]
  },
  {
    name: "FTT_LR_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Land Registration Tribunal) Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol Tribiwnlys Haen Gyntaf (Tribiwnlys Cofrestru Tir)",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-lands-registration-tribunal-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (LR) Weekly Hearing List",
    subJurisdictionIds: [15]
  },
  {
    name: "RPT_EASTERN_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): Eastern region Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr o Wrandawiadau Wythnosol rhanbarth Dwyrain Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) Eastern Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "RPT_LONDON_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): London region Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr o Wrandawiadau Wythnosol rhanbarth Llundain",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) London Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "RPT_MIDLANDS_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): Midlands region Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr o Wrandawiadau Wythnosol rhanbarth Canolbarth Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) Midlands Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "RPT_NORTHERN_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): Northern region Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr o Wrandawiadau Wythnosol rhanbarth Gogledd Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) Northern Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "RPT_SOUTHERN_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): Southern region Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr o Wrandawiadau Wythnosol rhanbarth De Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) Southern Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Residential Property Tribunal): Market Rents Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Tribiwnlys Eiddo Preswyl): Rhestr Gwrandawiadau Wythnosol Rhenti'r Farchnad",
    provenance: ["CFT_IDAM"],
    urlPath: "ftt-rpt-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "FTT (RPT) Market Rents Weekly Hearing List",
    subJurisdictionIds: [24]
  },
  {
    name: "SEND_DAILY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (Special Educational Needs and Disability) Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Haen Gyntaf (Anghenion Addysgol Arbennig ac Anabledd)",
    provenance: ["CFT_IDAM"],
    urlPath: "send-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Private",
    shortenedFriendlyName: "SEND Daily Hearing List",
    subJurisdictionIds: [18]
  },
  {
    name: "CIC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Criminal Injuries Compensation Weekly Hearing List",
    welshFriendlyName: "Rhestr Gwrandawiadau Wythnosol y Tribiwnlys Digolledu am Anafiadau Troseddol",
    provenance: ["CFT_IDAM"],
    urlPath: "cic-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "CIC Weekly Hearing List",
    subJurisdictionIds: [14]
  },
  {
    name: "AST_DAILY_HEARING_LIST",
    englishFriendlyName: "Asylum Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol Tribiwnlys Cefnogi Ceiswyr Lloches",
    provenance: ["CFT_IDAM"],
    urlPath: "ast-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "AST Daily Hearing List",
    subJurisdictionIds: [13]
  },
  {
    name: "GRC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "General Regulatory Chamber Weekly Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Wythnosol y Siambr Rheoleiddio Cyffredinol",
    shortenedFriendlyName: "GRC Weekly Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "grc-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [19]
  },
  {
    name: "WPAFCC_WEEKLY_HEARING_LIST",
    englishFriendlyName: "First-tier Tribunal (War Pensions and Armed Forces Compensation) Weekly Hearing List",
    welshFriendlyName: "Tribiwnlys Haen Gyntaf (Iawndal Pensiynau Rhyfel a'r Lluoedd Arfog) - Rhestr o Wrandawiadau Wythnosol",
    shortenedFriendlyName: "WPAFCC Weekly Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "wpafcc-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [17]
  },
  {
    name: "UT_IAC_STATUTORY_APPEALS_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber Statutory Appeal Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Siambr Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol - Apeliadau Statudol",
    shortenedFriendlyName: "UT IAC Statutory Appeal Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-statutory-appeal-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [28]
  },
  {
    name: "UT_IAC_JR_LONDON_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: London Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol Siambr Adolygiadau Barnwrol Llundain",
    shortenedFriendlyName: "UTIAC (JR) - London Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-jr-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [27]
  },
  {
    name: "UT_IAC_JR_LEEDS_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Leeds Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol Siambr Adolygiadau Barnwrol Leeds",
    shortenedFriendlyName: "UTIAC (JR) - Leeds Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-jr-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [27]
  },
  {
    name: "UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Manchester Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol Siambr Adolygiadau Barnwrol Manceinion",
    shortenedFriendlyName: "UTIAC (JR) - Manchester Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-jr-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [27]
  },
  {
    name: "UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Birmingham Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol Siambr Adolygiadau Barnwrol Birmingham",
    shortenedFriendlyName: "UTIAC (JR) - Birmingham Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-jr-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [27]
  },
  {
    name: "UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Immigration and Asylum) Chamber - Judicial Review: Bristol and Cardiff Daily Hearing List",
    welshFriendlyName: "Uwch Dribiwnlys (Mewnfudo a Lloches) - Rhestr o Wrandawiadau Dyddiol Siambr Adolygiadau Barnwrol Bryste a Caerdydd",
    shortenedFriendlyName: "UTIAC (JR) - Bristol and Cardiff Daily Hearing List",
    provenance: ["CFT_IDAM"],
    urlPath: "utiac-jr-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [27]
  },
  // SSCS Daily Hearing Lists
  {
    name: "SSCS_MIDLANDS_DAILY_HEARING_LIST",
    englishFriendlyName: "Midlands Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Canolbarth Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS Midlands Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_SOUTH_EAST_DAILY_HEARING_LIST",
    englishFriendlyName: "South East Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant De Ddwyrain Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS South East Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST",
    englishFriendlyName: "Wales and South West Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Cymru a De Orllewin Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS Wales and South West Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_SCOTLAND_DAILY_HEARING_LIST",
    englishFriendlyName: "Scotland Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Yr Alban",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS Scotland Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_NORTH_EAST_DAILY_HEARING_LIST",
    englishFriendlyName: "North East Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Gogledd Ddwyrain Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS North East Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_NORTH_WEST_DAILY_HEARING_LIST",
    englishFriendlyName: "North West Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Gogledd Orllewin Lloegr",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS North West Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "SSCS_LONDON_DAILY_HEARING_LIST",
    englishFriendlyName: "London Social Security and Child Support Tribunal Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol y Tribiwnlys Nawdd Cymdeithasol a Chynnal Plant Llundain",
    provenance: ["CFT_IDAM"],
    urlPath: "sscs-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "SSCS London Daily Hearing List",
    subJurisdictionIds: [8]
  },
  {
    name: "MAGISTRATES_STANDARD_LIST",
    englishFriendlyName: "Magistrates Standard List",
    welshFriendlyName: "Rhestr Safonol y Llys Ynadon",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-standard-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    subJurisdictionIds: [7]
  },
  {
    name: "UT_T_AND_CC_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal Tax and Chancery Chamber Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol Uwch Dribiwnlys (Siambr Treth a Siawnsri)",
    provenance: ["CFT_IDAM"],
    urlPath: "upper-tribunal-tax-and-chancery-chamber-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "UT (T and CC) Daily Hearing List",
    subJurisdictionIds: [30]
  },
  {
    name: "UT_LC_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Lands Chamber) Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol Uwch Dribiwnlys (Siambr Tiroedd)",
    provenance: ["CFT_IDAM"],
    urlPath: "upper-tribunal-lands-chamber-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "UT (LC) Daily Hearing List",
    subJurisdictionIds: [29]
  },
  {
    name: "UT_AAC_DAILY_HEARING_LIST",
    englishFriendlyName: "Upper Tribunal (Administrative Appeals Chamber) Daily Hearing List",
    welshFriendlyName: "Rhestr o Wrandawiadau Dyddiol Uwch Dribiwnlys (Siambr Apeliadau Gweinyddol)",
    provenance: ["CFT_IDAM"],
    urlPath: "upper-tribunal-administrative-appeals-chamber-daily-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    shortenedFriendlyName: "UT (AAC) Daily Hearing List",
    subJurisdictionIds: [26]
  },
  {
    name: "PHT_WEEKLY_HEARING_LIST",
    englishFriendlyName: "Primary Health Tribunal Weekly Hearing List",
    welshFriendlyName: "Rhestr Gwrandawiadau Wythnosol y Tribiwnlys Iechyd Sylfaenol",
    provenance: ["CFT_IDAM"],
    urlPath: "pht-weekly-hearing-list",
    isNonStrategic: true,
    defaultSensitivity: null,
    shortenedFriendlyName: "PHT Weekly Hearing List",
    subJurisdictionIds: [22]
  },
  {
    name: "MAGISTRATES_ADULT_COURT_LIST_DAILY",
    englishFriendlyName: "Magistrates Adult Court List - Daily",
    welshFriendlyName: "Rhestr Llys Ynadon Oedolion - Dyddiol",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-adult-court-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    subJurisdictionIds: [7],
    isScheduledSubscription: true
  },
  {
    name: "MAGISTRATES_ADULT_COURT_LIST_FUTURE",
    englishFriendlyName: "Magistrates Adult Court List - Future",
    welshFriendlyName: "Rhestr Llys Ynadon Oedolion – Dyfodol",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-adult-court-list",
    isNonStrategic: false,
    defaultSensitivity: "Classified",
    subJurisdictionIds: [7]
  },
  {
    name: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY",
    englishFriendlyName: "Magistrates Public Adult Court List - Daily",
    welshFriendlyName: "Rhestr Achosion Cyhoeddus Llys Ynadon (Oedolion) - Dyddiol",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-public-adult-court-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [7],
    isScheduledSubscription: true
  },
  {
    name: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE",
    englishFriendlyName: "Magistrates Public Adult Court List - Future",
    welshFriendlyName: "Rhestr Achosion Cyhoeddus Llys Ynadon (Oedolion) - Dyfodol",
    provenance: ["CRIME_IDAM", "PI_AAD"],
    urlPath: "magistrates-public-adult-court-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [7]
  },
  {
    name: "TRAFFIC_VIRTUAL_COURTS_LIST",
    englishFriendlyName: "Traffic Virtual Courts List",
    welshFriendlyName: "Rhestr y Llys ar gyfer Achosion Traffig sydd i'w cynnal yn rhithiol",
    provenance: ["CRIME_IDAM"],
    isNonStrategic: false,
    defaultSensitivity: null,
    subJurisdictionIds: [7]
  },
  // Business and Property Division Rolls Building — Excel non-strategic multi-tab lists
  {
    name: "BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST",
    englishFriendlyName: "Business and Property Division Rolls Building Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Adran Busnes ac Eiddo - Adeilad Rolls",
    provenance: ["CFT_IDAM"],
    urlPath: "business-and-property-division-rolls-building-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [10]
  },
  {
    name: "INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST",
    englishFriendlyName: "Interim Applications Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Ceisiadau Interim",
    provenance: ["CFT_IDAM"],
    urlPath: "interim-applications-daily-cause-list",
    isNonStrategic: true,
    defaultSensitivity: "Public",
    subJurisdictionIds: [10]
  },
  {
    name: "BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST",
    englishFriendlyName: "Business & Property Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Busnes ac Eiddo",
    provenance: ["CFT_IDAM"],
    urlPath: "business-and-property-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [10]
  },
  {
    name: "CIRCUIT_COMMERCIAL_COURT_DAILY_CAUSE_LIST",
    englishFriendlyName: "Circuit Commercial Court Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Llys Masnachol Cylchdaith",
    provenance: ["CFT_IDAM"],
    urlPath: "circuit-commercial-court-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [10]
  },
  {
    name: "HIGH_COURT_CIVIL_DAILY_CAUSE_LIST",
    englishFriendlyName: "High Court Civil Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Sifil yr Uchel Lys",
    provenance: ["CFT_IDAM"],
    urlPath: "high-court-civil-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [10]
  },
  {
    name: "HIGH_COURT_FAMILY_DAILY_CAUSE_LIST",
    englishFriendlyName: "High Court Family Daily Cause List",
    welshFriendlyName: "Rhestr Achosion Dyddiol Teulu yr Uchel Lys",
    provenance: ["CFT_IDAM"],
    urlPath: "high-court-family-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [11]
  },
  {
    name: "IAC_DAILY_LIST",
    englishFriendlyName: "Immigration and Asylum Chamber Daily List",
    welshFriendlyName: "Rhestr Ddyddiol y Siambr Mewnfudo a Lloches",
    shortenedFriendlyName: "IAC Daily List",
    provenance: ["CFT_IDAM"],
    urlPath: "iac-daily-list",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [6]
  },
  {
    name: "IAC_DAILY_LIST_ADDITIONAL_CASES",
    englishFriendlyName: "Immigration and Asylum Chamber Daily List - Additional Cases",
    welshFriendlyName: "Rhestr Dyddiol y Siambr Mewnfudo a Lloches – Achosion Ychwanegol",
    shortenedFriendlyName: "IAC Daily List – Additional Cases",
    provenance: ["CFT_IDAM"],
    urlPath: "iac-daily-list-additional-cases",
    isNonStrategic: false,
    defaultSensitivity: "Public",
    subJurisdictionIds: [6]
  }
];
