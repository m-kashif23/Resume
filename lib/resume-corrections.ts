import { normalized } from "./matching";
import type { ResumeFields } from "./schemas/candidate";

type Contact = Pick<ResumeFields, "candidateName" | "email" | "phone">;
export type ResumeChange = { label: string; previous?: string };

const sameContact: Record<keyof Contact, (typed: string, read: string) => boolean> = {
  candidateName: (typed, read) => normalized(typed) === normalized(read),
  email: (typed, read) => typed.toLowerCase() === read.toLowerCase(),
  phone: (typed, read) => typed.replace(/\D/g, "") === read.replace(/\D/g, ""),
};

/**
 * Name, email and phone read from a resume replace the typed ones, which can contain typos.
 * A typed value stays when the resume has none or it only differs in formatting (case, spacing, punctuation).
 */
export function contactFromResume(typed: Contact, read: Contact): Contact {
  const pick = (key: keyof Contact) => !read[key] || (typed[key] && sameContact[key](typed[key], read[key])) ? typed[key] : read[key];
  return { candidateName: pick("candidateName"), email: pick("email"), phone: pick("phone") };
}

const labels: Record<keyof ResumeFields, string> = {
  candidateName: "Name", email: "Email", phone: "Phone", positionApplying: "Position", university: "University",
  degree: "Degree", skills: "Skills", resumeSummary: "Resume summary",
};

/**
 * Corrects a saved candidate's details from their resume: contact details as above, and education, skills and
 * summary wherever the resume has them. The position stays, because it is the role the candidate applied for.
 */
export function fillFromResume(current: ResumeFields, read: ResumeFields) {
  const fields: ResumeFields = {
    ...current,
    ...contactFromResume(current, read),
    university: read.university || current.university,
    degree: read.degree || current.degree,
    skills: read.skills.length ? read.skills : current.skills,
    resumeSummary: read.resumeSummary || current.resumeSummary,
  };
  const changes: ResumeChange[] = (Object.keys(labels) as (keyof ResumeFields)[]).flatMap((key) => {
    const before = key === "skills" ? current.skills.join(", ") : current[key];
    const after = key === "skills" ? fields.skills.join(", ") : fields[key];
    if (before === after) return [];
    const short = key === "candidateName" || key === "email" || key === "phone";
    return [{ label: labels[key], previous: short && before ? before : undefined }];
  });
  return { fields, changes };
}
