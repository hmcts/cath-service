// Creates the blob containers pip expects (per pip-dev-env's README) in the parity Azurite
import { BlobServiceClient } from "@azure/storage-blob";

// baseline.sh sets it, with the account key it generated for this stack
const CONNECTION_STRING = process.env.PIP_STORAGE_CONNECTION_STRING;
if (!CONNECTION_STRING) throw new Error("PIP_STORAGE_CONNECTION_STRING must be set: run pip/baseline.sh");
const CONTAINERS = ["files", "artefact", "publications"];

const client = BlobServiceClient.fromConnectionString(CONNECTION_STRING);
for (const name of CONTAINERS) {
  const { succeeded } = await client.getContainerClient(name).createIfNotExists();
  console.log(`${name}: ${succeeded ? "created" : "exists"}`);
}
