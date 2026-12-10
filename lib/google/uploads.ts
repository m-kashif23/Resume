import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { drive_v3 } from "googleapis/build/src/apis/drive";
import { z } from "zod";
import { filenameTime } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { applicationFields, type ApplicationFields } from "@/lib/schemas/application";
import { CHUNK_SIZE, fileSignatureMatches, resumeMime, uploadSchema, type ResumeUpload, type UploadRequest } from "@/lib/schemas/uploads";
import { driveFetch, googleAdmin } from "./client";
import { FILE_FIELDS, findDriveFile, getDriveFile } from "./drive";
import { ensureWorkspace } from "./index-sheet";

const tokenSchema = z.object({
  fileId: z.string().min(1), url: z.string(), email: z.email(),
  expires: z.number(), payload: uploadSchema, application: applicationFields.optional(),
});
type UploadTicket = z.infer<typeof tokenSchema>;

const invalidTicket = () => new AppError(400, "This upload session expired or is invalid. Start the upload again.");

function ticketKey() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new AppError(503, "The sign-in secret is missing.");
  return createHash("sha256").update("rizurf-drive-upload\0").update(secret).digest();
}

function seal(ticket: UploadTicket) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ticketKey(), nonce);
  const body = Buffer.concat([cipher.update(JSON.stringify(ticket), "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
}

function decodeTicket(value: string): UploadTicket {
  try {
    if (value.length > 6144) throw new Error("Invalid upload ticket");
    const bytes = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", ticketKey(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const data = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const ticket = tokenSchema.parse(JSON.parse(data.toString("utf8")));
    if (ticket.expires < Date.now()) throw new Error("Expired upload ticket");
    return ticket;
  } catch {
    throw invalidTicket();
  }
}

export function openTicket(value: string, email: string) {
  const ticket = decodeTicket(value);
  if (ticket.application || ticket.email !== email) throw invalidTicket();
  return ticket;
}

export function openApplicationTicket(value: string) {
  const { application, payload, ...ticket } = decodeTicket(value);
  if (!application || payload.kind !== "resume") throw invalidTicket();
  return { ...ticket, application, payload };
}

function uploadName(payload: UploadRequest) {
  if (payload.kind === "resume") return payload.name;
  const extension = payload.mime === "audio/mp4" ? ".mp4" : ".webm";
  return filenameTime(process.env.APP_TIMEZONE || "Asia/Kuala_Lumpur") + extension;
}

async function startUpload(payload: UploadRequest, email: string, application?: ApplicationFields) {
  if (payload.kind === "resume" && resumeMime(payload.name, payload.mime) !== payload.mime) {
    throw new AppError(415, "Choose a PDF or DOCX resume.");
  }
  const { intakeId } = await ensureWorkspace();
  const fingerprint = createHash("sha256").update((application ? "public-application" : email) + "\0" + payload.id).digest("hex");
  const existing = await findDriveFile({ property: { key: "intakeKey", value: fingerprint } });
  const expires = Date.now() + 86_400_000;
  if (existing?.id && Number(existing.size) === payload.size && existing.mimeType === payload.mime) {
    return { ticket: seal({ fileId: existing.id, url: "", email, expires, payload, application }), nextOffset: payload.size };
  }
  const { data } = await googleAdmin().drive.files.generateIds({ count: 1, space: "drive", type: "files" });
  const fileId = data.ids?.[0];
  if (!fileId) throw new AppError(503, "Drive could not start the upload. Please retry.");
  const response = await driveFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=" + encodeURIComponent(FILE_FIELDS),
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-upload-content-type": payload.mime, "x-upload-content-length": String(payload.size) },
      body: JSON.stringify({
        id: fileId, name: uploadName(payload), parents: [intakeId], mimeType: payload.mime,
        appProperties: { intakeKey: fingerprint, kind: payload.kind },
      }),
    },
  );
  const url = response.headers.get("location");
  if (!response.ok || !url || new URL(url).origin !== "https://www.googleapis.com") {
    throw new AppError(503, "Drive could not start the upload. Please retry.");
  }
  return { ticket: seal({ fileId, url, email, expires, payload, application }), nextOffset: 0 };
}

export function beginUpload(payload: UploadRequest, email: string) {
  return startUpload(payload, email);
}

export function beginApplicationUpload(resume: ResumeUpload, application: ApplicationFields) {
  const bytes = createHmac("sha256", ticketKey()).update("application\0" + resume.id).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const id = bytes.subarray(0, 16).toString("hex").replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
  return startUpload({ ...resume, id }, application.email, application);
}

export async function completedUpload(ticket: UploadTicket) {
  const file = await getDriveFile(ticket.fileId);
  if (!file || Number(file.size) !== ticket.payload.size || file.mimeType !== ticket.payload.mime ||
      file.appProperties?.kind !== ticket.payload.kind) {
    throw new AppError(409, "The upload is incomplete. Please retry it.");
  }
  return file;
}

const receivedBytes = (response: Response) => {
  const end = response.headers.get("range")?.match(/bytes=0-(\d+)/)?.[1];
  return end ? Number(end) + 1 : 0;
};

export async function receiveChunk(request: Request, ticket: UploadTicket) {
  if (Number(request.headers.get("content-length")) > CHUNK_SIZE) {
    throw new AppError(413, "This upload chunk is too large.");
  }
  const offset = Number(request.headers.get("x-upload-offset") ?? NaN);
  const bytes = await request.arrayBuffer();
  const { payload, url } = ticket;
  const length = bytes.byteLength;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= payload.size ||
      !length || length > CHUNK_SIZE || length !== Math.min(CHUNK_SIZE, payload.size - offset)) {
    throw new AppError(400, "This upload chunk has an invalid size.");
  }
  if (offset === 0 && !fileSignatureMatches(new Uint8Array(bytes), payload.mime)) {
    throw new AppError(415, "The file contents do not match the selected file type.");
  }
  if (!url) return payload.size;
  const response = await driveFetch(url, {
    method: "PUT",
    headers: {
      "content-type": payload.mime,
      "content-range": "bytes " + offset + "-" + (offset + length - 1) + "/" + payload.size,
    },
    body: bytes,
  });
  if (response.ok) {
    const file: drive_v3.Schema$File = await response.json();
    if (file.id !== ticket.fileId) throw new AppError(503, "Drive could not verify the uploaded file.");
    return payload.size;
  }
  if (response.status === 308) return receivedBytes(response);
  if ([400, 404, 409, 410, 416].includes(response.status)) {
    const probe = await driveFetch(url, {
      method: "PUT",
      headers: { "content-range": "bytes */" + payload.size, "content-length": "0" },
    });
    if (probe.ok) return payload.size;
    if (probe.status === 308) return receivedBytes(probe);
    if (await getDriveFile(ticket.fileId)) return payload.size;
    if ([404, 410].includes(probe.status)) throw new AppError(409, "The upload expired. Retry the file to start again.");
  }
  throw new AppError(503, "Drive interrupted this upload. Please retry.");
}
