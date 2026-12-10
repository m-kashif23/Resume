import type { sheets_v4 } from "googleapis/build/src/apis/sheets";
import { AppError } from "@/lib/errors";
import { dateSchema, emptyCandidate, statusSchema, type Candidate, type VoiceNote } from "@/lib/schemas/candidate";
import { googleAdmin } from "./client";
import { ensureDriveFile, FOLDER, SPREADSHEET } from "./drive";

const candidateHeaders = [
  "id", "candidateName", "email", "phone", "positionApplying", "university", "degree", "skills", "resumeSummary",
  "status", "internshipStart", "internshipEnd", "recruiterNotes", "voiceTranscript", "resumeFileId", "resumeLink",
  "voiceFileIds", "uploadedBy", "shortlistedBy", "createdAt", "updatedAt", "resumeName", "resumeMime",
  "driveFolderId", "parseState", "parseError", "applicationSubmittedAt",
] as const satisfies readonly (keyof Candidate)[];
const noteHeaders = [
  "id", "candidateId", "fileId", "filename", "mime", "transcript", "createdBy", "createdAt",
] as const satisfies readonly (keyof VoiceNote)[];

type Tab = { title: string; id: number; columns: string[] };
type Workspace = { rootId: string; resumesId: string; intakeId: string; spreadsheetId: string; candidates: Tab; notes: Tab };
export type CandidateRow = { row: number; value: Candidate };
export type NoteRow = { row: number; value: VoiceNote };
let ready: Promise<Workspace> | undefined;

function stringRow(values: string[]) {
  return { values: values.map((stringValue) => ({ userEnteredValue: { stringValue } })) };
}

function sheetName(title: string) {
  return "'" + title.replaceAll("'", "''") + "'";
}

async function ensureTab(
  spreadsheetId: string, existing: sheets_v4.Schema$Sheet[], title: string, expected: readonly string[],
): Promise<Tab> {
  const sheets = googleAdmin().sheets.spreadsheets;
  const found = existing.find((tab) => tab.properties?.title === title)?.properties;
  let id = found?.sheetId;
  const current = found ? (await sheets.values.get({ spreadsheetId, range: sheetName(title) + "!1:1" })).data.values?.[0] : [];
  const columns = (current ?? []).map((item) => String(item ?? ""));
  const missing = expected.filter((header) => !columns.includes(header));
  if (found && !missing.length && id != null) return { title, id, columns };
  columns.push(...missing);
  if (id == null) {
    const response = await sheets.batchUpdate({
      spreadsheetId, requestBody: { requests: [{ addSheet: {
        properties: { title, gridProperties: { frozenRowCount: 1, columnCount: Math.max(32, columns.length) } },
      } }] },
    });
    id = response.data.replies?.[0]?.addSheet?.properties?.sheetId;
  }
  if (id == null) throw new AppError(503, "The index tab could not be initialized. Please retry.");
  const requests: sheets_v4.Schema$Request[] = [];
  if (found && (found.gridProperties?.columnCount ?? 0) < columns.length) {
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
  if (!existing.some((tab) => tab.properties?.title === "Candidates") && existing.length === 1 &&
      existing[0].properties?.title === "Sheet1" && existing[0].properties?.sheetId != null) {
    const blank = await googleAdmin().sheets.spreadsheets.values.get({ spreadsheetId, range: "'Sheet1'" });
    if (!blank.data.values?.length) {
      await googleAdmin().sheets.spreadsheets.batchUpdate({
        spreadsheetId, requestBody: { requests: [{ deleteSheet: { sheetId: existing[0].properties.sheetId } }] },
      });
    }
  }
  return { rootId, resumesId, intakeId, spreadsheetId, candidates, notes };
}

export function ensureWorkspace() {
  return ready ??= initialize().catch((error) => {
    ready = undefined;
    throw error;
  });
}

async function tabRows(tab: Tab) {
  const { spreadsheetId } = await ensureWorkspace();
  const { data } = await googleAdmin().sheets.spreadsheets.values.get({
    spreadsheetId, range: sheetName(tab.title), valueRenderOption: "UNFORMATTED_VALUE",
  });
  return (data.values ?? []).slice(1).map((cells, index) => ({
    row: index + 1,
    data: Object.fromEntries(tab.columns.map((column, i) => [column, String(cells[i] ?? "")])),
  })).filter(({ data }) => data.id);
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

function cells(tab: Tab, record: Candidate | VoiceNote) {
  return stringRow(tab.columns.map((key) => {
    if ("skills" in record) {
      if (key === "skills") return record.skills.join(", ");
      if (key === "voiceFileIds") return JSON.stringify(record.voiceFileIds);
    }
    return String((record as Record<string, unknown>)[key] ?? "");
  }));
}

function writeRow(tab: Tab, record: Candidate | VoiceNote, row?: number): sheets_v4.Schema$Request {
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

export async function writeCandidate(candidate: Candidate, options: {
  row?: number; clearDraft?: number; note?: VoiceNote; applicationReceipt?: boolean;
} = {}) {
  const { spreadsheetId, candidates, notes } = await ensureWorkspace();
  const requests = [writeRow(candidates, candidate, options.row)];
  if (options.applicationReceipt) {
    // Sheets enforces unique range names and commits the receipt and row atomically.
    requests.unshift({ addNamedRange: { namedRange: {
      name: "Application_" + candidate.id.replaceAll("-", ""),
      range: { sheetId: candidates.id, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
    } } });
  }
  if (options.clearDraft != null) requests.push(clearRow(candidates, options.clearDraft));
  if (options.note) requests.push(writeRow(notes, options.note));
  await googleAdmin().sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return candidate;
}

export async function clearCandidate(row: CandidateRow, noteEntries: NoteRow[]) {
  const { spreadsheetId, candidates, notes } = await ensureWorkspace();
  const requests = [clearRow(candidates, row.row), ...noteEntries.map((entry) => clearRow(notes, entry.row))];
  await googleAdmin().sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
}
