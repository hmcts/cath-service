import { forAll, getParameter, global, type ScenarioBuilder, simulation } from "@gatling.io/core";
import { http } from "@gatling.io/http";
import { loadProfileFromParameters, openInjection } from "./injection.js";
import { resolvePageThresholds } from "./load-profile.js";

// Every public page simulation shares the same parameters, protocol, injection and pip-performance's frontEnd thresholds;
// each one only supplies the journey its virtual users follow
export function pageSimulation(scenario: ScenarioBuilder) {
  return simulation((setUp) => {
    const webBaseUrl = getParameter("webBaseUrl", "https://localhost:8080");
    const profile = loadProfileFromParameters();
    const { maxP90Ms, maxP95Ms, maxP99Ms, maxFailedPercent } = resolvePageThresholds({
      maxP90Ms: getParameter("maxP90Ms", "2000"),
      maxP95Ms: getParameter("maxP95Ms", "2500"),
      maxP99Ms: getParameter("maxP99Ms", "2500"),
      maxFailedPercent: getParameter("maxFailedPercent", "1")
    });

    const httpProtocol = http.baseUrl(webBaseUrl).acceptHeader("text/html").userAgentHeader("cath-perf-tests");

    setUp(scenario.injectOpen(...openInjection(profile)))
      .protocols(httpProtocol)
      .assertions(
        global().failedRequests().percent().lt(maxFailedPercent),
        forAll().responseTime().percentile(90).lt(maxP90Ms),
        forAll().responseTime().percentile(95).lt(maxP95Ms),
        forAll().responseTime().percentile(99).lt(maxP99Ms)
      );
  });
}
