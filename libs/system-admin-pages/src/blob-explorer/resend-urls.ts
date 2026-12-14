import { RESEND_ACTIONS, type ResendAction } from "@hmcts/publication";

const CONFIRM_PATH = "/blob-view-subscription-resubmit-confirmation";
const SUCCESS_PATH = "/blob-view-subscription-resubmit-confirmed";
const PRIMARY_BUTTON_CLASSES = "govuk-button";
const SECONDARY_BUTTON_CLASSES = "govuk-button govuk-button--secondary";

export function buildResendButtons(artefactId: string, labels: Record<ResendAction, string>): ResendButton[] {
  return RESEND_ACTIONS.map((action, index) => ({
    text: labels[action],
    href: buildResendConfirmUrl(artefactId, action),
    classes: index === 0 ? PRIMARY_BUTTON_CLASSES : SECONDARY_BUTTON_CLASSES
  }));
}

export function buildResendConfirmUrl(artefactId: string, action: ResendAction): string {
  return `${CONFIRM_PATH}?${buildQuery({ artefactId, action })}`;
}

export function buildResendSuccessUrl(action: ResendAction): string {
  return `${SUCCESS_PATH}?${buildQuery({ action })}`;
}

export function buildPublicationPageUrl(artefactId: string, artefactType: "json" | "flat-file"): string {
  const path = artefactType === "flat-file" ? "/blob-view-publication-download" : "/blob-view-publication";
  return `${path}?${buildQuery({ artefactId })}`;
}

function buildQuery(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

export interface ResendButton {
  text: string;
  href: string;
  classes: string;
}
