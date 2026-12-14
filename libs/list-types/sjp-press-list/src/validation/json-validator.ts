import Ajv from "ajv";
import schema from "../schemas/sjp-press-list.json" with { type: "json" };

const DATE_OF_BIRTH_PATTERN = "^(\\d{2}/\\d{2}/\\d{4})?$";
const DATE_OF_BIRTH_FORMAT_MESSAGE = "Date of birth must be in the format dd/MM/yyyy, for example 13/01/1990";

/**
 * Validates SJP Press List JSON data
 * @param jsonData - The JSON data to validate
 * @returns ValidationResult
 */
export function validateSjpPressList(jsonData: unknown): ValidationResult {
  const ajv = new (Ajv as any)({ allErrors: true, strict: false, validateSchema: false });
  const validate = ajv.compile(schema);
  const isValid = validate(jsonData);
  const errors: AjvError[] = validate.errors || [];

  return {
    isValid,
    errors: errors.map(withReadableDateOfBirthMessage),
    schemaVersion: "1.0"
  };
}

// Admins see the first error's message on upload, and Ajv's default ("must match pattern ...") doesn't say which field failed or what format is expected.
function withReadableDateOfBirthMessage(error: AjvError): AjvError {
  const isDateOfBirthFormatError = error.keyword === "pattern" && error.params?.pattern === DATE_OF_BIRTH_PATTERN;
  return isDateOfBirthFormatError ? { ...error, message: DATE_OF_BIRTH_FORMAT_MESSAGE } : error;
}

export interface ValidationResult {
  isValid: boolean;
  errors: unknown[];
  schemaVersion: string;
}

interface AjvError {
  keyword: string;
  instancePath: string;
  message?: string;
  params?: { pattern?: string };
}
