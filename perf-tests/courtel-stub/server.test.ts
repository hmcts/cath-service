import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createCourtelStub } from "./server.js";

let close: (() => Promise<void>) | undefined;

async function startStub(delayMs: number): Promise<string> {
  const server = createCourtelStub(delayMs);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  close = () => new Promise((resolve) => server.close(() => resolve()));
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await close?.();
  close = undefined;
});

describe("createCourtelStub", () => {
  it("should accept a push with 200 after the configured delay", async () => {
    // Arrange
    const url = await startStub(100);
    const startedAt = Date.now();

    // Act
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: "data" }) });

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(95);
  });

  it("should accept multipart and bodiless deletion pushes too", async () => {
    // Arrange
    const url = await startStub(0);
    const form = new FormData();
    form.append("file", new Blob(["%PDF-1.4"]), "list.pdf");

    // Act
    const multipart = await fetch(url, { method: "POST", body: form });
    const deletion = await fetch(url, { method: "POST" });

    // Assert
    expect(multipart.status).toBe(200);
    expect(deletion.status).toBe(200);
    expect(await deletion.json()).toEqual({ received: true });
  });
});
