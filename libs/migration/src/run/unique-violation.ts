// Duck-typed so it also matches the error a Prisma interactive transaction rethrows
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
