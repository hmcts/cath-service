import {
  type AccountWriteResult,
  configurePipListTypes,
  createPipSubscription,
  createPiUser,
  getMigrationUsers,
  updatePiUserLastSignedIn
} from "@hmcts/pip-api-client";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import type { OgCathTarget, OgWriteResult } from "./og-cath-target.js";

// The real OG CaTH: PIP's existing pip-account-management endpoints, with PIP frontend's client credentials (plan
// Decision U3). Every one needs the token's APPROLE_api.request.admin (@IsAdmin).
export function createHttpOgCathTarget(): OgCathTarget {
  return {
    readAll: async () => {
      const result = await getMigrationUsers({}, "background");
      if (result.kind === "users") return result.users;
      throw toUnavailable(result);
    },
    createUser: async (user, requesterId) => {
      const result = await createPiUser(user, { requesterId });
      switch (result.kind) {
        case "created":
        case "rejected":
        case "requester-not-found":
          return result;
        default:
          throw toUnavailable(result);
      }
    },
    updateLastSignedIn: async (userProvenance, provenanceUserId, lastSignedInDate) =>
      toWriteResult(await updatePiUserLastSignedIn(userProvenance, provenanceUserId, lastSignedInDate)),
    createSubscription: async (subscription) => toWriteResult(await createPipSubscription(subscription)),
    configureListTypes: async (userId, listTypes) => toWriteResult(await configurePipListTypes(userId, listTypes))
  };
}

function toWriteResult(result: AccountWriteResult): OgWriteResult {
  if (result.kind === "written" || result.kind === "not-found") return result;
  throw toUnavailable(result);
}

// 401/403 is a credential, app-role or requester problem that affects every record. A 400 or any other status means
// CaTH sent or read something wrong. After the retries (none for a create), PIP is unreachable.
function toUnavailable(result: { kind: "not-configured" | "unauthorised" | "unexpected-response" | "unavailable" }): PipUnavailableError {
  switch (result.kind) {
    case "not-configured":
      return new PipUnavailableError("not-configured");
    case "unauthorised":
      return new PipUnavailableError("not-authorised");
    case "unexpected-response":
      return new PipUnavailableError("unexpected-response");
    case "unavailable":
      return new PipUnavailableError("unreachable");
  }
}
