import { expect, test, type BrowserContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { encode } from "next-auth/jwt";
import { PDFDocument, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { adminAddress, fixtureSecret, fixtureState, fixtureUrl, teamAddress } from "../playwright.config";
import { emptyCandidate } from "../lib/schemas/candidate";
import { matchCandidates } from "../lib/matching";
import { endFromDuration, localDate } from "../lib/dates";

async function signIn(context: BrowserContext, email: string, name: string) {
  const cookie = "authjs.session-token";
  const token = await encode({ token: { email, name, sub: email }, secret: fixtureSecret, salt: cookie });
  await context.addCookies([{ name: cookie, value: token, url: fixtureUrl, httpOnly: true, sameSite: "Lax" }]);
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

test("Google-only entry, allowlist, mobile layout and PWA manifest", async ({ page, context, request }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Find great interns. Faster." })).toBeVisible();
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
  await page.getByRole("link", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upload resumes" })).toBeVisible();

  const names = ["Nur Aisyah.pdf", "Wei Lin Tan.docx", "Arjun Raman scan.pdf"];
  await page.getByLabel("Resume files").setInputFiles([
    { name: names[0], mimeType: "application/pdf",
      buffer: await pdf("Nur Aisyah | nur@example.test | +60 12 000 0101 | University of Malaya | Analytics Intern | Python", true) },
    { name: names[1], mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await docx("Wei Lin Tan, wei@example.test, Product Design, Figma and Research at Universiti Sains Malaysia") },
    { name: names[2], mimeType: "application/pdf", buffer: await pdf("") },
  ]);
  const cards = names.map((name) => page.getByRole("listitem").filter({ hasText: name }));
  await expect(cards[0].getByText("Done · ready for review")).toBeVisible();
  await expect(cards[1].getByText("Done · ready for review")).toBeVisible();
  await expect(cards[2].getByText("Failed", { exact: true })).toBeVisible();
  expect(records(await snapshot(), "Candidates").find((row) => row.resumeName === names[2])?.status).toBe("Needs review");
  await cards[2].getByRole("button", { name: "Retry", exact: true }).click();
  await expect(cards[2].getByText("Done · ready for review")).toBeVisible();
  for (const [index, card] of cards.entries()) {
    await card.getByRole("button", { name: "Review", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Review resume" });
    await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue(["Nur Aisyah", "Wei Lin Tan", "Arjun Raman"][index]);
    if (index === 1) await dialog.getByLabel("University").fill("Universiti Sains Malaysia");
    await dialog.getByRole("button", { name: "Save candidate" }).click();
    await expect(card.getByRole("link", { name: "View candidate" })).toBeVisible();
  }

  const before = await snapshot();
  expect(records(before, "Candidates")).toHaveLength(3);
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
  const stop = page.getByRole("button", { name: "Stop recording" });
  await expect(stop).toBeVisible();
  await page.waitForTimeout(900);
  await stop.click();
  const shortlist = page.getByRole("dialog", { name: "Review shortlist" });
  await expect(shortlist.getByLabel("Name", { exact: true })).toHaveValue("Nur Aisyah");
  await expect(shortlist.getByLabel("Email", { exact: true })).toHaveValue("nur@example.test");
  await expect(shortlist.getByLabel(/^Position/)).toHaveValue("Data Science Intern");
  await expect(shortlist.getByLabel(/^Internship start/)).toHaveValue("2027-01-12");
  await expect(shortlist.getByLabel(/^Internship end/)).toHaveValue("2027-07-11");
  await expect(shortlist.getByLabel(/^Recruiter notes/)).toHaveValue("strong Python and Power BI");
  await expect(shortlist.getByLabel("Resume summary")).toHaveValue(/Power BI/);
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
    await expect(mobile.getByRole("dialog", { name: "Voice shortlist" }).getByRole("alert"))
      .toContainText("Microphone access was denied");
    await mobile.getByLabel("Your note").fill("New person is available to interview.");
    await mobile.getByRole("button", { name: "Read note" }).click();
    await expect(mobile.getByText("No match for New person.")).toBeVisible();
    await mobile.getByRole("button", { name: "Create candidate", exact: true }).click();
    await expect(mobile.getByLabel("Name", { exact: true })).toHaveValue("New person");
    await mobile.getByRole("button", { name: "Shortlist", exact: true }).click();
    await expect(mobile.getByRole("heading", { name: "New person" })).toBeVisible();
    await mobile.screenshot({ path: "test-results/candidate-mobile.png", fullPage: true });
  } finally { await team.close(); }

  await page.getByRole("link", { name: "Upload", exact: true }).click();
  await page.getByLabel("Resume files").setInputFiles({
    name: "Nur revised.pdf", mimeType: "application/pdf",
    buffer: await pdf("Nur Aisyah | nur@example.test | University of Malaya | Analytics Intern | Python"),
  });
  const duplicateCard = page.getByRole("listitem").filter({ hasText: "Nur revised.pdf" });
  await duplicateCard.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Save candidate" }).click();
  await expect(page.getByRole("dialog", { name: "Duplicate candidate" })).toBeVisible();
  await page.getByRole("button", { name: "Update existing" }).click();
  await duplicateCard.getByRole("link", { name: "View candidate" }).click();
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
