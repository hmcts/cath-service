import {
  atOnceUsers,
  constantUsersPerSec,
  exec,
  forAll,
  GlobalStore,
  getParameter,
  global,
  jsonFile,
  percent,
  RawFileBody,
  rampUsersPerSec,
  scenario,
  simulation
} from "@gatling.io/core";
import { http, RawFileBodyPart, status } from "@gatling.io/http";
import { resolveLoadProfile, resolveThresholds } from "./load-profile.js";
import { type PayloadShape, selectShapes } from "./payload-shapes.js";
import { PUBLICATION_PATH, publicationHeaders, publicationSlot, requestName } from "./publication-request.js";
import { bearerToken, tokenScenario, waitForToken } from "./token.js";

const SEQUENCE_KEY = "publicationSequence";
// Written by scripts/prepare.ts: the run id and the perf locations it seeded
const RUN_FILE = "generated/run.json";

export default simulation((setUp) => {
  const baseUrl = getParameter("baseUrl", "http://localhost:3001");
  const profile = resolveLoadProfile({
    profile: getParameter("profile", "custom"),
    users: getParameter("users", "1"),
    rampSeconds: getParameter("rampSeconds", "10"),
    durationSeconds: getParameter("durationSeconds", "30")
  });
  const shapes = selectShapes(getParameter("shapes", ""));
  const { maxP99Ms, maxFailedPercent } = resolveThresholds({
    maxP99Ms: getParameter("maxP99Ms", "60000"),
    maxFailedPercent: getParameter("maxFailedPercent", "1")
  });
  // The token is refreshed 5 minutes before it expires, so requests still in flight when the token user stops keep a valid one
  const runSeconds = profile.rampSeconds + profile.durationSeconds;

  const httpProtocol = http.baseUrl(baseUrl).acceptHeader("application/json").userAgentHeader("cath-perf-tests");

  const publications = scenario("Publication ingestion")
    .feed(jsonFile(RUN_FILE).circular())
    .exec(waitForToken)
    .exec((session) => {
      const sequence = GlobalStore.update<number>(SEQUENCE_KEY, (current) => (current ?? -1) + 1) ?? 0;
      const locationIds = session.get<string>("locationIds").split(",");
      const slot = publicationSlot(sequence, locationIds, session.get<number>("runStartedAtMs"));
      return session.setAll({ ...slot, sourceArtefactId: `${session.get<string>("runId")}${sequence}` });
    })
    .randomSwitch()
    .on(...shapes.map((shape) => percent(shape.weight).then(exec(publish(shape)))));

  const injection =
    profile.rampSeconds > 0
      ? [rampUsersPerSec(0).to(profile.usersPerSecond).during(profile.rampSeconds), constantUsersPerSec(profile.usersPerSecond).during(profile.durationSeconds)]
      : [constantUsersPerSec(profile.usersPerSecond).during(profile.durationSeconds)];

  setUp(tokenScenario(runSeconds).injectOpen(atOnceUsers(1)), publications.injectOpen(...injection))
    .protocols(httpProtocol)
    .assertions(global().failedRequests().percent().lt(maxFailedPercent), forAll().responseTime().percentile(99).lt(maxP99Ms));
});

function publish(shape: PayloadShape) {
  const request = http(requestName(shape.name))
    .post(PUBLICATION_PATH)
    .header("Authorization", () => bearerToken())
    .headers(
      publicationHeaders(
        shape,
        { courtId: "#{courtId}", contentDate: "#{contentDate}", displayFrom: "#{displayFrom}", displayTo: "#{displayTo}" },
        "#{sourceArtefactId}"
      )
    )
    .check(status().is(201));

  return shape.format === "flat-file"
    ? request.bodyPart(RawFileBodyPart("file", shape.file).fileName("#{sourceArtefactId}.pdf").contentType("application/octet-stream"))
    : request.header("Content-Type", "application/json").body(RawFileBody(shape.file));
}
