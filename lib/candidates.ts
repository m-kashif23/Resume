import { randomUUID } from "node:crypto";
import type { drive_v3 } from "googleapis/build/src/apis/drive";
import type { z } from "zod";
import { AppError } from "./errors";
import { driveLink, ensureDriveFile, FOLDER, getDriveFile, moveDriveFile, renameDriveFile, streamDriveFile, trashDriveFile } from "./google/drive";
import { candidateRows, clearCandidate, decisionRows, ensureWorkspace, noteRows, writeCandidate, type CandidateRow } from "./google/index-sheet";
import { completedUpload, openTicket } from "./google/uploads";
import { matchCandidates, normalized } from "./matching";
import { parseResume } from "./openai/resume";
import { contactFromResume } from "./resume-corrections";
import { extractVoice, transcribeVoice } from "./openai/voice";
import {
  candidateMatch, emptyCandidate, type Candidate, type Decision, type HiringDecision, type VoiceNote,
  type candidateFields, type saveResumeSchema, type shortlistSchema, type voiceInputSchema,
} from "./schemas/candidate";
import type { ApplicationFields } from "./schemas/application";
import { DOCX, type ResumeUpload } from "./schemas/uploads";

const parsing = new Set<string>();

async function candidateRow(id: string): Promise<CandidateRow> {
  const entry = (await candidateRows()).find(({ value }) => value.id === id);
  if (!entry) throw new AppError(404, "Candidate not found.");
  return entry;
}

export async function listCandidates() {
  return (await candidateRows()).map(({ value }) => value)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function candidateDetails(id: string) {
  const [entry, historical] = await Promise.all([candidateRow(id), noteRows(id)]);
  const notes = historical.map(({ value }) => value);
  const knownFiles = new Set(notes.map((note) => note.fileId));
  for (const fileId of entry.value.voiceFileIds) {
    if (knownFiles.has(fileId)) continue;
    notes.push({
      id: fileId, candidateId: id, fileId, filename: "Voice recording", mime: "",
      transcript: entry.value.voiceTranscript, createdBy: entry.value.shortlistedBy, createdAt: entry.value.updatedAt,
    });
  }
  return { candidate: entry.value, notes: notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
}

export async function registerApplication(payload: ResumeUpload, file: drive_v3.Schema$File, fields: ApplicationFields) {
  if (!file.id) throw new AppError(503, "Drive did not return the resume ID.");
  const fileId = file.id;
  const findApplication = async () => (await candidateRows()).find(({ value }) => value.applicationSubmittedAt &&
    (value.id === payload.id || value.resumeFileId === fileId));
  if (await findApplication()) return;

  if (payload.mime === DOCX) {
    const { default: JSZip } = await import("jszip");
    const source = await streamDriveFile(fileId);
    const contents = await source.arrayBuffer();
    const document = await JSZip.loadAsync(contents).catch(() => null);
    if (!document?.file("[Content_Types].xml") || !document.file("word/document.xml")) {
      await trashDriveFile(fileId).catch(() => undefined);
      throw new AppError(415, "This file is not a readable DOCX resume. Choose a Word document or PDF.");
    }
  }

  const candidate = emptyCandidate(payload.id, "");
  try {
    await writeCandidate({
      ...candidate, ...fields, applicationSubmittedAt: candidate.createdAt, status: "Needs review", parseState: "Pending",
      resumeFileId: fileId, resumeLink: driveLink(fileId), resumeName: payload.name, resumeMime: payload.mime,
    }, { applicationReceipt: true });
  } catch (error) {
    if (!(await findApplication())) throw error;
  }
}

/** Reads a candidate's stored resume again without saving, so a recruiter can correct details that were filled in wrongly. */
export async function resumeDetails(id: string) {
  const { value: candidate } = await candidateRow(id);
  if (!candidate.resumeFileId) throw new AppError(404, "This candidate has no resume to read.");
  if (parsing.has(id) || parsing.size >= 3) throw new AppError(429, "Resume reading is busy. Retry in a moment.");
  parsing.add(id);
  try {
    const file = await streamDriveFile(candidate.resumeFileId);
    return await parseResume(Buffer.from(await file.arrayBuffer()), candidate.resumeMime, candidate.resumeName);
  } finally {
    parsing.delete(id);
  }
}

export async function readResume(id: string) {
  const entry = await candidateRow(id);
  const candidate = entry.value;
  if (candidate.status !== "Needs review" || !candidate.resumeFileId || candidate.parseState === "Parsed") return candidate;
  if (parsing.has(id) || parsing.size >= 3) throw new AppError(429, "Resume reading is busy. Retry in a moment.");
  parsing.add(id);
  try {
    let updated: Candidate;
    try {
      const file = await streamDriveFile(candidate.resumeFileId);
      const fields = await parseResume(Buffer.from(await file.arrayBuffer()), candidate.resumeMime, candidate.resumeName);
      // Applicants sometimes mistype their contact details on the form, so the name, email and phone found in
      // the resume replace them. The applied-for position stays as submitted.
      const submitted = candidate.applicationSubmittedAt
        ? { ...contactFromResume(candidate, fields), positionApplying: candidate.positionApplying }
        : {};
      updated = { ...candidate, ...fields, ...submitted, parseState: "Parsed", parseError: "", updatedAt: nextRevision(candidate.updatedAt) };
    } catch (error) {
      updated = {
        ...candidate, parseState: "Failed", updatedAt: nextRevision(candidate.updatedAt),
        parseError: error instanceof AppError ? error.message :
          "Automatic reading failed. The resume is saved in Drive. Retry or enter its details manually.",
      };
    }
    const latest = await candidateRow(id);
    if (latest.value.updatedAt !== candidate.updatedAt) return latest.value;
    try { return await writeCandidate(updated, { previous: latest }); }
    catch (error) {
      if (error instanceof AppError && error.status === 409) return (await candidateRow(id)).value;
      throw error;
    }
  } finally {
    parsing.delete(id);
  }
}

function folderName(candidate: Pick<Candidate, "candidateName" | "positionApplying">) {
  return (candidate.candidateName + " - " + (candidate.positionApplying || "Position unspecified"))
    .replace(/[\\/\u0000-\u001f]/g, " ").trim();
}

async function candidateFolder(candidate: Candidate) {
  const name = folderName(candidate);
  if (candidate.driveFolderId) {
    await renameDriveFile(candidate.driveFolderId, name);
    return candidate.driveFolderId;
  }
  const { resumesId } = await ensureWorkspace();
  return ensureDriveFile(name, FOLDER, resumesId, candidate.id);
}

function nextRevision(previous?: string) {
  return new Date(Math.max(Date.now(), (Date.parse(previous ?? "") || 0) + 1)).toISOString();
}

function recordedDecision(previous: Candidate | undefined, updated: Candidate, email: string, id: string = randomUUID()): HiringDecision {
  return {
    id, candidateId: updated.id, previousStatus: previous?.status ?? "", status: updated.status,
    madeBy: email, madeAt: updated.updatedAt,
  };
}

export async function saveResume(id: string, input: z.infer<typeof saveResumeSchema>, email: string) {
  const rows = await candidateRows();
  const draft = rows.find(({ value }) => value.id === id);
  const targetId = input.decision?.action === "update" ? input.decision.candidateId : null;
  if (!draft) {
    const previous = targetId ? rows.find(({ value }) => value.id === targetId) : undefined;
    if (previous) return previous.value;
    throw new AppError(404, "This resume draft is no longer available.");
  }
  if (draft.value.status !== "Needs review") return draft.value;
  if (parsing.has(id)) throw new AppError(409, "Wait for this resume to finish reading before saving.");
  const duplicates = rows.filter(({ value }) => value.id !== id && value.status !== "Needs review" &&
    (input.fields.email ? value.email.toLowerCase() === input.fields.email.toLowerCase()
      : normalized(value.candidateName) === normalized(input.fields.candidateName)));
  if (duplicates.length && !input.decision) {
    throw new AppError(409, "A candidate with these details already exists.", duplicates.map(({ value }) => candidateMatch(value)));
  }
  const target = targetId ? duplicates.find(({ value }) => value.id === targetId) : undefined;
  if (targetId && !target) throw new AppError(409, "The matching candidate changed. Reload the review and try again.");
  const original = target ?? draft;
  const application = draft.value.applicationSubmittedAt ? {
    applicationSubmittedAt: draft.value.applicationSubmittedAt,
    internshipStart: draft.value.internshipStart,
    internshipEnd: draft.value.internshipEnd,
  } : {};
  const candidate: Candidate = {
    ...original.value, ...input.fields, ...application,
    status: target ? target.value.status : "New",
    resumeFileId: draft.value.resumeFileId, resumeLink: draft.value.resumeLink, resumeName: draft.value.resumeName,
    resumeMime: draft.value.resumeMime, parseState: "", parseError: "", updatedAt: nextRevision(original.value.updatedAt),
  };
  candidate.driveFolderId = await candidateFolder(candidate);
  await moveDriveFile(candidate.resumeFileId, candidate.driveFolderId);
  return writeCandidate(candidate, { previous: original, clearDraft: target ? draft : undefined,
    decision: target ? undefined : recordedDecision(draft.value, candidate, email) });
}

export async function editCandidate(id: string, input: z.infer<typeof candidateFields>, email: string) {
  const entry = await candidateRow(id);
  if (entry.value.status === "Needs review") throw new AppError(409, "Save the resume review first.");
  const { expectedUpdatedAt, ...fields } = input;
  if (entry.value.updatedAt !== expectedUpdatedAt) throw new AppError(409, "This candidate was updated. Reload before editing.");
  const candidate = {
    ...entry.value, ...fields, interviewFeedback: fields.interviewFeedback ?? entry.value.interviewFeedback,
    updatedAt: nextRevision(entry.value.updatedAt),
    shortlistedBy: fields.status === "Shortlisted" && entry.value.status !== "Shortlisted" ? email : entry.value.shortlistedBy,
  };
  if (candidate.driveFolderId && folderName(candidate) !== folderName(entry.value)) {
    await renameDriveFile(candidate.driveFolderId, folderName(candidate));
  }
  return writeCandidate(candidate, { previous: entry, decision: fields.status !== entry.value.status
    ? recordedDecision(entry.value, candidate, email) : undefined });
}

export async function decideCandidate(id: string, status: Decision, expectedUpdatedAt: string, email: string) {
  const entry = await candidateRow(id);
  const previous = entry.value;
  if (previous.updatedAt !== expectedUpdatedAt) throw new AppError(409, "This candidate was updated. Refresh before recording a decision.");
  if (previous.status === status) return previous;
  const candidate = {
    ...previous, status, updatedAt: nextRevision(previous.updatedAt),
    shortlistedBy: status === "Shortlisted" ? email : previous.shortlistedBy,
  };
  if (previous.status === "Needs review" && candidate.resumeFileId) {
    if (parsing.has(id)) throw new AppError(409, "Wait for the résumé to finish reading before saving a decision.");
    candidate.driveFolderId = await candidateFolder(candidate);
    await moveDriveFile(candidate.resumeFileId, candidate.driveFolderId);
    candidate.parseState = "";
    candidate.parseError = "";
  }
  return writeCandidate(candidate, { previous: entry, decision: recordedDecision(previous, candidate, email) });
}

export async function processVoice(input: z.infer<typeof voiceInputSchema>, email: string) {
  const pinned = input.candidateId ? candidateMatch((await candidateRow(input.candidateId)).value) : null;
  let transcript: string;
  if (input.source.kind === "typed") {
    transcript = input.source.text;
  } else {
    const ticket = openTicket(input.source.ticket, email);
    if (ticket.payload.kind !== "voice") throw new AppError(400, "Choose an audio recording.");
    const file = await completedUpload(ticket);
    const media = await streamDriveFile(ticket.fileId);
    transcript = await transcribeVoice(Buffer.from(await media.arrayBuffer()), file.name ?? "recording.webm", ticket.payload.mime);
  }
  const fields = await extractVoice(transcript);
  const matches = pinned ? { selected: pinned, choices: [pinned] } :
    matchCandidates(fields.candidateName, fields.positionApplying, await listCandidates());
  return { transcript, fields, ...matches };
}

export async function saveShortlist(input: z.infer<typeof shortlistSchema>, email: string) {
  const notes = await noteRows();
  const alreadySaved = notes.find(({ value }) => value.id === input.noteId);
  if (alreadySaved) return (await candidateRow(alreadySaved.value.candidateId)).value;

  const entry = input.candidateId ? await candidateRow(input.candidateId) : null;
  if (entry && input.expectedUpdatedAt !== entry.value.updatedAt) {
    throw new AppError(409, "This candidate changed while you reviewed the note. Reopen the candidate and try again.");
  }
  let media: drive_v3.Schema$File | undefined;
  if (input.ticket) {
    const ticket = openTicket(input.ticket, email);
    if (ticket.payload.kind !== "voice") throw new AppError(400, "Choose an audio recording.");
    if (notes.some(({ value }) => value.fileId === ticket.fileId)) {
      throw new AppError(409, "This recording is already attached to a candidate.");
    }
    media = await completedUpload(ticket);
  }
  const previous = entry?.value ?? emptyCandidate(input.noteId, email);
  const now = nextRevision(previous.updatedAt);
  const note: VoiceNote = {
    id: input.noteId, candidateId: previous.id, fileId: media?.id ?? "", filename: media?.name ?? "",
    mime: media?.mimeType ?? "", transcript: input.transcript, createdAt: now, createdBy: email,
  };
  const candidate: Candidate = {
    ...previous, ...input.fields, status: input.decision,
    shortlistedBy: input.decision === "Shortlisted" ? email : previous.shortlistedBy, voiceTranscript: input.transcript,
    parseState: "", parseError: "", updatedAt: now,
    voiceFileIds: note.fileId ? [...new Set([...previous.voiceFileIds, note.fileId])] : previous.voiceFileIds,
  };
  candidate.driveFolderId = await candidateFolder(candidate);
  if (candidate.resumeFileId && previous.status === "Needs review") {
    await moveDriveFile(candidate.resumeFileId, candidate.driveFolderId);
  }
  if (note.fileId) {
    const voiceFolder = await ensureDriveFile("voice-notes", FOLDER, candidate.driveFolderId);
    await moveDriveFile(note.fileId, voiceFolder);
  }
  try {
    return await writeCandidate(candidate, { previous: entry ?? undefined, note,
      decision: recordedDecision(entry?.value, candidate, email, note.id) });
  } catch (error) {
    const saved = (await noteRows()).find(({ value }) => value.id === input.noteId);
    if (saved) return (await candidateRow(saved.value.candidateId)).value;
    throw error;
  }
}

export async function deleteCandidate(id: string) {
  const entry = await candidateRow(id);
  const [notes, decisions] = await Promise.all([noteRows(id), decisionRows(id)]);
  const candidate = entry.value;
  const driveIds = new Set([candidate.resumeFileId, ...candidate.voiceFileIds, ...notes.map(({ value }) => value.fileId)]);
  driveIds.delete("");
  // Trash the indexed media explicitly so drafts and older rows are handled as well.
  await Promise.all([...driveIds].map(trashDriveFile));
  if (candidate.driveFolderId) await trashDriveFile(candidate.driveFolderId);
  await clearCandidate(entry, notes, decisions);
}

export async function candidateMedia(id: string, fileId: string, range: string | null, download: boolean) {
  const { candidate, notes } = await candidateDetails(id);
  const resume = candidate.resumeFileId === fileId;
  const note = notes.find((item) => item.fileId === fileId);
  if (!resume && !note) throw new AppError(404, "This file is not attached to the candidate.");
  const metadata = await getDriveFile(fileId);
  if (!metadata) throw new AppError(404, "This file is no longer available.");
  const mime = metadata.mimeType || "application/octet-stream";
  const originalName = metadata.name || (resume ? candidate.resumeName : note?.filename) || "rizurf-file";
  const inline = !download && ["application/pdf", "audio/webm", "audio/mp4"].includes(mime);
  const upstream = await streamDriveFile(fileId, range);
  const headers = new Headers({
    "content-type": mime, "cache-control": "private, no-store", "accept-ranges": "bytes",
    "content-disposition": (inline ? "inline" : "attachment") + "; filename*=UTF-8''" +
      encodeURIComponent(originalName).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16)),
  });
  for (const name of ["content-length", "content-range"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
