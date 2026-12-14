import { requireRole, USER_ROLES } from "@hmcts/auth";
import { createLocationMetadata, getLocationMetadataByLocationId, getLocationWithDetails, updateLocationMetadata } from "@hmcts/location";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import { findDisallowedHtmlTags } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const MESSAGE_FIELDS = ["cautionMessage", "welshCautionMessage", "noListMessage", "welshNoListMessage"] as const;

const extractFormData = (body: Request["body"]) => ({
  cautionMessage: body.cautionMessage as string | undefined,
  welshCautionMessage: body.welshCautionMessage as string | undefined,
  noListMessage: body.noListMessage as string | undefined,
  welshNoListMessage: body.welshNoListMessage as string | undefined
});

const hasNonEmptyValue = (value: string | undefined) => value && value.trim().length > 0;

const hasAtLeastOneMessage = (formData: FormData) =>
  hasNonEmptyValue(formData.cautionMessage) ||
  hasNonEmptyValue(formData.welshCautionMessage) ||
  hasNonEmptyValue(formData.noListMessage) ||
  hasNonEmptyValue(formData.welshNoListMessage);

// Agreed mock-up: an empty form lists the summary-only "at least one" message, then one required message per field.
const validateMessages = (formData: FormData): MessageError[] => {
  if (!hasAtLeastOneMessage(formData)) {
    return [
      { text: en.atLeastOneMessageRequired, href: "#cautionMessage" },
      ...MESSAGE_FIELDS.map((field) => ({ text: en[`${field}Required`], href: `#${field}`, field }))
    ];
  }

  return MESSAGE_FIELDS.flatMap((field) => {
    const value = formData[field];
    const tags = value ? findDisallowedHtmlTags(value) : [];
    return tags.length > 0 ? [{ text: en.htmlTagsNotAllowed(en[`${field}Label`], tags), href: `#${field}`, field }] : [];
  });
};

const toFieldErrors = (errors: MessageError[]) =>
  Object.fromEntries(errors.filter((error) => error.field).map((error) => [error.field, { text: error.text }])) as Partial<
    Record<MessageField, { text: string }>
  >;

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  if (typeof req.query.locationId === "string") {
    const location = /^\d+$/.test(req.query.locationId) ? await getLocationWithDetails(Number(req.query.locationId)) : null;
    if (!location) {
      return res.redirect("/location-metadata-search");
    }
    session.locationMetadata = { locationId: location.locationId, locationName: location.name, locationWelshName: location.welshName };
  }

  if (!session.locationMetadata) {
    return res.redirect("/location-metadata-search");
  }

  const { locationId, locationName } = session.locationMetadata;
  const existingMetadata = await getLocationMetadataByLocationId(locationId);

  res.render("location-metadata-manage/index", {
    ...en,
    locationName,
    cautionMessage: existingMetadata?.cautionMessage || "",
    welshCautionMessage: existingMetadata?.welshCautionMessage || "",
    noListMessage: existingMetadata?.noListMessage || "",
    welshNoListMessage: existingMetadata?.welshNoListMessage || "",
    hasExistingMetadata: !!existingMetadata,
    errors: undefined,
    fieldErrors: {}
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  if (!session.locationMetadata) {
    return res.redirect("/location-metadata-search");
  }

  const { locationId, locationName } = session.locationMetadata;
  const action = req.body.action as string;

  if (action === "delete") {
    return res.redirect("/location-metadata-delete-confirmation");
  }

  const formData = extractFormData(req.body);

  const renderWithErrors = async (messageErrors: MessageError[]) => {
    const existingMetadata = await getLocationMetadataByLocationId(locationId);
    return res.render("location-metadata-manage/index", {
      ...en,
      locationName,
      cautionMessage: formData.cautionMessage || "",
      welshCautionMessage: formData.welshCautionMessage || "",
      noListMessage: formData.noListMessage || "",
      welshNoListMessage: formData.welshNoListMessage || "",
      hasExistingMetadata: !!existingMetadata,
      errors: messageErrors.map(({ text, href }) => ({ text, href })),
      fieldErrors: toFieldErrors(messageErrors)
    });
  };

  const validationErrors = validateMessages(formData);
  if (validationErrors.length > 0) {
    return renderWithErrors(validationErrors);
  }

  try {
    if (action === "create") {
      await createLocationMetadata({ locationId, ...formData });
    } else if (action === "update") {
      await updateLocationMetadata(locationId, formData);
    }

    res.redirect(`/location-metadata-${action === "update" ? "update" : "create"}-confirmed`);
  } catch (error) {
    return renderWithErrors([{ text: (error as Error).message, href: "#cautionMessage" }]);
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

type FormData = ReturnType<typeof extractFormData>;
type MessageField = (typeof MESSAGE_FIELDS)[number];

interface MessageError {
  text: string;
  href: string;
  field?: MessageField;
}
