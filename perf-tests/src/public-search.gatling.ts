import { css, jsonFile, scenario } from "@gatling.io/core";
import { header, http, status } from "@gatling.io/http";
import { PUBLIC_ARTEFACTS_FEEDER } from "./feeder-files.js";
import { pageSimulation } from "./page-simulation.js";

export default pageSimulation(
  scenario("Public search")
    .feed(jsonFile(PUBLIC_ARTEFACTS_FEEDER).circular())
    .exec(
      http("GET /search").get("/search").check(status().is(200)),
      http("GET /search?locationId")
        .get("/search?locationId=#{locationId}")
        .check(status().is(200), css("#location", "data-location-id").isEL("#{locationId}")),
      // Not followed, so this measures the search POST alone and summary-of-publications has its own simulation
      http("POST /search")
        .post("/search")
        .formParam("locationId", "#{locationId}")
        .disableFollowRedirect()
        .check(status().is(302), header("Location").isEL("/summary-of-publications?locationId=#{locationId}"))
    )
);
