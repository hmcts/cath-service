import type { MulterError } from "multer";
import type { ValidationError } from "./media-application/repository/model.js";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const FULL_NAME_REGEX = /^[a-zA-Z\s\-',.]+$/;
const ALLOWED_FILE_EXTENSIONS = new Set([".jpg", ".jpeg", ".pdf", ".png"]);
const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_FULL_NAME_LENGTH = 100;
const MAX_EMPLOYER_LENGTH = 120;

export function validateForm(
  fullName: string | undefined,
  email: string | undefined,
  employer: string | undefined,
  termsAccepted: string | undefined,
  file: Express.Multer.File | undefined,
  fileUploadError: MulterError | Error | undefined,
  content: MediaAccountContent
): ValidationError[] {
  const fullNameError = validateFullName(fullName, content);
  const emailError = validateEmail(email, content);
  const employerError = validateEmployer(employer, content);

  return [
    ...(fullNameError ? [{ text: fullNameError, href: "#fullName" }] : []),
    ...(emailError ? [{ text: emailError, href: "#email" }] : []),
    ...(employerError ? [{ text: employerError, href: "#employer" }] : []),
    ...validateFile(file, fileUploadError, content).map((text) => ({ text, href: "#idProof" })),
    ...(termsAccepted === "on" ? [] : [{ text: content.errorTermsRequired, href: "#termsAccepted" }])
  ];
}

function validateFullName(fullName: string | undefined, content: MediaAccountContent): string | undefined {
  const trimmed = fullName?.trim() ?? "";
  if (!fullName || trimmed.length === 0) {
    return content.errorFullNameBlank;
  }
  if (startsWithWhiteSpace(fullName)) {
    return content.errorFullNameWhiteSpace;
  }
  if (hasDoubleWhiteSpace(fullName)) {
    return content.errorFullNameDoubleWhiteSpace;
  }
  if (!trimmed.includes(" ")) {
    return content.errorFullNameWithoutWhiteSpace;
  }
  // Over-long names and disallowed characters share the blank-name message
  return trimmed.length > MAX_FULL_NAME_LENGTH || !FULL_NAME_REGEX.test(trimmed) ? content.errorFullNameBlank : undefined;
}

function validateEmail(email: string | undefined, content: MediaAccountContent): string | undefined {
  if (!email || email.trim().length === 0) {
    return content.errorEmailBlank;
  }
  if (startsWithWhiteSpace(email)) {
    return content.errorEmailStartWithWhiteSpace;
  }
  if (hasDoubleWhiteSpace(email)) {
    return content.errorEmailDoubleWhiteSpace;
  }
  return EMAIL_REGEX.test(email.trim()) ? undefined : content.errorEmailInvalid;
}

function validateEmployer(employer: string | undefined, content: MediaAccountContent): string | undefined {
  if (!employer || employer.trim().length === 0) {
    return content.errorEmployerBlank;
  }
  if (startsWithWhiteSpace(employer)) {
    return content.errorEmployerWhiteSpace;
  }
  if (hasDoubleWhiteSpace(employer)) {
    return content.errorEmployerDoubleWhiteSpace;
  }
  // Over-long employers share the blank-employer message
  return employer.trim().length > MAX_EMPLOYER_LENGTH ? content.errorEmployerBlank : undefined;
}

function startsWithWhiteSpace(value: string): boolean {
  return /^\s/.test(value);
}

function hasDoubleWhiteSpace(value: string): boolean {
  return /\s{2,}/.test(value);
}

function validateFile(file: Express.Multer.File | undefined, fileUploadError: MulterError | Error | undefined, content: MediaAccountContent): string[] {
  if (isMulterError(fileUploadError) && fileUploadError.code === "LIMIT_FILE_SIZE") {
    return [content.errorFileSize];
  }
  if (!file) {
    return [content.errorFileBlank];
  }
  const fileExtension = file.originalname.substring(file.originalname.lastIndexOf(".")).toLowerCase();
  return [...(ALLOWED_FILE_EXTENSIONS.has(fileExtension) ? [] : [content.errorFileType]), ...(file.size > MAX_FILE_SIZE ? [content.errorFileSize] : [])];
}

function isMulterError(error: unknown): error is MulterError {
  return typeof error === "object" && error !== null && "code" in error;
}

interface MediaAccountContent {
  errorSummaryTitle: string;
  errorFullNameBlank: string;
  errorFullNameWhiteSpace: string;
  errorFullNameDoubleWhiteSpace: string;
  errorFullNameWithoutWhiteSpace: string;
  errorEmailBlank: string;
  errorEmailStartWithWhiteSpace: string;
  errorEmailDoubleWhiteSpace: string;
  errorEmailInvalid: string;
  errorEmployerBlank: string;
  errorEmployerWhiteSpace: string;
  errorEmployerDoubleWhiteSpace: string;
  errorTermsRequired: string;
  errorFileBlank: string;
  errorFileType: string;
  errorFileSize: string;
}
