import { z } from "zod";
import { idSchema } from "./candidate";

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const CHUNK_SIZE = 2 * 1024 * 1024;
export const RECORDING_LIMIT = 120_000;
export const PDF = "application/pdf";
export const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const acceptedResumes = ".pdf,.docx,application/pdf," + DOCX;

export const resumeUploadSchema = z.object({
  id: idSchema,
  kind: z.literal("resume"),
  name: z.string().trim().min(1).max(255, "Use a shorter resume filename.").regex(/^[^/\\\u0000-\u001f]+$/u, "The resume filename contains unsupported characters."),
  size: z.number().int().positive("Choose a resume that is not empty.").max(MAX_FILE_SIZE, "The resume must be 10 MB or smaller."),
  mime: z.enum([PDF, DOCX], "Upload a PDF or DOCX resume."),
});
export type ResumeUpload = z.infer<typeof resumeUploadSchema>;

/** Recruiters upload voice recordings; resumes arrive only through the public application form. */
export const voiceUploadSchema = z.object({
  id: idSchema,
  kind: z.literal("voice"),
  size: z.number().int().positive().max(MAX_FILE_SIZE),
  durationMs: z.number().int().nonnegative().max(RECORDING_LIMIT),
  mime: z.enum(["audio/webm", "audio/mp4"]),
});

export const uploadSchema = z.discriminatedUnion("kind", [resumeUploadSchema, voiceUploadSchema]);
export type UploadRequest = z.infer<typeof uploadSchema>;

export function resumeMime(name: string, type: string) {
  const extension = name.split(".").pop()?.toLowerCase();
  if (extension === "pdf" && (!type || type === PDF || type === "application/octet-stream")) return PDF;
  if (extension === "docx" && (!type || type === DOCX || type === "application/octet-stream" ||
      type === "application/zip")) return DOCX;
  return null;
}

export function fileSignatureMatches(data: Uint8Array, mime: UploadRequest["mime"]) {
  const startsWith = (signature: number[]) => signature.every((value, index) => data[index] === value);
  switch (mime) {
    case PDF: return startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]);
    case DOCX: return startsWith([0x50, 0x4b, 0x03, 0x04]);
    case "audio/webm": return startsWith([0x1a, 0x45, 0xdf, 0xa3]);
    case "audio/mp4": return data[4] === 0x66 && data[5] === 0x74 && data[6] === 0x79 && data[7] === 0x70;
  }
}
