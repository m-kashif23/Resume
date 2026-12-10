import type { CandidateMatch, InternshipFields, ResumeFields } from "@/lib/schemas/candidate";
import type { ReactNode } from "react";

function field(form: FormData, key: string) { return String(form.get(key) ?? "").trim(); }

export function readResumeForm(form: FormData): ResumeFields {
  return {
    candidateName: field(form, "candidateName"), email: field(form, "email"), phone: field(form, "phone"),
    positionApplying: field(form, "positionApplying"), university: field(form, "university"), degree: field(form, "degree"),
    skills: [...new Set(field(form, "skills").split(",").map((skill) => skill.trim()).filter(Boolean))],
    resumeSummary: field(form, "resumeSummary"),
  };
}

export function readInternshipForm(form: FormData): InternshipFields {
  return { internshipStart: field(form, "internshipStart"), internshipEnd: field(form, "internshipEnd"),
    recruiterNotes: field(form, "recruiterNotes") };
}

function FieldHeading({ children, voice }: { children: ReactNode; voice?: boolean }) {
  return <span className="field-heading"><span>{children}</span>{voice && <span className="voice-tag">From voice</span>}</span>;
}

export function ResumeInputs({ value, voicePosition, voiceName, compact }: {
  value: Partial<CandidateMatch>; voicePosition?: boolean; voiceName?: boolean; compact?: boolean;
}) {
  const extra = (
    <div className="form-grid">
      <label>Phone<input name="phone" type="tel" maxLength={80} defaultValue={value.phone} autoComplete="off" /></label>
      <label>University<input name="university" maxLength={250} defaultValue={value.university} /></label>
      <label>Degree<input name="degree" maxLength={250} defaultValue={value.degree} /></label>
      <label>Skills<input name="skills" placeholder="Python, Power BI" maxLength={6000} defaultValue={value.skills?.join(", ")} /></label>
    </div>
  );
  return (
    <>
      <div className="form-grid">
        <label><FieldHeading voice={voiceName}>Name</FieldHeading>
          <input name="candidateName" maxLength={160} defaultValue={value.candidateName} required /></label>
        <label><FieldHeading>Email</FieldHeading><input name="email" type="email" maxLength={254} defaultValue={value.email} autoComplete="off" /></label>
        <label className="full-field"><FieldHeading voice={voicePosition}>Position</FieldHeading>
          <input name="positionApplying" maxLength={180} defaultValue={value.positionApplying} /></label>
      </div>
      {!compact && extra}
      <label>Resume summary<textarea name="resumeSummary" rows={3} maxLength={4000} defaultValue={value.resumeSummary} /></label>
      {compact && <details className="form-details"><summary>More candidate details</summary>{extra}</details>}
    </>
  );
}

export function InternshipInputs({ value, voiceStart, voiceEnd, voiceNotes }: {
  value: Partial<InternshipFields>; voiceStart?: boolean; voiceEnd?: boolean; voiceNotes?: boolean;
}) {
  return (
    <>
      <div className="form-grid">
        <label><FieldHeading voice={voiceStart}>Internship start</FieldHeading>
          <input name="internshipStart" type="date" defaultValue={value.internshipStart} /></label>
        <label><FieldHeading voice={voiceEnd}>Internship end</FieldHeading>
          <input name="internshipEnd" type="date" defaultValue={value.internshipEnd} /></label>
      </div>
      <label><FieldHeading voice={voiceNotes}>Recruiter notes</FieldHeading>
        <textarea name="recruiterNotes" rows={3} maxLength={6000} defaultValue={value.recruiterNotes} /></label>
    </>
  );
}
