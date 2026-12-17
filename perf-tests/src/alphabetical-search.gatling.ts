import { jsonFile, scenario } from "@gatling.io/core";
import { http, status } from "@gatling.io/http";
import { ALPHABETICAL_FILTERS_FEEDER } from "./feeder-files.js";
import { pageSimulation } from "./page-simulation.js";

// The cost depends on the filters: a jurisdiction alone also loads all its sub-jurisdictions
export default pageSimulation(
  scenario("Alphabetical search")
    .feed(jsonFile(ALPHABETICAL_FILTERS_FEEDER).circular())
    .exec(
      http("GET /alphabetical-search").get("/alphabetical-search").check(status().is(200)),
      http("GET /alphabetical-search?jurisdiction").get("/alphabetical-search?jurisdiction=#{jurisdictionId}").check(status().is(200)),
      http("GET /alphabetical-search?region&subJurisdiction").get("/alphabetical-search?region=#{regionId}&#{subJurisdictionQuery}").check(status().is(200))
    )
);
