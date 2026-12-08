import { getMigrationUsers } from "@hmcts/pip-api-client";
import { SourceUnavailableError, type UserSource } from "./source.js";

export function createHttpUserSource(): UserSource {
  return {
    fetchUsers: async ({ lastSignedInFrom, lastSignedInTo }, mode = "background") => {
      const result = await getMigrationUsers({ lastSignedInDateFrom: lastSignedInFrom, lastSignedInDateTo: lastSignedInTo }, mode);
      switch (result.kind) {
        case "users":
          return result.users;
        case "not-configured":
          throw new SourceUnavailableError("not-configured");
        case "unauthorised":
          throw new SourceUnavailableError("not-authorised");
        case "unexpected-response":
          throw new SourceUnavailableError("unexpected-response");
        case "unavailable":
          throw new SourceUnavailableError("unreachable");
      }
    }
  };
}
