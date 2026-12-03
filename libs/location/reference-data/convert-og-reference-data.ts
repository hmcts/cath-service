import { convertOgReferenceData } from "./og-reference-data-converter.js";

// Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>
//
// The raw OG exports must never be committed: pass them in from outside the repo.

const [inputPath, outputPath, reportPath] = process.argv.slice(2);
if (!inputPath || !outputPath || !reportPath) {
  console.error("Usage: tsx convert-og-reference-data.ts <og-export.csv> <output.csv> <report.md>");
  process.exit(1);
}

try {
  console.log(convertOgReferenceData({ inputPath, outputPath, reportPath }));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
