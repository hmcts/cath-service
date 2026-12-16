import { prisma } from "@hmcts/postgres-prisma";

export const SDP_VIEWS = ["sdp_mat_view_artefact", "sdp_mat_view_location", "sdp_mat_view_pi_user", "sdp_mat_view_subscription"] as const;

// Identifiers cannot be bound as parameters; this is safe only because view is constrained to SDP_VIEWS.
export async function refreshSdpView(view: SdpView): Promise<void> {
  await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW ${view}`);
}

export type SdpView = (typeof SDP_VIEWS)[number];
