import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { type AppOptions, createApp } from "./app.js";
import { FixNotSetUp } from "./fix-dispatch.js";
import { createRunner, type Runner, type RunRecord } from "./runs.js";

async function appWith(extra: { compare?: unknown; fixes?: AppOptions["fixes"]; startFix?: AppOptions["startFix"] } = {}) {
  const dataDir = await mkdtemp(path.join(tmpdir(), "app-"));
  const runner = createRunner({
    dataDir,
    repoDir: "/repo",
    environment: "test",
    commit: "x",
    store: null,
    baseline: async () => ({ id: "2026-11-03", dir: "/baseline", release: () => {} }),
    execute: async (script, args) => {
      const out = (args.find((arg) => arg.startsWith("--out=")) as string).slice("--out=".length);
      if (script.endsWith("compare-files.ts")) {
        await mkdir(path.join(out, "compare"), { recursive: true });
        await writeFile(path.join(out, "compare/files-compare.json"), JSON.stringify({ totals: { files: 1, match: 1, differs: 0 }, results: [] }));
        await writeFile(
          path.join(out, "compare/links.json"),
          JSON.stringify({ listType: "CIVIL_DAILY_CAUSE_LIST", cath: "https://cath.example/civil?artefactId=c", pip: "https://pip.example/civil?artefactId=p" })
        );
        return 0;
      }
      if (extra.compare) {
        await mkdir(path.join(out, "compare/lists"), { recursive: true });
        await writeFile(path.join(out, "compare/lists/compare.json"), JSON.stringify(extra.compare));
      }
      await mkdir(path.join(out, "report"), { recursive: true });
      await writeFile(path.join(out, "report/index.html"), "<p>the report</p>");
      // A report page as make-report.mjs writes it now, and one written before it had room for the app's links
      await writeFile(
        path.join(out, "report/lists.html"),
        '<nav class="govuk-service-navigation__wrapper app-navigation"><ul class="govuk-service-navigation__list"><!-- ui-baseline: app navigation --><li>Overview</li></ul></nav><main>the list pages</main>'
      );
      await writeFile(
        path.join(out, "report/pages.html"),
        '<nav class="govuk-service-navigation__wrapper" aria-label="Menu"><ul class="govuk-service-navigation__list"><li>Overview</li></ul></nav><main>the other pages</main>'
      );
      await mkdir(path.join(out, "report/lists/cath"), { recursive: true });
      // Two list types' pages, as make-report.mjs writes them: their details, then English and Welsh tabs
      for (const id of ["sjp-public-list", "civil-daily-cause-list"])
        await writeFile(
          path.join(out, `report/lists/${id}.html`),
          `<nav class="govuk-service-navigation__wrapper app-navigation"><ul class="govuk-service-navigation__list"><!-- ui-baseline: app navigation --></ul></nav><main><h1>${id}</h1><div class="govuk-tabs" data-module="govuk-tabs">tabs</div></main>`
        );
      // A file's page, as each PDF and Excel file has one of its own
      await mkdir(path.join(out, "report/pdfs"), { recursive: true });
      await writeFile(
        path.join(out, "report/pdfs/civil-daily.html"),
        '<nav class="govuk-service-navigation__wrapper app-navigation"><ul class="govuk-service-navigation__list"><!-- ui-baseline: app navigation --><li>Overview</li></ul></nav><main>the civil PDF</main>'
      );
      // A report links into its baseline, in the data folder; a planted link could point anywhere
      const baselineLists = path.join(dataDir, "baselines/2026-11-03/lists");
      await mkdir(baselineLists, { recursive: true });
      await writeFile(path.join(baselineLists, "page.html"), "a page pip showed");
      await symlink(baselineLists, path.join(out, "report/lists/pip"));
      const outside = path.join(await mkdtemp(path.join(tmpdir(), "outside-")), "environ");
      await writeFile(outside, "SECRET=from-the-pod");
      await symlink(outside, path.join(out, "report/environ"));
      await symlink(path.dirname(outside), path.join(out, "report/elsewhere"));
      await writeFile(
        path.join(out, "report/lists/cath/page.html"),
        '<div class="govuk-width-container"><main class="govuk-main-wrapper" id="main-content">a page CaTH showed</main></div>'
      );
      await writeFile(
        path.join(out, "progress.json"),
        JSON.stringify({
          updatedAt: "2026-11-03T12:00:00Z",
          stages: [
            { id: "capture-lists", label: "Capturing list pages", status: "done", done: 4, total: 4 },
            { id: "journeys", label: "Running journeys", status: "skipped", reason: "no journeys in scope" }
          ]
        })
      );
      return 0;
    }
  });
  const app = createApp({
    environment: "aat",
    runner,
    dataDir,
    baselineStatus: async () => ({ ready: true, description: "recorded today" }),
    fixes: extra.fixes,
    startFix: extra.startFix
  });
  return { app, runner };
}

// Posts a form to /runs as the start page's own form would: with the page's cookie and token
// A field given as a list is sent once per value, as a form sends ticked checkboxes
async function postForm(app: Express, body: Record<string, string | string[]>, headers: Record<string, string> = {}) {
  const startPage = await request(app).get("/");
  const cookie = (startPage.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
  const token = startPage.text.match(/name="formToken" value="([0-9a-f]+)"/)?.[1] as string;
  return request(app)
    .post("/runs")
    .set("Cookie", cookie)
    .set(headers)
    .type("form")
    .send(new URLSearchParams([...Object.entries(body).flatMap(([name, value]) => [value].flat().map((one) => [name, one])), ["formToken", token]]).toString());
}

describe("createApp", () => {
  it("should answer health checks", async () => {
    // Arrange
    const { app } = await appWith();

    // Act
    const response = await request(app).get("/health");

    // Assert
    expect(response.status).toBe(200);
  });

  it("should show the start page without anyone signing in", async () => {
    // Arrange
    const { app } = await appWith();

    // Act
    const response = await request(app).get("/");

    // Assert
    expect(response.status).toBe(200);
    expect(response.text).not.toContain("Sign out");
  });

  it("should show the start page with the baseline in use", async () => {
    // Arrange
    const { app } = await appWith();

    // Act
    const response = await request(app).get("/");

    // Assert
    expect(response.status).toBe(200);
    expect(response.text).toContain("Check CaTH against pip");
    expect(response.text).toContain("Baseline: recorded today.");
    expect(response.text).toContain("No runs yet.");
  });

  it("should start a check, then show it and its report", async () => {
    // Arrange
    const { app, runner } = await appWith();

    // Act
    const started = await postForm(app, { kind: "check", scope: "list-types", listTypes: "civil_daily_cause_list\nSJP_PRESS_LIST" });
    await runner.idle();
    const page = await request(app).get(started.headers.location);
    const report = await request(app).get(`${started.headers.location}/report/index.html`);

    // Assert
    expect(started.status).toBe(302);
    const [run] = runner.list();
    expect(run).toMatchObject({
      kind: "check",
      scope: "list-types",
      listTypes: ["CIVIL_DAILY_CAUSE_LIST", "SJP_PRESS_LIST"]
    });
    expect(page.text).toContain("List types: CIVIL_DAILY_CAUSE_LIST, SJP_PRESS_LIST");
    expect(page.text).toContain("1 of 1 stages done");
    expect(page.text).toContain("Capturing list pages");
    expect(page.text).toContain("4 of 4");
    expect(page.text).toContain("no journeys in scope");
    expect(page.text).toContain("Open the full report");
    expect(report.text).toBe("<p>the report</p>");
  });

  describe("drafting a pull request from a list type's report page", () => {
    const compare = {
      source: "pip",
      target: "cath",
      comparedAt: "2026-11-03T12:00:00Z",
      patterns: [],
      totals: { pairs: 2, match: 0, differs: 2, notCaptured: 0 },
      results: [
        {
          id: "sjp-public-list",
          locale: "en",
          state: "default",
          verdict: "differs",
          findings: [
            { category: "text", change: "changed", detail: "Hearing date" },
            { category: "table", change: "missing", detail: "column 5: Case reference" }
          ]
        },
        { id: "sjp-press-list", locale: "cy", state: "default", verdict: "differs", findings: [{ category: "text", change: "changed", detail: "b" }] }
      ]
    };

    async function finishedCheck(extra: { fixes?: AppOptions["fixes"]; startFix?: AppOptions["startFix"] } = {}) {
      const { app, runner } = await appWith({ compare, ...extra });
      await postForm(app, { kind: "check", scope: "list-types", listTypes: "SJP_PUBLIC_LIST\nSJP_PRESS_LIST" });
      await runner.idle();
      const runId = runner.list()[0].id;
      return { app, runId, page: `/runs/${runId}/report/lists/sjp-public-list.html` };
    }

    // Presses the page's "Create draft pull request" button, with its cookie and token, and every
    // difference ticked but those it is told to untick (by their place in the table)
    async function pressButton(app: Express, page: string, untick: number[] = []) {
      const shown = await request(app).get(page);
      const cookie = (shown.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
      const token = shown.text.match(/name="formToken" value="([0-9a-f]+)"/)?.[1] as string;
      const action = shown.text.match(/<form method="post" action="([^"]+)"/)?.[1] as string;
      const ticked = [...shown.text.matchAll(/name="findings" type="checkbox" value="(f-[0-9a-f]+)"/g)]
        .map((match) => match[1])
        .filter((_, n) => !untick.includes(n));
      const form = new URLSearchParams([["formToken", token], ["publication", "sjp-public-list"], ...ticked.map((id) => ["findings", id])]);
      return request(app).post(action).set("Cookie", cookie).type("form").send(form.toString());
    }

    it("should show what the pull request will change below the list type's tabs, with the button that starts it", async () => {
      // Arrange
      const { app, page } = await finishedCheck();

      // Act
      const shown = await request(app).get(page);

      // Assert
      expect(shown.text).toContain("Draft a pull request");
      expect(shown.text).toContain("<code>SJP_PUBLIC_LIST</code>");
      expect(shown.text).toContain("Hearing date");
      expect(shown.text).toContain("Create draft pull request");
      expect(shown.text).toContain('<script src="/draft-pr.js" defer></script>');
      expect(shown.text.indexOf("Draft a pull request")).toBeGreaterThan(shown.text.indexOf('<div class="govuk-tabs" data-module="govuk-tabs">'));
      expect(shown.text.indexOf("Draft a pull request")).toBeLessThan(shown.text.indexOf("</main>"));
    });

    it("should serve the script that adds Select all", async () => {
      // Arrange
      const { app } = await appWith();

      // Act
      const script = await request(app).get("/draft-pr.js");

      // Assert
      expect(script.status).toBe(200);
      expect(script.text).toContain("Select all");
    });

    it("should start the fix of that list type and say so", async () => {
      // Arrange
      const started: string[] = [];
      const { app, runId, page } = await finishedCheck({
        startFix: async (id, listType, findings) => void started.push(`${id} ${listType} ${findings.join(",") || "all"}`)
      });

      // Act
      const pressed = await pressButton(app, page);
      const after = await request(app).get(pressed.headers.location);

      // Assert
      expect(pressed.status).toBe(303);
      expect(pressed.headers.location).toBe(`${page}?fix=started#draft-pr`);
      expect(started).toEqual([`${runId} SJP_PUBLIC_LIST all`]);
      expect(after.text).toContain("Claude has started on the fix");
    });

    it("should start the fix of only the differences left ticked", async () => {
      // Arrange
      const started: string[][] = [];
      const { app, page } = await finishedCheck({ startFix: async (_id, _listType, findings) => void started.push(findings) });
      const shown = await request(app).get(page);
      const ids = [...shown.text.matchAll(/name="findings" type="checkbox" value="(f-[0-9a-f]+)"/g)].map((match) => match[1]);

      // Act
      const pressed = await pressButton(app, page, [0]);

      // Assert
      expect(ids).toHaveLength(2);
      expect(pressed.headers.location).toBe(`${page}?fix=started#draft-pr`);
      expect(started).toEqual([[ids[1]]]);
    });

    it("should ask for a difference to be ticked when none are, and start nothing", async () => {
      // Arrange
      const started: string[] = [];
      const { app, page } = await finishedCheck({ startFix: async (id) => void started.push(id) });

      // Act
      const pressed = await pressButton(app, page, [0, 1]);
      const after = await request(app).get(pressed.headers.location);

      // Assert
      expect(pressed.headers.location).toBe(`${page}?fix=none-chosen#draft-pr`);
      expect(after.text).toContain("Tick at least one difference to fix");
      expect(after.text).not.toMatch(/name="findings" type="checkbox" value="f-[0-9a-f]+" checked/);
      expect(started).toEqual([]);
    });

    it("should say what is missing when the check has no GitHub App to start the fix with", async () => {
      // Arrange
      const { app, page } = await finishedCheck({
        startFix: async () => {
          throw new FixNotSetUp(["ui-baseline-fix-github-app-id"]);
        }
      });

      // Act
      const pressed = await pressButton(app, page);
      const after = await request(app).get(pressed.headers.location);

      // Assert
      expect(pressed.headers.location).toBe(`${page}?fix=not-set-up#draft-pr`);
      expect(after.text).toContain("no GitHub App to start it with");
    });

    it("should link the draft pull request once it is open, and not start another", async () => {
      // Arrange
      const started: string[] = [];
      const { app, page } = await finishedCheck({
        fixes: async (runId) => ({
          runId,
          updatedAt: "t",
          targets: {
            SJP_PUBLIC_LIST: { outcome: "pr", pr: { number: 2141, url: "https://github.com/hmcts/cath-service/pull/2141" }, workflowUrl: "w", at: "t" }
          }
        }),
        startFix: async (id) => void started.push(id)
      });

      // Act
      const shown = await request(app).get(page);
      const startPage = await request(app).get("/");
      const reposted = await request(app)
        .post(page.replace(/report\/lists\/.*/, "fixes"))
        .set("Cookie", (startPage.headers["set-cookie"] as unknown as string[])[0].split(";")[0])
        .type("form")
        .send({ formToken: startPage.text.match(/name="formToken" value="([0-9a-f]+)"/)?.[1], publication: "sjp-public-list" });

      // Assert
      expect(shown.text).toContain('href="https://github.com/hmcts/cath-service/pull/2141"');
      expect(shown.text).not.toContain("Create draft pull request");
      expect(reposted.headers.location).toBe(`${page}#draft-pr`);
      expect(started).toEqual([]);
    });

    it("should still show the page, offering the fix, when what was done cannot be read", async () => {
      // Arrange
      const { app, page } = await finishedCheck({
        fixes: async () => {
          throw new Error("storage is down");
        }
      });

      // Act
      const shown = await request(app).get(page);

      // Assert
      expect(shown.status).toBe(200);
      expect(shown.text).toContain("Create draft pull request");
    });

    it("should refuse a fix posted from another site", async () => {
      // Arrange
      const started: string[] = [];
      const { app, runId } = await finishedCheck({ startFix: async (id) => void started.push(id) });

      // Act
      const posted = await request(app)
        .post(`/runs/${runId}/fixes`)
        .type("form")
        .send({ publication: "sjp-public-list", formToken: "a".repeat(64) });

      // Assert
      expect(posted.status).toBe(403);
      expect(started).toEqual([]);
    });

    it("should leave a list type without differences, and other report pages, as they were", async () => {
      // Arrange
      const { app, runId } = await finishedCheck();

      // Act
      const other = await request(app).get(`/runs/${runId}/report/lists/civil-daily-cause-list.html`);
      const lists = await request(app).get(`/runs/${runId}/report/lists.html`);

      // Assert
      expect(other.text).not.toContain("Draft a pull request");
      expect(lists.text).not.toContain("Draft a pull request");
    });
  });

  it("should offer every part of a check of everything, all ticked, and leave out those unticked", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const startPage = await request(app).get("/");

    // Act
    const started = await postForm(app, { kind: "check", scope: "all", partsShown: "yes", parts: ["lists", "pages", "files"] });
    await runner.idle();
    const runsPage = await request(app).get("/");

    // Assert
    for (const part of ["lists", "pages", "journeys", "files", "downloads", "urls"])
      expect(startPage.text).toMatch(new RegExp(`name="parts" type="checkbox" value="${part}" checked`));
    expect(started.status).toBe(302);
    expect(runner.list()[0]).toMatchObject({ kind: "check", scope: "all", skip: ["journeys", "downloads", "urls"] });
    expect(runsPage.text).toContain("All of CaTH, without journeys, downloads, pip&#39;s URLs");
  });

  it("should ask for something to check when every part is unticked, keeping them unticked", async () => {
    // Arrange
    const { app, runner } = await appWith();

    // Act
    const page = await postForm(app, { kind: "check", scope: "all", partsShown: "yes" });

    // Assert
    expect(page.status).toBe(400);
    expect(page.text).toContain("Select at least one thing to check");
    expect(page.text).not.toMatch(/name="parts" type="checkbox" value="[a-z]+" checked/);
    expect(runner.list()).toEqual([]);
  });

  it("should check everything when the form is posted without the parts to include", async () => {
    // Arrange
    const { app, runner } = await appWith();

    // Act
    await postForm(app, { kind: "check", scope: "all" });

    // Assert
    expect(runner.list()[0]).not.toHaveProperty("skip");
  });

  it("should link to the publication in both apps after comparing its files", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, {
      kind: "files",
      pipArtefactId: "2a7b1d4e-0000-4000-8000-000000000001",
      cathArtefactId: "2a7b1d4e-0000-4000-8000-000000000002"
    });
    await runner.idle();

    // Act
    const page = await request(app).get(started.headers.location);

    // Assert
    expect(page.text).toContain("CIVIL_DAILY_CAUSE_LIST:");
    expect(page.text).toContain('href="https://cath.example/civil?artefactId=c"');
    expect(page.text).toContain('href="https://pip.example/civil?artefactId=p"');
    expect(page.text).not.toContain("stages done");
  });

  it("should show a file comparison while its results are still being written", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, {
      kind: "files",
      pipArtefactId: "2a7b1d4e-0000-4000-8000-000000000001",
      cathArtefactId: "2a7b1d4e-0000-4000-8000-000000000002"
    });
    await runner.idle();
    const dir = (await runner.directory(started.headers.location.split("/").pop() as string)) as string;
    await writeFile(path.join(dir, "files/compare/files-compare.json"), '{"totals": {"files"');

    // Act
    const page = await request(app).get(started.headers.location);

    // Assert
    expect(page.status).toBe(200);
  });

  it("should show the problem when a file comparison is asked for with a bad id", async () => {
    // Arrange
    const { app, runner } = await appWith();

    // Act
    const response = await postForm(app, { kind: "files", pipArtefactId: "not-an-id", cathArtefactId: "" });

    // Assert
    expect(response.status).toBe(400);
    expect(response.text).toContain("There is a problem");
    expect(response.text).toContain("Enter both artefact ids");
    expect(runner.list()).toEqual([]);
  });

  describe("starting a run from another site", () => {
    it("should start a run posted from the start page's own form", async () => {
      // Arrange
      const { app, runner } = await appWith();

      // Act
      const response = await postForm(
        app,
        { kind: "check", scope: "all" },
        { Host: "cath-ui-baseline.aat.platform.hmcts.net", Origin: "https://cath-ui-baseline.aat.platform.hmcts.net", "Sec-Fetch-Site": "same-origin" }
      );
      await runner.idle();

      // Assert
      expect(response.status).toBe(302);
      expect(runner.list()).toHaveLength(1);
    });

    it("should refuse a form posted without the start page's token, or with another one", async () => {
      // Arrange
      const { app, runner } = await appWith();
      const startPage = await request(app).get("/");
      const cookie = (startPage.headers["set-cookie"] as unknown as string[])[0].split(";")[0];

      // Act
      const noToken = await request(app).post("/runs").set("Cookie", cookie).type("form").send({ kind: "check", scope: "all" });
      const noCookie = await request(app)
        .post("/runs")
        .type("form")
        .send({ kind: "check", scope: "all", formToken: "a".repeat(64) });
      const otherToken = await request(app)
        .post("/runs")
        .set("Cookie", cookie)
        .type("form")
        .send({ kind: "check", scope: "all", formToken: "b".repeat(64) });

      // Assert
      for (const response of [noToken, noCookie, otherToken]) {
        expect(response.status).toBe(403);
        expect(response.text).toContain("That request was refused");
      }
      expect(runner.list()).toEqual([]);
    });

    it("should refuse, not fail on, a token as long as the real one in characters but not in bytes", async () => {
      // Arrange
      const { app, runner } = await appWith();
      const startPage = await request(app).get("/");
      const cookie = (startPage.headers["set-cookie"] as unknown as string[])[0].split(";")[0];

      // Act
      const response = await request(app)
        .post("/runs")
        .set("Cookie", cookie)
        .type("form")
        .send({ kind: "check", scope: "all", formToken: `${"a".repeat(63)}é` });

      // Assert
      expect(response.status).toBe(403);
      expect(runner.list()).toEqual([]);
    });

    it("should refuse a form the browser says came from another site, even with a token", async () => {
      // Arrange
      const { app, runner } = await appWith();

      // Act
      const crossSite = await postForm(app, { kind: "check", scope: "all" }, { "Sec-Fetch-Site": "cross-site" });
      const otherOrigin = await postForm(app, { kind: "check", scope: "all" }, { Origin: "https://attacker.example" });
      const nullOrigin = await postForm(app, { kind: "check", scope: "all" }, { Origin: "null" });

      // Assert
      expect([crossSite.status, otherOrigin.status, nullOrigin.status]).toEqual([403, 403, 403]);
      expect(runner.list()).toEqual([]);
    });

    it("should set the form cookie HttpOnly and SameSite=Strict, and Secure behind HTTPS", async () => {
      // Arrange
      const { app } = await appWith();

      // Act
      const plain = await request(app).get("/");
      const secure = await request(app).get("/").set("X-Forwarded-Proto", "https");

      // Assert
      expect((plain.headers["set-cookie"] as unknown as string[])[0]).toMatch(/^ui-baseline-form=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Strict$/);
      expect((secure.headers["set-cookie"] as unknown as string[])[0]).toMatch(/; Secure$/);
    });
  });

  it("should serve what CaTH and pip showed sandboxed, and the report itself as it is, all without type sniffing", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();

    // Act
    const reportPage = await request(app).get(`${started.headers.location}/report/lists.html`);
    const capturedPage = await request(app).get(`${started.headers.location}/report/lists/cath/page.html`);

    // Assert
    expect(reportPage.headers["content-security-policy"]).toBeUndefined();
    expect(capturedPage.headers["content-security-policy"]).toBe("sandbox");
    for (const response of [reportPage, capturedPage]) expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("should serve a captured page sandboxed even when it carries the report's navigation", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();
    const dir = (await runner.directory(started.headers.location.split("/").pop() as string)) as string;
    await writeFile(
      path.join(dir, "check/report/lists/cath/navigation.html"),
      '<nav class="govuk-service-navigation__wrapper" aria-label="Menu"><ul class="govuk-service-navigation__list"><li>Home</li></ul></nav>'
    );

    // Act
    const capturedPage = await request(app).get(`${started.headers.location}/report/lists/cath/navigation.html`);

    // Assert
    expect(capturedPage.headers["content-security-policy"]).toBe("sandbox");
  });

  it("should show the last 80 lines of a long log", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();
    const dir = (await runner.directory(started.headers.location.split("/").pop() as string)) as string;
    await writeFile(path.join(dir, "log.txt"), `${Array.from({ length: 100_000 }, (_, i) => `capture ${i}`).join("\n")}\n`);

    // Act
    const page = await request(app).get(started.headers.location);

    // Assert
    const shown = page.text.match(/capture \d+/g) ?? [];
    expect(shown).toHaveLength(80);
    expect(shown[0]).toBe("capture 99920");
    expect(shown.at(-1)).toBe("capture 99999");
  });

  it("should follow a report's links into its baseline, but not links to files outside the data folder", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();

    // Act
    const baselinePage = await request(app).get(`${started.headers.location}/report/lists/pip/page.html`);
    const linkedFile = await request(app).get(`${started.headers.location}/report/environ`);
    const linkedFolder = await request(app).get(`${started.headers.location}/report/elsewhere/environ`);

    // Assert
    expect(baselinePage.status).toBe(200);
    expect(baselinePage.text).toBe("a page pip showed");
    for (const response of [linkedFile, linkedFolder]) {
      expect(response.status).toBe(404);
      expect(response.text).not.toContain("SECRET");
    }
  });

  it("should put Home and Result first in a report page's navigation, new or old, leaving the captured pages as they are", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();
    const navigation = (html: string) => (html.match(/<ul class="govuk-service-navigation__list">([\s\S]*)<\/ul>/)?.[1] ?? "").replace(/\s+/g, " ");

    // Act
    const reportPage = await request(app).get(`${started.headers.location}/report/lists.html`);
    const olderReportPage = await request(app).get(`${started.headers.location}/report/pages.html`);
    const capturedPage = await request(app).get(`${started.headers.location}/report/lists/cath/page.html`);

    // Assert
    expect(reportPage.status).toBe(200);
    expect(reportPage.headers["content-type"]).toMatch(/^text\/html/);
    for (const page of [reportPage, olderReportPage]) {
      const items = navigation(page.text);
      expect(items).toMatch(/^ ?<li class="govuk-service-navigation__item"> ?<a class="govuk-service-navigation__link" href="\/">Home<\/a>/);
      expect(items).toContain(`href="${started.headers.location}">Result</a>`);
      expect(items.indexOf("Result")).toBeLessThan(items.indexOf("Overview"));
      expect(page.text).not.toContain("govuk-breadcrumbs");
    }
    expect(reportPage.text).not.toContain("<!-- ui-baseline: app navigation -->");
    expect(capturedPage.text).toBe('<div class="govuk-width-container"><main class="govuk-main-wrapper" id="main-content">a page CaTH showed</main></div>');
  });

  it("should serve a PDF or Excel file's page as a page of the report, with Home and Result", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();

    // Act
    const page = await request(app).get(`${started.headers.location}/report/pdfs/civil-daily.html`);

    // Assert
    expect(page.status).toBe(200);
    expect(page.headers["content-security-policy"]).toBeUndefined();
    expect(page.text).toContain(`href="${started.headers.location}">Result</a>`);
    expect(page.text).toContain("the civil PDF");
  });

  it("should show its pages in the GOV.UK header, navigation and footer, marking where you are", async () => {
    // Arrange
    const { app } = await appWith();

    // Act
    const page = await request(app).get("/");

    // Assert
    expect(page.text).toContain('class="govuk-header"');
    expect(page.text).toContain("Court and tribunal hearings: UI baseline (aat)");
    expect(page.text).toMatch(
      /<a class="govuk-service-navigation__link" href="\/" aria-current="page">\s*<strong class="govuk-service-navigation__active-fallback">Home<\/strong>/
    );
    expect(page.text).toContain('class="govuk-footer"');
    expect(page.text).toContain('<script src="/navigation.js"></script>');
  });

  it("should serve a report the navigation's and its own stylesheet as they are now, whenever it was written", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();

    // Act
    const [css, script, reportCss] = await Promise.all(
      ["navigation.css", "navigation.js", "report.css"].map((file) => request(app).get(`${started.headers.location}/report/assets/${file}`))
    );

    // Assert
    expect([css.status, script.status, reportCss.status]).toEqual([200, 200, 200]);
    expect(css.text).toContain(".app-navigation-menu");
    expect(script.text).toContain("app-navigation-menu__details");
    expect(reportCss.text).toContain(".parity-report .govuk-width-container");
  });

  it("should not serve files outside a run's report", async () => {
    // Arrange
    const { app, runner } = await appWith();
    const started = await postForm(app, { kind: "check", scope: "all" });
    await runner.idle();

    // Act
    const response = await request(app).get(`${started.headers.location}/report/..%2f..%2frun.json`);

    // Assert
    expect(response.status).toBe(404);
  });

  it("should say a run handed over by a pod that restarted will still start", async () => {
    // Arrange
    const run: RunRecord = { id: "r1", kind: "check", scope: "all", status: "queued", createdAt: "2026-11-12T10:00:00Z", handedOverAt: "2026-11-12T10:05:00Z" };
    const runner = { list: () => [run], get: () => run, directory: async () => null } as unknown as Runner;
    const app = createApp({
      environment: "aat",
      runner,
      dataDir: await mkdtemp(path.join(tmpdir(), "app-")),
      baselineStatus: async () => ({ ready: true, description: "" })
    });

    // Act
    const page = await request(app).get("/runs/r1");

    // Assert
    expect(page.status).toBe(200);
    expect(page.text).toContain("You do not need to start it again.");
  });

  it("should still say a run will start once a pod has taken it over, until it starts", async () => {
    // Arrange
    const run: RunRecord = {
      id: "r1",
      kind: "check",
      scope: "all",
      status: "queued",
      createdAt: "2026-11-12T10:00:00Z",
      owner: "new",
      takenOverAt: "2026-11-12T10:05:00Z"
    };
    const runner = { list: () => [run], get: () => run, directory: async () => null } as unknown as Runner;
    const app = createApp({
      environment: "aat",
      runner,
      dataDir: await mkdtemp(path.join(tmpdir(), "app-")),
      baselineStatus: async () => ({ ready: true, description: "" })
    });

    // Act
    const page = await request(app).get("/runs/r1");

    // Assert
    expect(page.text).toContain("You do not need to start it again.");
  });

  it("should say when a run does not exist", async () => {
    // Arrange
    const { app } = await appWith();

    // Act
    const response = await request(app).get("/runs/nope");

    // Assert
    expect(response.status).toBe(404);
    expect(response.text).toContain("Page not found");
  });
});
