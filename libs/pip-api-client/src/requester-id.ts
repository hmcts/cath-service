const REQUESTER_ID_VARIABLE = "PIP_REQUESTER_ID";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The OG CaTH system admin sent as x-requester-id where OG only serves its admins; undefined until it is set
export function readRequesterId(): string | undefined {
  const trimmed = process.env[REQUESTER_ID_VARIABLE]?.trim();
  return trimmed && UUID.test(trimmed) ? trimmed : undefined;
}
