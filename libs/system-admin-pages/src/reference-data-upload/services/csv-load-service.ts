import { parseCsv } from "../parsers/csv-parser.js";
import { upsertLocations } from "../repository/upload-repository.js";
import { validateLocationData } from "../validation/validation.js";

// The same parse, validate and upsert path as System Admin > Reference data upload, for loading a
// reference data CSV without the pages (yarn db:seed:locations). Nothing is written unless the
// whole file is valid.
export async function loadReferenceDataCsv(fileBuffer: Buffer): Promise<ReferenceDataLoadResult> {
  const parseResult = parseCsv(fileBuffer);
  if (!parseResult.success) {
    return { errors: parseResult.errors };
  }

  const validationErrors = await validateLocationData(parseResult.data);
  if (validationErrors.length > 0) {
    return { errors: validationErrors.map((error) => error.text) };
  }

  await upsertLocations(parseResult.data);
  return { loaded: parseResult.data.length };
}

export type ReferenceDataLoadResult = { loaded: number } | { errors: string[] };
