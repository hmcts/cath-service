import { getMigrationUsers } from "@hmcts/pip-api-client";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import type { UserSource } from "./source.js";

export function createHttpUserSource(): UserSource {
  return {
    fetchUsers: async ({ lastSignedInFrom, lastSignedInTo }, mode = "background") => {
      const result = await getMigrationUsers({ lastSignedInDateFrom: lastSignedInFrom, lastSignedInDateTo: lastSignedInTo }, mode);
      switch (result.kind) {
        case "users":
          return result.users;
        case "not-configured":
          throw new PipUnavailableError("not-configured");
        case "unauthorised":
          throw new PipUnavailableError("not-authorised");
        case "unexpected-response":
          throw new PipUnavailableError("unexpected-response");
        case "unavailable":
          throw new PipUnavailableError("unreachable");
      }
    }
  };
}
