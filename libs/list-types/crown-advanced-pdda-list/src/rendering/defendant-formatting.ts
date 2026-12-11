import { formatPddaDefendantName } from "@hmcts/list-types-common";
import type { PddaDefendant } from "../models/types.js";

const IN_CUSTODY = "In custody";

export function formatCrownAdvanceDefendantNames(defendants: PddaDefendant[]): string {
  return defendants
    .map(formatDefendantNameWithCustody)
    .filter((name) => name.length > 0)
    .join(", ");
}

function formatDefendantNameWithCustody(defendant: PddaDefendant): string {
  const name = formatPddaDefendantName(defendant.PersonalDetails);
  return name && defendant.CustodyStatus === IN_CUSTODY ? `${name}*` : name;
}
