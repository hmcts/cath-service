// The /test-support routes have no auth; they exist only where ENABLE_TEST_SUPPORT is on, as it is on perftest.
export function testSupportClient(apiUrl: string) {
  return async function call<T>(method: "GET" | "POST" | "DELETE", endpoint: string, body?: unknown): Promise<T> {
    const response = await fetch(`${apiUrl}/test-support${endpoint}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    if (!response.ok) {
      throw new Error(`${method} /test-support${endpoint} failed: ${response.status} ${await response.text()}`);
    }

    return (await response.json()) as T;
  };
}

export type TestSupportClient = ReturnType<typeof testSupportClient>;
