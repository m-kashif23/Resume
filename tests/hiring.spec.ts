import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { encode } from "next-auth/jwt";
import { PDFDocument, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { adminAddress, fixtureSecret, fixtureState, fixtureUrl, teamAddress } from "../playwright.config";
import { emptyCandidate } from "../lib/schemas/candidate";
import { matchCandidates } from "../lib/matching";
import { endFromDuration, localDate } from "../lib/dates";
import { DOCX, MAX_FILE_SIZE } from "../lib/schemas/uploads";
import type { ApplicationUpload } from "../lib/schemas/application";

async function signIn(context: BrowserContext, email: string, name: string) {
  const cookie = "authjs.session-token";
  const token = await encode({ token: { email, name, sub: email }, secret: fixtureSecret, salt: cookie });
  await context.addCookies([{ name: cookie, value: token, url: fixtureUrl, httpOnly: true, sameSite: "Lax" }]);
}

async function signInThroughGoogle(page: Page, email: string, verified = true) {
  await page.route("https://accounts.google.com/**", async (route) => {
    const authorize = new URL(route.request().url());
    expect(authorize.searchParams.get("scope")).toBe("openid email profile");
    const callback = new URL(authorize.searchParams.get("redirect_uri")!);
    const nonce = authorize.searchParams.get("nonce") ?? undefined;
    const code = Buffer.from(JSON.stringify({ email, verified, nonce })).toString("base64url");
    callback.searchParams.set("code", code);
    const state = authorize.searchParams.get("state");
    if (state) callback.searchParams.set("state", state);
    await route.fulfill({ status: 302, headers: { location: callback.toString() } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
}

async function pdf(text: string, large = false) {
  const document = await PDFDocument.create();
  const page = document.addPage();
  const font = await document.embedFont(StandardFonts.Helvetica);
  if (text) page.drawText(text, { x: 40, y: 750, font, size: 12 });
  else {
    const png = await readFile("public/icon-192.png");
    const image = await document.embedPng(png);
    page.drawImage(image, { x: 40, y: 560, width: 130, height: 130 });
  }
  const bytes = Buffer.from(await document.save({ useObjectStreams: false }));
  if (!large) return bytes;
  const marker = bytes.lastIndexOf("startxref");
  return Buffer.concat([bytes.subarray(0, marker), Buffer.from(("%" + "p".repeat(4094) + "\n").repeat(1230)),
    bytes.subarray(marker)]);
}

async function docx(text: string) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body><w:p><w:r><w:t>' + text + '</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({ type: "nodebuffer" });
}

type Applicant = {
  details: { candidateName: string; email: string; positionApplying: string; internshipStart: string; internshipEnd: string };
  file: { name: string; mimeType: string; buffer: Buffer };
};

/** Submits an application through the public form, as an applicant without a session would. */
async function applyFor(browser: Browser, { details, file }: Applicant) {
  const applicant = await browser.newContext({ baseURL: fixtureUrl });
  try {
    const page = await applicant.newPage();
    await page.goto("/apply");
    await page.getByLabel("Full name").fill(details.candidateName);
    await page.getByLabel("Email address").fill(details.email);
    await page.getByLabel("Position applied for").fill(details.positionApplying);
    await page.getByLabel("Internship start date").fill(details.internshipStart);
    await page.getByLabel("Internship end date").fill(details.internshipEnd);
    await page.getByLabel("Resume", { exact: true }).setInputFiles(file);
    await page.getByRole("button", { name: "Submit resume" }).click();
    await expect(page.getByRole("heading", { name: "Your application has been submitted successfully" })).toBeVisible();
  } finally { await applicant.close(); }
}

type FakeFile = { id: string; name: string; parents: string[]; magic?: string; size?: string; trashed: boolean };
type ProviderState = {
  files: FakeFile[];
  books: Record<string, { title: string; rows: string[][] }[]>;
  operations: { type: string; id?: string; bytes?: number; vision?: boolean; model?: string }[];
  parallelParses: number;
};
async function snapshot(): Promise<ProviderState> { return JSON.parse(await readFile(fixtureState, "utf8")); }
function records(state: ProviderState, name: string): Record<string, string>[] {
  const values = Object.values(state.books).flat().find((tab) => tab.title === name)?.rows ?? [];
  const [headers, ...rows] = values;
  return rows.filter((row) => row.length > 0).map((row) => Object.fromEntries(headers.map((header, i) => [header, row[i] ?? ""])));
}

test("Recruiter entry, allowlist, mobile layout and PWA manifest", async ({ page, context, request }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Drop your resume, we will handle the rest." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole("button", { name: "Toggle light or dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Toggle light or dark mode" }).click();
  await page.screenshot({ path: "test-results/landing-mobile.png", fullPage: true });
  const manifest = await request.get("/manifest.webmanifest");
  expect((await manifest.json()).display).toBe("standalone");
  expect((await request.get("/api/export")).status()).toBe(401);
  await signIn(context, "other@rizurf.example", "Outside the team");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(fixtureUrl + "/");
  expect((await context.request.get("/api/export")).status()).toBe(401);
  await page.goto("/no-access?error=AccessDenied");
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
});

test("three resumes, a recorded shortlist, Drive and Sheets, exports and role checks", async ({ page, context, browser }) => {
  await page.goto("/");
  await page.screenshot({ path: "test-results/landing-desktop.png", fullPage: true });
  await signIn(context, adminAddress, "Rizurf Admin");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Hiring overview" })).toBeVisible();
  const mainNavigation = page.getByRole("navigation", { name: "Main navigation" }).first();
  await expect(mainNavigation.getByRole("link")).toHaveText(["Home", "Candidates"]);
  await expect(page.getByRole("link", { name: "Upload", exact: true })).toHaveCount(0);
  await page.goto("/upload");
  await expect(page).toHaveURL(fixtureUrl + "/candidates");

  // Resumes arrive only through the public application form; recruiters review each one on its candidate page.
  const dates = { internshipStart: "2027-01-04", internshipEnd: "2027-06-30" };
  const applicants: Applicant[] = [
    { details: { candidateName: "Nur Aisyah", email: "nur@example.test", positionApplying: "Analytics Intern", ...dates },
      file: { name: "Nur Aisyah.pdf", mimeType: "application/pdf",
        buffer: await pdf("Nur Aisyah | nur@example.test | +60 12 000 0101 | University of Malaya | Analytics Intern | Python", true) } },
    { details: { candidateName: "Wei Lin Tan", email: "wei@example.test", positionApplying: "Product Design Intern", ...dates },
      file: { name: "Wei Lin Tan.docx", mimeType: DOCX,
        buffer: await docx("Wei Lin Tan, wei@example.test, Product Design, Figma and Research at Universiti Sains Malaysia") } },
    { details: { candidateName: "Arjun Raman", email: "arjun@example.test", positionApplying: "Software Intern", ...dates },
      file: { name: "Arjun Raman scan.pdf", mimeType: "application/pdf", buffer: await pdf("") } },
  ];
  const names = applicants.map(({ file }) => file.name);
  for (const applicant of applicants) await applyFor(browser, applicant);
  const intake = records(await snapshot(), "Candidates");
  expect(intake.map((row) => row.status)).toEqual(["Needs review", "Needs review", "Needs review"]);
  for (const [index, { details, file }] of applicants.entries()) {
    const id = intake.find((row) => row.resumeName === file.name)!.id;
    await page.goto("/candidates/" + id);
    await page.getByRole("button", { name: "Review resume", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Review resume" });
    await expect(dialog.getByRole("link", { name: "Open resume" })).toHaveAttribute("href",
      "/api/candidates/" + id + "/files/" + intake.find((row) => row.id === id)!.resumeFileId + (file.mimeType === DOCX ? "?download=1" : ""));
    await dialog.getByRole("button", { name: "Read resume" }).click();
    if (index === 2) {
      // The fixture fails the first read of a scanned PDF, so the recruiter reads it again.
      await expect(dialog.locator(".help-text").filter({ hasText: /manually/ })).toBeVisible();
      expect(records(await snapshot(), "Candidates").find((row) => row.id === id)).toMatchObject({ status: "Needs review", parseState: "Failed" });
      await dialog.getByRole("button", { name: "Read resume" }).click();
    }
    // Once read, the button goes away (it shows "Reading…" while the server works).
    await expect(dialog.getByRole("button", { name: /^(Read resume|Reading…)$/ })).toHaveCount(0);
    expect(records(await snapshot(), "Candidates").find((row) => row.id === id)?.parseState).toBe("Parsed");
    await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue(details.candidateName);
    await expect(dialog.getByLabel("Email", { exact: true })).toHaveValue(details.email);
    if (index === 1) await dialog.getByLabel("University").fill("USM Penang");
    await dialog.getByRole("button", { name: "Save candidate" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  }

  const before = await snapshot();
  expect(records(before, "Candidates").map((row) => row.status)).toEqual(["New", "New", "New"]);
  expect(records(before, "Candidates").find((row) => row.candidateName === "Wei Lin Tan")?.university).toBe("USM Penang");
  expect(before.operations.some((operation) => operation.vision && operation.model === "gpt-4o")).toBeTruthy();
  expect(before.parallelParses).toBeLessThanOrEqual(3);
  const largeFile = before.files.find((file) => file.name === names[0])!;
  expect(before.operations.filter((operation) => operation.type === "chunk" && operation.id === largeFile.id)).toHaveLength(3);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hiring overview" })).toBeVisible();
  await expect(page.locator("#main > div").first()).toHaveCSS("opacity", "1");
  await page.screenshot({ path: "test-results/dashboard-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "Record a note" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  const finishRecording = page.getByRole("dialog", { name: "Voice note" }).getByRole("button", { name: "Done", exact: true });
  await expect(finishRecording).toBeVisible();
  await page.waitForTimeout(900);
  await finishRecording.click();
  const shortlist = page.getByRole("dialog", { name: "Review decision" });
  await expect(shortlist.getByLabel("Name", { exact: true })).toHaveValue("Nur Aisyah");
  await expect(shortlist.getByLabel("Email", { exact: true })).toHaveValue("nur@example.test");
  await expect(shortlist.getByLabel(/^Position/)).toHaveValue("Data Science Intern");
  await expect(shortlist.getByLabel(/^Internship start/)).toHaveValue("2027-01-12");
  await expect(shortlist.getByLabel(/^Internship end/)).toHaveValue("2027-07-11");
  await expect(shortlist.getByLabel(/^Recruiter notes/)).toHaveValue("strong Python and Power BI");
  await expect(shortlist.getByLabel("Resume summary")).toHaveValue(/Power BI/);
  await expect(shortlist.getByRole("radio", { name: "Shortlist" })).toBeChecked();
  await expect(shortlist.getByRole("group", { name: /Decision/ }).getByText("From voice", { exact: true })).toBeVisible();
  await shortlist.getByText("Full transcript").click();
  await expect(shortlist.getByText(/Shortlist Nurr Aisyah/)).toBeVisible();
  await shortlist.getByRole("button", { name: "Shortlist", exact: true }).click();

  await expect(page).toHaveURL(/\/candidates\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "Nur Aisyah", level: 1 })).toBeVisible();
  await expect(page.getByText("Shortlisted", { exact: true })).toBeVisible();
  await expect(page.locator("audio")).toBeVisible();
  const after = await snapshot();
  const saved = records(after, "Candidates").find((row) => row.candidateName === "Nur Aisyah")!;
  expect(saved).toMatchObject({ status: "Shortlisted", email: "nur@example.test", internshipStart: "2027-01-12",
    internshipEnd: "2027-07-11", shortlistedBy: adminAddress, resumeFileId: largeFile.id, positionApplying: "Data Science Intern" });
  const [note] = records(after, "Voice notes");
  const audio = after.files.find((file) => file.id === note.fileId)!;
  const audioFolder = after.files.find((file) => audio.parents.includes(file.id))!;
  expect(audioFolder).toMatchObject({ name: "voice-notes", parents: [saved.driveFolderId] });
  expect(audio.magic).toMatch(/^1a45dfa3/);
  expect(audio.name).toMatch(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.webm$/);
  expect(after.files.find((file) => file.id === saved.driveFolderId)?.name).toBe("Nur Aisyah - Data Science Intern");
  expect(after.operations.some((operation) => operation.type === "transcription")).toBeTruthy();

  const stream = await context.request.get("/api/candidates/" + saved.id + "/files/" + audio.id,
    { headers: { range: "bytes=0-31" } });
  expect(stream.status()).toBe(206);
  expect((await stream.body()).byteLength).toBe(32);
  const csv = await context.request.get("/api/export?format=csv");
  expect(await csv.text()).toContain('"Nur Aisyah","nur@example.test","Data Science Intern","2027-01-12","2027-07-11"');
  const xlsx = await context.request.get("/api/export?format=xlsx");
  const workbook = await JSZip.loadAsync(await xlsx.body());
  const worksheet = await workbook.file("xl/worksheets/sheet1.xml")?.async("string");
  const strings = await workbook.file("xl/sharedStrings.xml")?.async("string");
  expect((worksheet ?? "") + (strings ?? "")).toContain("Nur Aisyah");

  const notes = [
    { note: "Put Wei Lin Tan on hold until the design brief is confirmed.", name: "Wei Lin Tan", choice: "Hold", action: "Put on hold", status: "On hold" },
    { note: "Reject Arjun Raman for this intake.", name: "Arjun Raman", choice: "Reject", action: "Reject", status: "Rejected" },
  ];
  for (const { note, name, choice, action, status } of notes) {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Record a note" }).click();
    await page.getByRole("button", { name: "Type a note" }).click();
    await page.getByLabel("Your note").fill(note);
    await page.getByRole("button", { name: "Read note" }).click();
    const decision = page.getByRole("dialog", { name: "Review decision" });
    await expect(decision.getByLabel("Name", { exact: true })).toHaveValue(name);
    await expect(decision.getByRole("radio", { name: choice })).toBeChecked();
    await expect(decision.getByRole("group", { name: /Decision/ }).getByText("From your note", { exact: true })).toBeVisible();
    await decision.getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText(status, { exact: true })).toBeVisible();
  }
  const decided = records(await snapshot(), "Candidates");
  expect(decided.find((row) => row.candidateName === "Wei Lin Tan")).toMatchObject({ status: "On hold", shortlistedBy: "" });
  expect(decided.find((row) => row.candidateName === "Arjun Raman")).toMatchObject({ status: "Rejected", shortlistedBy: "" });
  expect(await (await context.request.get("/api/export?format=csv")).text()).not.toContain("Wei Lin Tan");

  const team = await browser.newContext({ baseURL: fixtureUrl, viewport: { width: 360, height: 800 } });
  try {
    await signIn(team, teamAddress, "Team Member");
    expect((await team.request.delete("/api/candidates/" + saved.id)).status()).toBe(403);
    const mobile = await team.newPage();
    await mobile.goto("/candidates/" + saved.id);
    await expect(mobile.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await expect(mobile.getByRole("button", { name: "Delete candidate" })).toHaveCount(0);
    await expect(mobile.getByRole("button", { name: "Record", exact: true })).toBeVisible();
    await mobile.getByRole("button", { name: "Edit", exact: true }).click();
    await mobile.getByLabel("Status").selectOption("Contacted");
    await mobile.getByRole("button", { name: "Save changes" }).click();
    await expect(mobile.getByText("Contacted", { exact: true })).toBeVisible();

    await mobile.evaluate(() => Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true, value: () => Promise.reject(new DOMException("Fixture denied", "NotAllowedError")),
    }));
    await mobile.getByRole("button", { name: "Record", exact: true }).click();
    await mobile.getByRole("button", { name: "Start recording" }).click();
    await expect(mobile.getByRole("dialog", { name: "Voice note" }).getByRole("alert"))
      .toContainText("Microphone access was denied");
    await mobile.getByLabel("Your note").fill("New person is available to interview.");
    await mobile.getByRole("button", { name: "Read note" }).click();
    await expect(mobile.getByText("No match for New person.")).toBeVisible();
    await expect(mobile.getByRole("button", { name: "Attach a resume" })).toHaveCount(0);
    await mobile.getByRole("button", { name: "Create candidate", exact: true }).click();
    await expect(mobile.getByLabel("Name", { exact: true })).toHaveValue("New person");
    await mobile.getByRole("dialog", { name: "Review decision" })
      .getByRole("button", { name: "Shortlist", exact: true }).click();
    await expect(mobile.getByRole("heading", { name: "New person" })).toBeVisible();
    await mobile.screenshot({ path: "test-results/candidate-mobile.png", fullPage: true });
  } finally { await team.close(); }

  // Nur applies again; saving the review offers to update the existing candidate instead of adding a duplicate.
  await applyFor(browser, { details: applicants[0].details, file: { name: "Nur revised.pdf", mimeType: "application/pdf",
    buffer: await pdf("Nur Aisyah | nur@example.test | University of Malaya | Analytics Intern | Python") } });
  const revised = records(await snapshot(), "Candidates").find((row) => row.resumeName === "Nur revised.pdf")!;
  await page.goto("/candidates/" + revised.id);
  await page.getByRole("button", { name: "Review resume", exact: true }).click();
  await page.getByRole("dialog", { name: "Review resume" }).getByRole("button", { name: "Save candidate" }).click();
  await expect(page.getByRole("dialog", { name: "Duplicate candidate" })).toBeVisible();
  await page.getByRole("button", { name: "Update existing" }).click();
  await expect(page).toHaveURL(fixtureUrl + "/candidates/" + saved.id);
  await expect(page.getByText("Contacted", { exact: true })).toBeVisible();
  expect(records(await snapshot(), "Candidates").filter((row) => row.email === "nur@example.test")).toHaveLength(1);
  await page.getByRole("button", { name: "Delete candidate", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete candidate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Candidates", exact: true })).toBeVisible();
  const deleted = await snapshot();
  expect(records(deleted, "Candidates").some((row) => row.id === saved.id)).toBeFalsy();
  expect(deleted.files.find((file) => file.id === saved.driveFolderId)?.trashed).toBeTruthy();
  expect(deleted.files.find((file) => file.id === audio.id)?.trashed).toBeTruthy();
});

test("duration dates and ambiguous names", () => {
  expect(localDate("Asia/Kuala_Lumpur", new Date("2027-01-11T23:58:00Z"))).toBe("2027-01-12");
  expect(endFromDuration("2027-01-12", "starting January 12 for six months")).toBe("2027-07-11");
  expect(endFromDuration("2028-02-29", "available for one year")).toBe("2029-02-27");
  const first = { ...emptyCandidate("one", ""), candidateName: "Ahmad bin Faiz", positionApplying: "Data Analyst" };
  const second = { ...emptyCandidate("two", ""), candidateName: "Ahmad Faiz", positionApplying: "Product Design" };
  const result = matchCandidates("Ahmad Faiz", null, [first, second]);
  expect(result.selected).toBeNull();
  expect(result.choices).toHaveLength(2);
  expect(matchCandidates("Ahmad Faiz", "Data Analyst", [first]).selected?.id).toBe("one");
  expect(matchCandidates("Nur Aisyah", null, [first, second]).choices).toHaveLength(0);
});

test("signed-out application, private resume review and responsive shortlist layout", async ({ browser }) => {
  const anonymous = await browser.newContext({ baseURL: fixtureUrl, viewport: { width: 390, height: 844 } });
  const team = await browser.newContext({ baseURL: fixtureUrl, viewport: { width: 1280, height: 800 }, permissions: ["microphone"] });
  try {
    const apply = await anonymous.newPage();
    await apply.goto("/");
    await apply.getByRole("link", { name: "Submit your resume" }).click();
    await expect(apply.getByRole("heading", { name: "Apply for an internship" })).toBeVisible();
    expect(await apply.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect((await anonymous.cookies()).some(({ name }) => name.includes("session-token"))).toBe(false);

    const fields = {
      candidateName: "Alex Exampel", email: "alex@exmple.test", positionApplying: "Research Intern",
      internshipStart: "2027-03-15", internshipEnd: "2027-08-31",
    };
    await apply.getByLabel("Full name").fill(fields.candidateName);
    await apply.getByLabel("Email address").fill(fields.email);
    await apply.getByLabel("Position applied for").fill(fields.positionApplying);
    await apply.getByLabel("Internship start date").fill(fields.internshipStart);
    await apply.getByLabel("Internship end date").fill("2027-02-01");
    const submit = apply.getByRole("button", { name: "Submit resume" });
    await submit.click();
    await expect(apply.getByRole("alert").filter({ hasText: "The end date must be on or after the start date." })).toBeVisible();
    await apply.getByLabel("Internship end date").fill(fields.internshipEnd);

    // The applicant mistyped their name and email on the form; the resume has the correct details and a phone number.
    const fromResume = { candidateName: "Alex Example", email: "alex@example.test", phone: "+60 12 000 0202" };
    const resumeFile = await docx("Alex Example | alex@example.test | +60 12 000 0202 | Statistics student applying for the Research Intern position.");
    const upload = apply.getByLabel("Resume", { exact: true });
    await upload.setInputFiles({ name: "resume.txt", mimeType: "text/plain", buffer: Buffer.from("Example") });
    await submit.click();
    await expect(apply.getByRole("alert").filter({ hasText: "Upload a PDF or DOCX resume." })).toBeVisible();
    await upload.setInputFiles({ name: "resume.docx", mimeType: DOCX, buffer: Buffer.alloc(MAX_FILE_SIZE + 1) });
    await submit.click();
    await expect(apply.getByRole("alert").filter({ hasText: "The resume must be 10 MB or smaller." })).toBeVisible();
    const name = "alex-example.docx";
    await upload.setInputFiles({ name, mimeType: DOCX, buffer: resumeFile });

    let submittedBody: ApplicationUpload | undefined;
    let failOnce = true;
    await apply.route("**/api/applications", async (route) => {
      if (route.request().method() === "POST") {
        submittedBody = route.request().postDataJSON();
        if (failOnce) {
          failOnce = false;
          await route.fulfill({ status: 503, json: { error: "Application upload interrupted. Try again." } });
          return;
        }
      }
      await route.continue();
    });
    await submit.click();
    await expect(apply.getByRole("alert").filter({ hasText: "Application upload interrupted. Try again." })).toBeVisible();
    await expect(apply.getByLabel("Full name")).toHaveValue(fields.candidateName);
    await expect(apply.getByLabel("Email address")).toHaveValue(fields.email);
    await expect(apply.getByLabel("Position applied for")).toHaveValue(fields.positionApplying);
    await expect(apply.getByLabel("Internship start date")).toHaveValue(fields.internshipStart);
    await expect(apply.getByLabel("Internship end date")).toHaveValue(fields.internshipEnd);
    await expect(upload).toHaveValue(/alex-example\.docx$/);
    await submit.click();
    await expect(apply.getByRole("heading", { name: "Your application has been submitted successfully" })).toBeVisible();
    expect(submittedBody).toBeDefined();
    const input = submittedBody!;
    const invalidDates = await anonymous.request.post("/api/applications", {
      data: { ...input, fields: { ...fields, internshipEnd: "2027-02-01" } },
    });
    expect(invalidDates.status()).toBe(400);
    expect((await invalidDates.json()).error).toContain("end date must be on or after");
    expect((await anonymous.request.post("/api/applications", {
      data: { ...input, fields: { ...fields, status: "Shortlisted" } },
    })).status()).toBe(400);
    expect((await anonymous.request.post("/api/applications", { data: input })).ok()).toBe(true);

    const provider = await snapshot();
    const saved = records(provider, "Candidates").filter((row) => row.email === fields.email);
    expect(saved).toHaveLength(1);
    const application = saved[0];
    expect(application).toMatchObject({ ...fields, status: "Needs review", resumeName: name, resumeMime: DOCX });
    expect(application.applicationSubmittedAt).toBeTruthy();
    const documentLink = "/api/candidates/" + application.id + "/files/" + application.resumeFileId;
    expect((await anonymous.request.get(documentLink)).status()).toBe(401);
    expect((await anonymous.request.get("/api/resumes/" + application.id)).status()).toBe(401);
    expect((await anonymous.request.get("/api/applications")).status()).toBe(405);
    expect((await anonymous.request.post("/api/voice", { data: {} })).status()).toBe(401);

    await signIn(team, teamAddress, "Team Member");
    const recruiter = await team.newPage();
    await recruiter.goto("/dashboard");
    const card = recruiter.getByRole("link", { name: /Alex Exampel.*Research Intern|Research Intern.*Alex Exampel/ });
    await expect(card).toContainText("Needs review");
    await card.click();
    await expect(recruiter.getByRole("heading", { name: fields.candidateName, exact: true })).toBeVisible();
    await expect(recruiter.getByText(fields.email, { exact: true })).toBeVisible();
    await expect(recruiter.getByText(fields.positionApplying, { exact: true })).toBeVisible();
    await expect(recruiter.getByText("15 Mar 2027", { exact: true })).toBeVisible();
    await expect(recruiter.getByText("31 Aug 2027", { exact: true })).toBeVisible();
    await expect(recruiter.getByText(name, { exact: true })).toBeVisible();
    await expect(recruiter.getByRole("button", { name: "Review resume", exact: true })).toBeVisible();
    const download = await team.request.get(documentLink + "?download=1");
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(resumeFile);

    await recruiter.getByRole("button", { name: "Review resume", exact: true }).click();
    const reading = recruiter.getByRole("dialog", { name: "Review resume" });
    await expect(reading.getByLabel("Email", { exact: true })).toHaveValue(fields.email);
    await expect(reading.getByText(/replaces a mistyped name, email or phone number/)).toBeVisible();
    await reading.getByRole("button", { name: "Read resume" }).click();
    await expect(reading.getByLabel("Name", { exact: true })).toHaveValue(fromResume.candidateName);
    await expect(reading.getByLabel("Email", { exact: true })).toHaveValue(fromResume.email);
    await expect(reading.getByLabel("Phone", { exact: true })).toHaveValue(fromResume.phone);
    await expect(reading.getByLabel("Position", { exact: true })).toHaveValue(fields.positionApplying);
    const notice = reading.getByRole("status").filter({ hasText: "Updated from the resume." });
    await expect(notice).toContainText(fields.email);
    await expect(notice).toContainText(fields.candidateName);
    await reading.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(records(await snapshot(), "Candidates").find((row) => row.id === application.id)).toMatchObject({
      ...fromResume, positionApplying: fields.positionApplying, status: "Needs review", parseState: "Parsed",
      internshipStart: fields.internshipStart, internshipEnd: fields.internshipEnd,
    });
    await recruiter.goto("/candidates/" + application.id);

    let failDecisionSave = true;
    await recruiter.route("**/api/voice", async (route) => {
      if (route.request().method() === "PUT" && failDecisionSave) {
        failDecisionSave = false;
        await route.fulfill({ status: 503, json: { error: "Could not save the voice note. Try again." } });
        return;
      }
      if (route.request().method() !== "POST") { await route.continue(); return; }
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: {
        ...json,
        transcript: "Propose a start date of 15 March 2027.",
        fields: { ...json.fields, positionApplying: null, internshipStart: fields.internshipStart, internshipEnd: null },
      } });
    });
    await recruiter.getByRole("button", { name: "Record a note" }).click();
    await recruiter.getByRole("button", { name: "Start recording" }).click();
    const finishRecording = recruiter.getByRole("dialog", { name: "Voice note" }).getByRole("button", { name: "Done", exact: true });
    await expect(finishRecording).toBeVisible();
    await recruiter.waitForTimeout(900);
    await finishRecording.click();
    const review = recruiter.getByRole("dialog", { name: "Review decision" });
    const fullName = review.getByLabel("Name", { exact: true });
    const email = review.getByLabel("Email", { exact: true });
    const start = review.getByLabel(/^Internship start/);
    const end = review.getByLabel(/^Internship end/);
    await expect(start).toHaveValue(fields.internshipStart);
    await expect(end).toHaveValue(fields.internshipEnd);
    const fieldLabel = (name: string) => review.locator("label").filter({ has: recruiter.locator(`input[name="${name}"]`) });
    await expect(fieldLabel("internshipStart").getByText("From voice", { exact: true })).toHaveCount(1);
    await expect(fieldLabel("internshipEnd").getByText("From voice", { exact: true })).toHaveCount(0);

    for (const [left, right] of [[fullName, email], [start, end]]) {
      const [a, b] = await Promise.all([left.boundingBox(), right.boundingBox()]);
      expect(Math.abs(a!.width - b!.width)).toBeLessThan(1);
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
      expect(b!.x).toBeGreaterThan(a!.x);
    }
    await recruiter.screenshot({ path: "test-results/shortlist-desktop.png" });
    await recruiter.setViewportSize({ width: 390, height: 700 });
    for (const [top, bottom] of [[fullName, email], [start, end]]) {
      const [a, b] = await Promise.all([top.boundingBox(), bottom.boundingBox()]);
      expect(Math.abs(a!.x - b!.x)).toBeLessThan(1);
      expect(b!.y).toBeGreaterThan(a!.y);
    }
    const scrollArea = review.locator(".sheet-body");
    expect(await scrollArea.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    const cancel = review.getByRole("button", { name: "Cancel", exact: true });
    const save = review.getByRole("button", { name: "Shortlist", exact: true });
    const done = review.getByRole("button", { name: "Done", exact: true });
    await expect(cancel).toBeInViewport();
    await expect(save).toBeInViewport();
    await scrollArea.evaluate((element) => { element.scrollTop = element.querySelector<HTMLInputElement>('input[name="internshipStart"]')!.offsetTop; });
    await expect(start).toBeInViewport();
    await expect(end).toBeInViewport();
    await expect(cancel).toBeInViewport();
    await expect(save).toBeInViewport();
    await expect(done).toBeInViewport();
    await recruiter.screenshot({ path: "test-results/shortlist-mobile.png" });

    await done.click();
    await expect(review.getByRole("alert")).toContainText("Could not save the voice note.");
    await expect(recruiter).toHaveURL(new RegExp("/candidates/" + application.id + "$"));
    await expect(start).toHaveValue(fields.internshipStart);
    await expect(end).toHaveValue(fields.internshipEnd);
    await done.click();
    await expect(recruiter).toHaveURL(/\/candidates$/);
    const applicationCard = recruiter.getByRole("link", { name: /Alex Example/ });
    await expect(applicationCard).toContainText("Shortlisted");
    const updated = records(await snapshot(), "Candidates").find((row) => row.id === application.id);
    expect(updated).toMatchObject({ ...fields, ...fromResume, status: "Shortlisted", resumeFileId: application.resumeFileId });
    await applicationCard.click();
    await expect(recruiter.locator("audio")).toBeVisible();

    // Details filled in wrongly on a saved candidate can be checked against the resume and corrected in the editor.
    await recruiter.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = recruiter.getByRole("dialog", { name: "Edit candidate" });
    await editor.getByLabel("Email", { exact: true }).fill("alex@wrong.test");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(recruiter.getByText("alex@wrong.test", { exact: true })).toBeVisible();
    await recruiter.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(editor.getByRole("link", { name: "Open resume" })).toHaveAttribute("href", documentLink + "?download=1");
    await editor.getByLabel(/^Recruiter notes/).fill("Strong statistics background");
    await editor.getByRole("button", { name: "Read resume" }).click();
    await expect(editor.getByLabel("Email", { exact: true })).toHaveValue(fromResume.email);
    await expect(editor.getByRole("status")).toContainText("email (was “alex@wrong.test”)");
    await expect(editor.getByLabel(/^Recruiter notes/)).toHaveValue("Strong statistics background");
    await expect(editor.getByLabel("Status")).toHaveValue("Shortlisted");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(recruiter.getByText(fromResume.email, { exact: true })).toBeVisible();
    expect(records(await snapshot(), "Candidates").find((row) => row.id === application.id)).toMatchObject({
      email: fromResume.email, recruiterNotes: "Strong statistics background", status: "Shortlisted",
    });

    await recruiter.getByRole("link", { name: "Done", exact: true }).click();
    await expect(recruiter).toHaveURL(/\/candidates$/);
  } finally {
    await Promise.all([anonymous.close(), team.close()]);
  }
});

test("owner-managed access, verified Google sign-in and durable hiring decisions", async ({ page, context, browser }) => {
  await signIn(context, adminAddress, "Rizurf Owner");
  await page.goto("/dashboard");
  const member = "new.recruiter@example.test";
  const menu = () => page.getByLabel("Account menu", { exact: true });
  async function manager() {
    await menu().click();
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Manage Access", exact: true }).click();
    const modal = page.getByRole("dialog", { name: "Manage Access" });
    await expect(modal.getByText(adminAddress, { exact: true })).toBeVisible();
    return modal;
  }

  let modal = await manager();
  const address = modal.getByLabel("Email address");
  await address.fill("invalid");
  await modal.getByRole("button", { name: "Add access" }).click();
  await expect(modal.getByRole("alert")).toContainText("valid email");
  await address.fill("  NEW.RECRUITER@EXAMPLE.TEST  ");
  await modal.getByRole("button", { name: "Add access" }).click();
  await expect(modal.getByRole("status")).toContainText("Access added for " + member);
  expect((await context.request.post("/api/manage-access", { data: { email: "  NEW.RECRUITER@EXAMPLE.TEST  " } })).status()).toBe(409);
  expect((await context.request.delete("/api/manage-access", { data: { email: adminAddress } })).status()).toBe(403);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.reload();
  modal = await manager();
  await expect(modal.getByText(member, { exact: true })).toBeVisible();
  await expect(modal.getByRole("button", { name: "Remove access for " + adminAddress })).toHaveCount(0);
  await modal.getByRole("button", { name: "Close" }).click();

  const signedOutApplicant = {
    candidateName: "Access Flow Example", email: "access-flow@example.test", positionApplying: "Operations Intern",
    internshipStart: "2027-05-01", internshipEnd: "2027-06-30",
  };
  const resumeName = "access-flow-example.pdf";
  const file = await pdf("Synthetic application for checking the authorised team workflow.");
  await applyFor(browser, { details: signedOutApplicant, file: { name: resumeName, mimeType: "application/pdf", buffer: file } });
  const saved = records(await snapshot(), "Candidates").find((row) => row.email === signedOutApplicant.email)!;
  const candidate = "/candidates/" + saved.id;
  const documentLink = "/api" + candidate + "/files/" + saved.resumeFileId;
  const team = await browser.newContext({ baseURL: fixtureUrl, viewport: { width: 390, height: 800 } });
  const unverified = await browser.newContext({ baseURL: fixtureUrl });
  try {
    const denied = await unverified.newPage();
    await signInThroughGoogle(denied, member, false);
    await expect(denied.getByRole("heading", { name: "No access" })).toBeVisible();
    expect((await unverified.request.get(documentLink)).status()).toBe(401);

    const recruiter = await team.newPage();
    await signInThroughGoogle(recruiter, member);
    await expect(recruiter.getByRole("heading", { name: "Hiring overview" })).toBeVisible();
    await recruiter.getByLabel("Account menu", { exact: true }).click();
    await expect(recruiter.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await expect(recruiter.getByRole("button", { name: "Manage Access", exact: true })).toHaveCount(0);
    expect((await team.request.get("/api/manage-access")).status()).toBe(403);
    expect((await team.request.post("/api/manage-access", { data: { email: "another@example.test" } })).status()).toBe(403);

    await recruiter.getByRole("link", { name: /Access Flow Example/ }).click();
    await expect(recruiter.getByText(resumeName, { exact: true })).toBeVisible();
    const resume = await team.request.get(documentLink);
    expect(resume.status()).toBe(200);
    expect(await resume.body()).toEqual(file);
    const action = recruiter.getByRole("region", { name: "Hiring decision" });
    for (const [label, status] of [["Shortlist", "Shortlisted"], ["Put on hold", "On hold"], ["Reject", "Rejected"], ["Approve", "Approved"]]) {
      await action.getByRole("button", { name: label, exact: true }).click();
      await expect(recruiter.locator(".detail-subline").getByText(status, { exact: true })).toBeVisible();
    }
    await recruiter.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = recruiter.getByRole("dialog", { name: "Edit candidate" });
    await editor.getByLabel("Interview feedback").fill("Explained the test project clearly.");
    await editor.getByLabel("Recruiter notes").fill("Contact after the assessment.");
    await editor.getByLabel(/^Internship end/).fill("2027-07-31");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(recruiter.getByText("Explained the test project clearly.")).toBeVisible();
    await recruiter.reload();
    await expect(recruiter.getByText("31 Jul 2027", { exact: true })).toBeVisible();
    await expect(action.getByRole("list", { name: "Decision history" })).toContainText("Rejected → Approved");

    const edited = records(await snapshot(), "Candidates").find((row) => row.id === saved.id)!;
    const concurrent = { data: { status: "Rejected", expectedUpdatedAt: edited.updatedAt } };
    const outcomes = await Promise.all([
      team.request.post("/api" + candidate + "/decision", concurrent),
      team.request.post("/api" + candidate + "/decision", concurrent),
    ]);
    expect(outcomes.map((outcome) => outcome.status()).sort()).toEqual([200, 409]);
    await recruiter.reload();
    await expect(recruiter.locator(".detail-subline").getByText("Rejected", { exact: true })).toBeVisible();
    await recruiter.getByRole("button", { name: "Record a note" }).click();
    await recruiter.getByRole("button", { name: "Type a note" }).click();
    await recruiter.getByLabel("Your note").fill("Approve Access Flow Example after the assessment.");
    await recruiter.getByRole("button", { name: "Read note" }).click();
    const review = recruiter.getByRole("dialog", { name: "Review decision" });
    await expect(review.getByRole("radio", { name: "Approve" })).toBeChecked();
    await review.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(recruiter.locator(".detail-subline").getByText("Approved", { exact: true })).toBeVisible();
    await recruiter.goto("/dashboard");
    await expect(recruiter.locator(".stat-tile").filter({ has: recruiter.getByText("Approved", { exact: true }) }).locator("dd")).toHaveText("1");
    await recruiter.goto(candidate);

    modal = await manager();
    await modal.getByRole("button", { name: "Remove access for " + member }).click();
    let confirm = page.getByRole("dialog", { name: "Remove access?" });
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await team.request.get("/api/workspace-access")).status()).toBe(204);
    await modal.getByRole("button", { name: "Remove access for " + member }).click();
    confirm = page.getByRole("dialog", { name: "Remove access?" });
    await confirm.getByRole("button", { name: "Remove access", exact: true }).click();
    await expect(modal.getByRole("status")).toContainText("Access removed for " + member);
    expect((await team.request.get(documentLink)).status()).toBe(401);
    expect((await team.request.post("/api" + candidate + "/decision",
      { data: { status: "Rejected", expectedUpdatedAt: saved.updatedAt } })).status()).toBe(401);
    expect((await team.request.post("/api/voice", { data: {} })).status()).toBe(401);
    await recruiter.bringToFront();
    await recruiter.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(recruiter.getByRole("heading", { name: "No access" })).toBeVisible();
    const latest = await snapshot();
    expect(records(latest, "Team access").find((row) => row.email === member)?.revokedAt).toBeTruthy();
    expect(records(latest, "Candidates").find((row) => row.id === saved.id)).toMatchObject({
      status: "Approved", internshipEnd: "2027-07-31", interviewFeedback: "Explained the test project clearly.",
      recruiterNotes: "Contact after the assessment.",
    });
    const history = records(latest, "Hiring decisions").filter((row) => row.candidateId === saved.id);
    expect(history.map((decision) => decision.status)).toEqual(["Shortlisted", "On hold", "Rejected", "Approved", "Rejected", "Approved"]);
    expect(history.every((decision) => decision.madeBy === member && decision.madeAt)).toBe(true);
    await signInThroughGoogle(denied, member);
    await expect(denied.getByRole("heading", { name: "No access" })).toBeVisible();
    await page.goto(candidate);
    await expect(page.getByRole("region", { name: "Hiring decision" })).toContainText(member);
  } finally {
    await Promise.all([team.close(), unverified.close()]);
  }
});
