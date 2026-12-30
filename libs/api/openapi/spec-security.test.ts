import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { PUBLISHER_DOCUMENT_PATH, REPO_ROOT } from "./publisher-inputs.js";

const SOURCE_DOCUMENT_PATH = "docs/api/openapi.yaml";
const SPEC_PATHS = [
  SOURCE_DOCUMENT_PATH,
  PUBLISHER_DOCUMENT_PATH,
  "infrastructure/resources/otp/swagger/api-swagger.json",
  "infrastructure/resources/testing-support/swagger/api-swagger.json"
];
const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

describe("OpenAPI spec security and error handling", () => {
  describe.each(SPEC_PATHS)("%s", (specPath) => {
    const spec = loadSpec(specPath);

    it("should declare at least one 4xx response on every operation", () => {
      // Act
      const missing = listOperations(spec)
        .filter(({ responseCodes }) => !hasResponseInClass(responseCodes, "4"))
        .map(({ name }) => name);

      // Assert
      expect(missing).toEqual([]);
    });

    it("should declare at least one 5xx response on every operation", () => {
      // Act
      const missing = listOperations(spec)
        .filter(({ responseCodes }) => !hasResponseInClass(responseCodes, "5"))
        .map(({ name }) => name);

      // Assert
      expect(missing).toEqual([]);
    });

    it("should declare a root security requirement that resolves to a declared scheme", () => {
      // Arrange
      const declaredSchemes = Object.keys(spec.components?.securitySchemes ?? {});

      // Act
      const requiredSchemes = (spec.security ?? []).flatMap((requirement) => Object.keys(requirement));

      // Assert
      expect(requiredSchemes.length).toBeGreaterThan(0);
      expect(requiredSchemes.filter((name) => !declaredSchemes.includes(name))).toEqual([]);
    });

    it("should list no plain HTTP server", () => {
      // Act
      const insecure = (spec.servers ?? []).map(({ url }) => url).filter((url) => url.startsWith("http://"));

      // Assert
      expect(insecure).toEqual([]);
    });
  });

  it.each(["4", "5"])("should not count a default response as %sxx coverage", (statusClass) => {
    // Act
    const isCovered = hasResponseInClass(["200", "default"], statusClass);

    // Assert
    expect(isCovered).toBe(false);
  });
});

function loadSpec(specPath: string): Spec {
  const contents = readFileSync(path.join(REPO_ROOT, specPath), "utf-8");
  return (specPath.endsWith(".json") ? JSON.parse(contents) : parse(contents)) as Spec;
}

function listOperations(spec: Spec) {
  return Object.entries(spec.paths).flatMap(([pathName, pathItem]) =>
    Object.entries(pathItem)
      .filter(([method]) => HTTP_METHODS.includes(method))
      .map(([method, operation]) => ({ name: `${method.toUpperCase()} ${pathName}`, responseCodes: Object.keys(operation.responses ?? {}) }))
  );
}

function hasResponseInClass(responseCodes: string[], statusClass: string) {
  return responseCodes.some((code) => new RegExp(`^${statusClass}(\\d\\d|XX)$`).test(code));
}

interface Spec {
  servers?: Array<{ url: string }>;
  security?: Array<Record<string, string[]>>;
  paths: Record<string, Record<string, { responses?: Record<string, unknown> }>>;
  components?: { securitySchemes?: Record<string, unknown> };
}
