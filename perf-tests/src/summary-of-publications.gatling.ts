import { css, jsonFile, scenario, substring } from "@gatling.io/core";
import { http, status } from "@gatling.io/http";
import { EMPTY_LOCATIONS_FEEDER, PUBLIC_ARTEFACTS_FEEDER } from "./feeder-files.js";
import { pageSimulation } from "./page-simulation.js";

const PUBLICATION_LINK = 'a[href^="/civil-and-family-daily-cause-list?artefactId="]';
const NO_PUBLICATIONS_MESSAGE = "There are no lists available for this court or tribunal today.";

export default pageSimulation(
  scenario("Summary of publications")
    .feed(jsonFile(PUBLIC_ARTEFACTS_FEEDER).circular())
    .exec(
      http("GET /summary-of-publications with publications")
        .get("/summary-of-publications?locationId=#{locationId}")
        .check(status().is(200), css(PUBLICATION_LINK).exists())
    )
    .feed(jsonFile(EMPTY_LOCATIONS_FEEDER).circular())
    .exec(
      http("GET /summary-of-publications without publications")
        .get("/summary-of-publications?locationId=#{locationId}")
        .check(status().is(200), substring(NO_PUBLICATIONS_MESSAGE).exists())
    )
);
