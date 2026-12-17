// No Gatling imports: src/token.ts (inside Gatling) and scripts/publisher-token.ts (under Node) request the same token
export function entraTokenUrl(tenantId: string): string {
  return `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
}

// The publisher client requests a token for its own app registration, which holds the api.publisher.user role
export function publisherScope(clientId: string): string {
  return `${clientId}/.default`;
}
