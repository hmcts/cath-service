import { describe, expect, it } from "vitest";
import { validateForm } from "./validation.js";

const CONTENT = {
  errorSummaryTitle: "summary",
  errorFullNameBlank: "fullNameBlank",
  errorFullNameWhiteSpace: "fullNameWhiteSpace",
  errorFullNameDoubleWhiteSpace: "fullNameDoubleWhiteSpace",
  errorFullNameWithoutWhiteSpace: "fullNameWithoutWhiteSpace",
  errorEmailBlank: "emailBlank",
  errorEmailStartWithWhiteSpace: "emailStartWithWhiteSpace",
  errorEmailDoubleWhiteSpace: "emailDoubleWhiteSpace",
  errorEmailInvalid: "emailInvalid",
  errorEmployerBlank: "employerBlank",
  errorEmployerWhiteSpace: "employerWhiteSpace",
  errorEmployerDoubleWhiteSpace: "employerDoubleWhiteSpace",
  errorTermsRequired: "termsRequired",
  errorFileBlank: "fileBlank",
  errorFileType: "fileType",
  errorFileSize: "fileSize"
};

const MAX_FILE_SIZE = 2 * 1024 * 1024;

function buildFile(overrides: Partial<Express.Multer.File> = {}) {
  return { originalname: "id-proof.PDF", size: 1024, ...overrides } as Express.Multer.File;
}

function buildInput(overrides: Partial<FormInput> = {}): FormInput {
  return {
    fullName: "Jane Smith",
    email: "jane.smith@example.com",
    employer: "Example News",
    termsAccepted: "on",
    file: buildFile(),
    fileUploadError: undefined,
    ...overrides
  };
}

function validate(input: FormInput) {
  return validateForm(input.fullName, input.email, input.employer, input.termsAccepted, input.file, input.fileUploadError, CONTENT);
}

describe("validateForm", () => {
  it("should return no errors when every field is valid", () => {
    // Arrange
    const input = buildInput();

    // Act
    const errors = validate(input);

    // Assert
    expect(errors).toEqual([]);
  });

  it("should return every field error in field order when all fields are missing", () => {
    // Arrange
    const input = buildInput({ fullName: undefined, email: undefined, employer: undefined, termsAccepted: undefined, file: undefined });

    // Act
    const errors = validate(input);

    // Assert
    expect(errors).toEqual([
      { text: "fullNameBlank", href: "#fullName" },
      { text: "emailBlank", href: "#email" },
      { text: "employerBlank", href: "#employer" },
      { text: "fileBlank", href: "#idProof" },
      { text: "termsRequired", href: "#termsAccepted" }
    ]);
  });

  describe("full name", () => {
    it.each([
      { name: "empty", value: "", expected: "fullNameBlank" },
      { name: "only whitespace", value: "   ", expected: "fullNameBlank" },
      { name: "leading whitespace", value: " Jane Smith", expected: "fullNameWhiteSpace" },
      { name: "leading whitespace with double space", value: " Jane  Smith", expected: "fullNameWhiteSpace" },
      { name: "double whitespace", value: "Jane  Smith", expected: "fullNameDoubleWhiteSpace" },
      { name: "no space", value: "Jane", expected: "fullNameWithoutWhiteSpace" },
      { name: "no inner space but trailing space", value: "Jane ", expected: "fullNameWithoutWhiteSpace" },
      { name: "over 100 characters", value: `Jane ${"a".repeat(96)}`, expected: "fullNameBlank" },
      { name: "invalid characters", value: "Jane Sm1th", expected: "fullNameBlank" }
    ])("should return $expected when the full name is $name", ({ value, expected }) => {
      // Arrange
      const input = buildInput({ fullName: value });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: expected, href: "#fullName" }]);
    });

    it("should accept a full name of exactly 100 characters with permitted punctuation", () => {
      // Arrange
      const input = buildInput({ fullName: `Mary-Jane O'Brien, Jr. ${"a".repeat(77)}` });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });
  });

  describe("email", () => {
    it.each([
      { name: "empty", value: "", expected: "emailBlank" },
      { name: "only whitespace", value: "  ", expected: "emailBlank" },
      { name: "leading whitespace", value: " jane@example.com", expected: "emailStartWithWhiteSpace" },
      { name: "double whitespace", value: "jane@example.com  x", expected: "emailDoubleWhiteSpace" },
      { name: "missing domain", value: "jane@", expected: "emailInvalid" },
      { name: "single trailing space then text", value: "jane@example.com x", expected: "emailInvalid" }
    ])("should return $expected when the email is $name", ({ value, expected }) => {
      // Arrange
      const input = buildInput({ email: value });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: expected, href: "#email" }]);
    });

    it("should accept an email with a trailing space", () => {
      // Arrange
      const input = buildInput({ email: "jane@example.com " });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });
  });

  describe("employer", () => {
    it.each([
      { name: "empty", value: "", expected: "employerBlank" },
      { name: "only whitespace", value: " ", expected: "employerBlank" },
      { name: "leading whitespace", value: " Example News", expected: "employerWhiteSpace" },
      { name: "double whitespace", value: "Example  News", expected: "employerDoubleWhiteSpace" },
      { name: "over 120 characters", value: "a".repeat(121), expected: "employerBlank" }
    ])("should return $expected when the employer is $name", ({ value, expected }) => {
      // Arrange
      const input = buildInput({ employer: value });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: expected, href: "#employer" }]);
    });

    it("should accept an employer of exactly 120 characters", () => {
      // Arrange
      const input = buildInput({ employer: "a".repeat(120) });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });
  });

  describe("file", () => {
    it("should return the file size error and skip other file checks when multer reports LIMIT_FILE_SIZE", () => {
      // Arrange
      const input = buildInput({ file: buildFile({ originalname: "id.exe" }), fileUploadError: { code: "LIMIT_FILE_SIZE" } as Error });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: "fileSize", href: "#idProof" }]);
    });

    it("should ignore an upload error that is not LIMIT_FILE_SIZE and check the file", () => {
      // Arrange
      const input = buildInput({ file: undefined, fileUploadError: { code: "LIMIT_UNEXPECTED_FILE" } as Error });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: "fileBlank", href: "#idProof" }]);
    });

    it("should ignore a plain Error without a code and check the file", () => {
      // Arrange
      const input = buildInput({ fileUploadError: new Error("boom") });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });

    it.each(["id.jpg", "id.JPEG", "id.png", "id.pdf"])("should accept %s", (originalname) => {
      // Arrange
      const input = buildInput({ file: buildFile({ originalname }) });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });

    it.each(["id.gif", "id"])("should return the file type error for %s", (originalname) => {
      // Arrange
      const input = buildInput({ file: buildFile({ originalname }) });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: "fileType", href: "#idProof" }]);
    });

    it("should accept a file of exactly the maximum size", () => {
      // Arrange
      const input = buildInput({ file: buildFile({ size: MAX_FILE_SIZE }) });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return the file type error before the file size error when both fail", () => {
      // Arrange
      const input = buildInput({ file: buildFile({ originalname: "id.gif", size: MAX_FILE_SIZE + 1 }) });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([
        { text: "fileType", href: "#idProof" },
        { text: "fileSize", href: "#idProof" }
      ]);
    });
  });

  describe("terms", () => {
    it.each([
      { name: "missing", value: undefined },
      { name: "not 'on'", value: "true" }
    ])("should return the terms error when terms are $name", ({ value }) => {
      // Arrange
      const input = buildInput({ termsAccepted: value });

      // Act
      const errors = validate(input);

      // Assert
      expect(errors).toEqual([{ text: "termsRequired", href: "#termsAccepted" }]);
    });
  });
});

interface FormInput {
  fullName: string | undefined;
  email: string | undefined;
  employer: string | undefined;
  termsAccepted: string | undefined;
  file: Express.Multer.File | undefined;
  fileUploadError: Error | undefined;
}
