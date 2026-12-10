import { createHash, randomInt } from "node:crypto";
import type { sheets_v4 } from "googleapis/build/src/apis/sheets";
import { AppError } from "@/lib/errors";
import { dateSchema, emptyCandidate, statusSchema, type Candidate, type HiringDecision, type VoiceNote } from "@/lib/schemas/candidate";
import { teamEmail, type TeamAccess } from "@/lib/schemas/team";
import { googleAdmin } from "./client";
import { ensureDriveFile, FOLDER, SPREADSHEET } from "./drive";

const candidateHeaders = [
  "id", "candidateName", "email", "phone", "positionApplying", "university", "degree", "skills", "resumeSummary",
  "status", "internshipStart", "internshipEnd", "recruiterNotes", "voiceTranscript", "resumeFileId", "resumeLink",
  "voiceFileIds", "uploadedBy", "shortlistedBy", "createdAt", "updatedAt", "resumeName", "resumeMime",
  "driveFolderId", "parseState", "parseError", "applicationSubmittedAt", "interviewFeedback",
] as const satisfies readonly (keyof Candidate)[];
const noteHeaders = [
  "id", "candidateId", "fileId", "filename", "mime", "transcript", "createdBy", "createdAt",
] as const satisfies readonly (keyof VoiceNote)[];
const accessHeaders = ["email", "grantedBy", "grantedAt", "revokedAt"] as const satisfies readonly (keyof TeamAccess)[];
const decisionHeaders = ["id", "candidateId", "previousStatus", "status", "madeBy", "madeAt"] as const satisfies readonly (keyof HiringDecision)[];

type Tab = { title: string; id: number; columns: string[] };
type Workspace = {
  rootId: string; resumesId: string; intakeId: string; spreadsheetId: string;
  candidates: Tab; notes: Tab; access: Tab; decisions: Tab;
};
export type CandidateRow = { row: number; value: Candidate };
export type NoteRow = { row: number; value: VoiceNote };
type AccessRow = { row: number; value: TeamAccess };
type DecisionRow = { row: number; value: HiringDecision };
let ready: Promise<Workspace> | undefined;

function stringRow(values: string[]) {
  return { values: values.map((stringValue) => ({ userEnteredValue: { stringValue } })) };
}

function sheetName(title: string) {
  return "'" + title.replaceAll("'", "''") + "'";
}

async function ensureTab(
  spreadsheetId: string, existing: sheets_v4.Schema$Sheet[], title: string, expected: readonly string[],
  initialRows: string[][] = [],
): Promise<Tab> {
  const sheets = googleAdmin().sheets.spreadsheets;
  const found = existing.find((tab) => tab.properties?.title === title)?.properties;
  if (!found) {
    const id = randomInt(1, 2 ** 31 - 1);
    try {
      await sheets.batchUpdate({ spreadsheetId, requestBody: { requests: [
        { addSheet: { properties: { sheetId: id, title,
          gridProperties: { frozenRowCount: 1, columnCount: Math.max(32, expected.length) } } } },
        { updateCells: {
          start: { sheetId: id, rowIndex: 0, columnIndex: 0 },
          rows: [[...expected], ...initialRows].map(stringRow), fields: "userEnteredValue",
        } },
      ] } });
      return { title, id, columns: [...expected] };
    } catch (error) {
      const { data } = await sheets.get({ spreadsheetId, fields: "sheets(properties(sheetId,title,gridProperties(columnCount)))" });
      if (!data.sheets?.some((tab) => tab.properties?.title === title)) throw error;
      return ensureTab(spreadsheetId, data.sheets, title, expected, initialRows);
    }
  }
  const id = found.sheetId;
  if (id == null) throw new AppError(503, "The index tab could not be initialized. Please retry.");
  const current = (await sheets.values.get({ spreadsheetId, range: sheetName(title) + "!1:1" })).data.values?.[0] ?? [];
  const columns = current.map((item) => String(item ?? ""));
  const missing = expected.filter((header) => !columns.includes(header));
  if (!missing.length) return { title, id, columns };
  columns.push(...missing);
  const requests: sheets_v4.Schema$Request[] = [];
  if ((found.gridProperties?.columnCount ?? 0) < columns.length) {
    requests.push({ updateSheetProperties: {
      properties: { sheetId: id, gridProperties: { columnCount: columns.length } },
      fields: "gridProperties.columnCount",
    } });
  }
  requests.push({ updateCells: {
    start: { sheetId: id, rowIndex: 0, columnIndex: 0 },
    rows: [stringRow(columns)], fields: "userEnteredValue",
  } });
  await sheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return { title, id, columns };
}

async function initialize(): Promise<Workspace> {
  const rootName = process.env.DRIVE_ROOT_FOLDER_NAME?.trim() || "Rizurf Hiring";
  const rootId = await ensureDriveFile(rootName, FOLDER, "root");
  const [resumesId, intakeId, spreadsheetId] = await Promise.all([
    ensureDriveFile("Resumes", FOLDER, rootId),
    ensureDriveFile("Intake", FOLDER, rootId),
    ensureDriveFile("Rizurf Hiring Index", SPREADSHEET, rootId),
  ]);
  const { data } = await googleAdmin().sheets.spreadsheets.get({
    spreadsheetId, fields: "sheets(properties(sheetId,title,gridProperties(columnCount)))",
  });
  const existing = data.sheets ?? [];
  const candidates = await ensureTab(spreadsheetId, existing, "Candidates", candidateHeaders);
  const notes = await ensureTab(spreadsheetId, existing, "Voice notes", noteHeaders);
  const owner = process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
  const now = new Date().toISOString();
  const legacyEmails = new Set((process.env.ALLOWED_EMAILS ?? "").split(/[,;\s]+/).flatMap((email) => {
    const parsed = teamEmail.safeParse(email);
    return parsed.success && parsed.data !== owner ? [parsed.data] : [];
  }));
  const access = await ensureTab(spreadsheetId, existing, "Team access", accessHeaders,
    [...legacyEmails].map((email) => [email, owner, now, ""]));
  const decisions = await ensureTab(spreadsheetId, existing, "Hiring decisions", decisionHeaders);
  if (!existing.some((tab) => tab.properties?.title === "Candidates") && existing.length === 1 &&
      existing[0].properties?.title === "Sheet1" && existing[0].properties?.sheetId != null) {
    const blank = await googleAdmin().sheets.spreadsheets.values.get({ spreadsheetId, range: "'Sheet1'" });
    if (!blank.data.values?.length) {
      await googleAdmin().sheets.spreadsheets.batchUpdate({
        spreadsheetId, requestBody: { requests: [{ deleteSheet: { sheetId: existing[0].properties.sheetId } }] },
      });
    }
  }
  return { rootId, resumesId, intakeId, spreadsheetId, candidates, notes, access, decisions };
}

export function ensureWorkspace() {
  return ready ??= initialize().catch((error) => {
    ready = undefined;
    throw error;
  });
}

async function tabRows(tab: Tab, key = "id") {
  const { spreadsheetId } = await ensureWorkspace();
  const { data } = await googleAdmin().sheets.spreadsheets.values.get({
    spreadsheetId, range: sheetName(tab.title), valueRenderOption: "UNFORMATTED_VALUE",
  });
  return (data.values ?? []).slice(1).map((cells, index) => ({
    row: index + 1,
    data: Object.fromEntries(tab.columns.map((column, i) => [column, String(cells[i] ?? "")])),
  })).filter(({ data }) => data[key]);
}

function voiceIds(value: string) {
  if (!value) return [];
  try {
    const ids: unknown = JSON.parse(value);
    if (Array.isArray(ids)) return ids.filter((id): id is string => typeof id === "string");
  } catch { /* Older rows may have a comma-separated list. */ }
  return value.split(",").map((id) => id.trim()).filter(Boolean);
}

function dateCell(value?: string) {
  if (!value) return "";
  const iso = dateSchema.safeParse(value.slice(0, 10));
  if (iso.success) return iso.data;
  if (/^\d{5}$/.test(value)) return new Date(Date.UTC(1899, 11, 30) + Number(value) * 86_400_000).toISOString().slice(0, 10);
  return "";
}

export async function candidateRows(): Promise<CandidateRow[]> {
  const { candidates } = await ensureWorkspace();
  return (await tabRows(candidates)).map(({ row, data }) => {
    const status = statusSchema.safeParse(data.status);
    const state = data.parseState;
    const value: Candidate = {
      ...emptyCandidate(data.id, data.uploadedBy ?? ""),
      ...data,
      status: status.success ? status.data : "New",
      skills: (data.skills ?? "").split(",").map((skill) => skill.trim()).filter(Boolean),
      voiceFileIds: voiceIds(data.voiceFileIds),
      internshipStart: dateCell(data.internshipStart),
      internshipEnd: dateCell(data.internshipEnd),
      parseState: state === "Parsed" || state === "Failed" || state === "Pending" ? state : "",
    };
    return { row, value };
  });
}

export async function noteRows(candidateId?: string): Promise<NoteRow[]> {
  const { notes } = await ensureWorkspace();
  return (await tabRows(notes)).filter(({ data }) => !candidateId || data.candidateId === candidateId)
    .map(({ row, data }) => ({ row, value: data as VoiceNote }));
}

export async function decisionRows(candidateId: string): Promise<DecisionRow[]> {
  const { decisions } = await ensureWorkspace();
  return (await tabRows(decisions)).filter(({ data }) => data.candidateId === candidateId)
    .map(({ row, data }) => ({ row, value: data as HiringDecision }));
}

export async function teamRows(): Promise<AccessRow[]> {
  const { access } = await ensureWorkspace();
  return (await tabRows(access, "email")).flatMap(({ row, data }) => {
    const email = teamEmail.safeParse(data.email);
    return email.success ? [{ row, value: { ...data as TeamAccess, email: email.data } }] : [];
  });
}

type SheetRecord = Candidate | VoiceNote | HiringDecision | TeamAccess;

function cells(tab: Tab, record: SheetRecord) {
  return stringRow(tab.columns.map((key) => {
    if ("skills" in record) {
      if (key === "skills") return record.skills.join(", ");
      if (key === "voiceFileIds") return JSON.stringify(record.voiceFileIds);
    }
    return String((record as Record<string, unknown>)[key] ?? "");
  }));
}

function writeRow(tab: Tab, record: SheetRecord, row?: number): sheets_v4.Schema$Request {
  const rows = [cells(tab, record)];
  if (row == null) return { appendCells: { sheetId: tab.id, rows, fields: "userEnteredValue" } };
  return { updateCells: {
    start: { sheetId: tab.id, rowIndex: row, columnIndex: 0 }, rows, fields: "userEnteredValue",
  } };
}

function clearRow(tab: Tab, row: number): sheets_v4.Schema$Request {
  return { updateCells: {
    range: { sheetId: tab.id, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: 0, endColumnIndex: tab.columns.length },
    rows: [], fields: "userEnteredValue",
  } };
}

function uniqueReceipt(tab: Tab, name: string): sheets_v4.Schema$Request {
  return { addNamedRange: { namedRange: {
    name, range: { sheetId: tab.id, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
  } } };
}

export async function writeTeamAccess(member: TeamAccess, row?: number) {
  const { spreadsheetId, access } = await ensureWorkspace();
  const requests = [writeRow(access, member, row)];
  if (row == null) {
    const key = createHash("sha256").update(member.email).digest("hex");
    requests.unshift(uniqueReceipt(access, "Team_" + key));
  }
  await googleAdmin().sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
}

export async function writeCandidate(candidate: Candidate, options: {
  previous?: CandidateRow; clearDraft?: CandidateRow; note?: VoiceNote; decision?: HiringDecision; applicationReceipt?: boolean;
} = {}) {
  const { spreadsheetId, candidates, notes, decisions } = await ensureWorkspace();
  const originals = [options.previous, options.clearDraft].filter((entry): entry is CandidateRow => Boolean(entry));
  // Each saved revision can be replaced only once, even across server instances.
  const requests = originals.map(({ value }) => {
    const key = createHash("sha256").update(value.id + ":" + value.updatedAt).digest("hex");
    return uniqueReceipt(candidates, "Revision_" + key);
  });
  requests.push(writeRow(candidates, candidate, options.previous?.row));
  if (options.applicationReceipt) {
    // Sheets enforces unique range names and commits the receipt and row atomically.
    requests.unshift(uniqueReceipt(candidates, "Application_" + candidate.id.replaceAll("-", "")));
  }
  if (options.clearDraft) requests.push(clearRow(candidates, options.clearDraft.row));
  if (options.note) {
    requests.push(uniqueReceipt(notes, "Voice_" + options.note.id.replaceAll("-", "")), writeRow(notes, options.note));
  }
  if (options.decision) requests.push(writeRow(decisions, options.decision));
  try {
    await googleAdmin().sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  } catch (error) {
    if (originals.length) {
      const current = await candidateRows();
      if (originals.some(({ value }) => !current.some(({ value: latest }) =>
        latest.id === value.id && latest.updatedAt === value.updatedAt))) {
        throw new AppError(409, "This candidate was updated. Refresh and try again.");
      }
    }
    throw error;
  }
  return candidate;
}

export async function clearCandidate(row: CandidateRow, noteEntries: NoteRow[], decisionEntries: DecisionRow[]) {
  const { spreadsheetId, candidates, notes, decisions } = await ensureWorkspace();
  const requests = [clearRow(candidates, row.row), ...noteEntries.map((entry) => clearRow(notes, entry.row)),
    ...decisionEntries.map((entry) => clearRow(decisions, entry.row))];
  await googleAdmin().sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
}
