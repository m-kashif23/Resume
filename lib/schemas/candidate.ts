import { z } from "zod";

export const PIPELINE = ["New", "Shortlisted", "Approved", "On hold", "Contacted", "Rejected"] as const;
export const STATUSES = [...PIPELINE, "Needs review"] as const;
export const statusSchema = z.enum(STATUSES);
export type Status = z.infer<typeof statusSchema>;

/** Decisions a recruiter can record from a voice or typed note. */
export const DECISIONS = ["Shortlisted", "Approved", "On hold", "Rejected"] as const;
export const decisionSchema = z.enum(DECISIONS);
export type Decision = z.infer<typeof decisionSchema>;

export const idSchema = z.uuid();
const text = (length: number) => z.string().trim().max(length);
export const dateSchema = z.union([z.literal(""), z.iso.date()]);

export const resumeFields = z.object({
  candidateName: text(160).min(1, "Enter the candidate's name."),
  email: z.union([z.literal(""), text(254).pipe(z.email("Enter a valid email address."))]),
  phone: text(80),
  positionApplying: text(180),
  university: text(250),
  degree: text(250),
  skills: z.array(text(100).min(1)).max(60),
  resumeSummary: text(4000),
});
export type ResumeFields = z.infer<typeof resumeFields>;

export const internshipFields = z.object({
  internshipStart: dateSchema,
  internshipEnd: dateSchema,
  recruiterNotes: text(6000),
});
export type InternshipFields = z.infer<typeof internshipFields>;

export const datesInOrder = {
  message: "The end date must be on or after the start date.",
  path: ["internshipEnd"],
};

export function validDates(fields: Pick<InternshipFields, "internshipStart" | "internshipEnd">) {
  return !fields.internshipStart || !fields.internshipEnd || fields.internshipStart <= fields.internshipEnd;
}

export const candidateFields = resumeFields.extend(internshipFields.shape).extend({
  status: z.enum(PIPELINE),
  interviewFeedback: text(6000).optional(),
  expectedUpdatedAt: z.iso.datetime(),
}).refine(validDates, datesInOrder);

export const candidateDecision = z.strictObject({
  status: decisionSchema,
  expectedUpdatedAt: z.iso.datetime(),
});

export const saveResumeSchema = z.object({
  fields: resumeFields,
  decision: z.discriminatedUnion("action", [
    z.object({ action: z.literal("new") }),
    z.object({ action: z.literal("update"), candidateId: idSchema }),
  ]).optional(),
});

export const voiceInputSchema = z.object({
  candidateId: idSchema.nullable(),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("audio"), ticket: z.string().max(4096) }),
    z.object({ kind: z.literal("typed"), text: text(10000).min(1, "Enter a note first.") }),
  ]),
});

export const shortlistSchema = z.object({
  noteId: idSchema,
  candidateId: idSchema.nullable(),
  expectedUpdatedAt: z.iso.datetime().optional(),
  ticket: z.string().max(4096).nullable(),
  transcript: text(10000).min(1),
  decision: decisionSchema.default("Shortlisted"),
  fields: resumeFields.extend(internshipFields.shape).refine(validDates, datesInOrder),
});

export type Candidate = ResumeFields & InternshipFields & {
  id: string;
  status: Status;
  voiceTranscript: string;
  resumeFileId: string;
  resumeLink: string;
  resumeName: string;
  resumeMime: string;
  voiceFileIds: string[];
  driveFolderId: string;
  uploadedBy: string;
  shortlistedBy: string;
  createdAt: string;
  updatedAt: string;
  applicationSubmittedAt: string;
  interviewFeedback: string;
  parseState: "" | "Pending" | "Parsed" | "Failed";
  parseError: string;
};

export type VoiceNote = {
  id: string;
  candidateId: string;
  fileId: string;
  filename: string;
  mime: string;
  transcript: string;
  createdBy: string;
  createdAt: string;
};

export type HiringDecision = {
  id: string;
  candidateId: string;
  previousStatus: Status | "";
  status: Status;
  madeBy: string;
  madeAt: string;
};

export type CandidateMatch = Pick<Candidate, "id" | "candidateName" | "email" | "phone" | "positionApplying" |
  "university" | "degree" | "skills" | "resumeSummary" | "status" | "internshipStart" |
  "internshipEnd" | "recruiterNotes" | "updatedAt" | "applicationSubmittedAt">;

export function candidateMatch(candidate: Candidate): CandidateMatch {
  const { id, candidateName, email, phone, positionApplying, university, degree, skills, resumeSummary,
    status, internshipStart, internshipEnd, recruiterNotes, updatedAt, applicationSubmittedAt } = candidate;
  return { id, candidateName, email, phone, positionApplying, university, degree, skills, resumeSummary,
    status, internshipStart, internshipEnd, recruiterNotes, updatedAt, applicationSubmittedAt };
}

export function emptyCandidate(id: string, uploadedBy: string): Candidate {
  const now = new Date().toISOString();
  return {
    id, uploadedBy, createdAt: now, updatedAt: now, applicationSubmittedAt: "",
    candidateName: "", email: "", phone: "", positionApplying: "", university: "", degree: "", skills: [],
    resumeSummary: "", status: "New", internshipStart: "", internshipEnd: "", recruiterNotes: "", interviewFeedback: "",
    voiceTranscript: "", resumeFileId: "", resumeLink: "", resumeName: "", resumeMime: "", voiceFileIds: [],
    driveFolderId: "", shortlistedBy: "", parseState: "", parseError: "",
  };
}
