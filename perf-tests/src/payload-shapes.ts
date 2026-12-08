// No Gatling imports: the prepare scripts read this catalogue under Node to generate the files the simulation sends.
// Files are relative to the Gatling resources folder.

const MB = 1024 * 1024;

export const PAYLOAD_SHAPES: readonly PayloadShape[] = [
  civilAndFamily("civil-and-family-2-cases", { cases: 2 }, 20),
  civilAndFamily("civil-and-family-50-cases", { cases: 50 }, 20),
  civilAndFamily("civil-and-family-100-cases", { cases: 100 }, 15),
  civilAndFamily("civil-and-family-200-cases", { cases: 200 }, 10),
  // The incumbent's largest payloads were 1 to 4 MB; the body limit is now 100 MB, held in memory by multer and express.json
  civilAndFamily("civil-and-family-10mb", { targetBytes: 10 * MB }, 4),
  civilAndFamily("civil-and-family-50mb", { targetBytes: 50 * MB }, 1),
  {
    name: "flat-file-pdf",
    listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
    provenance: "SNL",
    format: "flat-file",
    file: "generated/flat-file.pdf",
    spec: { targetBytes: 2 * MB },
    weight: 10
  },
  {
    name: "crown-firm-pdda",
    listType: "CROWN_FIRM_PDDA_LIST",
    provenance: "PDDA",
    format: "json",
    file: "generated/crown-firm-pdda.json",
    spec: { cases: 50 },
    weight: 10
  },
  {
    name: "magistrates-public",
    listType: "MAGISTRATES_PUBLIC_LIST",
    provenance: "COMMON_PLATFORM",
    format: "json",
    file: "generated/magistrates-public.json",
    spec: { cases: 50 },
    weight: 10
  }
];

// randomSwitch weights are percentages, so a subset chosen with -Dshapes is rescaled to sum to 100
export function selectShapes(selection: string): PayloadShape[] {
  const names = selection
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const selected = names.length === 0 ? [...PAYLOAD_SHAPES] : PAYLOAD_SHAPES.filter((shape) => names.includes(shape.name));

  const unknown = names.filter((name) => !PAYLOAD_SHAPES.some((shape) => shape.name === name));
  if (unknown.length > 0) {
    throw new Error(`Unknown payload shape(s): ${unknown.join(", ")}. Known: ${PAYLOAD_SHAPES.map((shape) => shape.name).join(", ")}`);
  }

  const total = selected.reduce((sum, shape) => sum + shape.weight, 0);
  return selected.map((shape) => ({ ...shape, weight: (shape.weight / total) * 100 }));
}

function civilAndFamily(name: string, spec: PayloadSpec, weight: number): PayloadShape {
  return { name, listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", provenance: "SNL", format: "json", file: `generated/${name}.json`, spec, weight };
}

export interface PayloadShape {
  name: string;
  listType: string;
  provenance: string;
  format: "json" | "flat-file";
  file: string;
  spec: PayloadSpec;
  weight: number;
}

export type PayloadSpec = { cases: number } | { targetBytes: number };
