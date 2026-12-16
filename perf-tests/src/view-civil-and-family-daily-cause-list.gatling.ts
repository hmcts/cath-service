import { jsonFile, scenario, substring } from "@gatling.io/core";
import { http, status } from "@gatling.io/http";
import { PUBLIC_ARTEFACTS_FEEDER } from "./feeder-files.js";
import { pageSimulation } from "./page-simulation.js";

// The heading is an h2 that goes on to name the court, so the check matches its fixed start
const LIST_HEADING = "Civil and Family Daily Cause List";

export default pageSimulation(
  scenario("View civil and family daily cause list")
    .feed(jsonFile(PUBLIC_ARTEFACTS_FEEDER).circular())
    .exec(
      http("GET /civil-and-family-daily-cause-list")
        .get("/civil-and-family-daily-cause-list?artefactId=#{artefactId}")
        .check(status().is(200), substring(LIST_HEADING).exists())
    )
);
