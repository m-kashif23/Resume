"use client";

import Link from "next/link";
import { Check, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { submitApplication } from "@/lib/browser-api";
import { applicationFields } from "@/lib/schemas/application";
import { acceptedResumes, fileSignatureMatches, resumeMime, resumeUploadSchema } from "@/lib/schemas/uploads";
import { Alert, Spinner } from "./ui";

export function ApplicationForm() {
  const fileInput = useRef<HTMLInputElement>(null);
  const receipt = useRef<{ file: File; id: string } | null>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const [startDate, setStartDate] = useState("");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (submitted) confirmation.current?.focus();
  }, [submitted]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setInvalid("");

    function flag(field: string, message: string) {
      setError(message);
      setInvalid(field);
      const input = form.elements.namedItem(field);
      if (input instanceof HTMLElement) input.focus();
    }

    const fields = applicationFields.safeParse({
      candidateName: data.get("candidateName"),
      email: data.get("email"),
      positionApplying: data.get("positionApplying"),
      internshipStart: data.get("internshipStart"),
      internshipEnd: data.get("internshipEnd"),
    });
    if (!fields.success) {
      const issue = fields.error.issues[0];
      flag(String(issue.path[0]), issue.message);
      return;
    }

    const file = fileInput.current?.files?.[0];
    if (!file) { flag("resume", "Choose a PDF or DOCX résumé."); return; }
    const mime = resumeMime(file.name, file.type);
    if (!mime) { flag("resume", "Upload a PDF or DOCX résumé."); return; }
    if (receipt.current?.file !== file) receipt.current = { file, id: crypto.randomUUID() };
    const resume = resumeUploadSchema.safeParse({
      id: receipt.current.id, kind: "resume", name: file.name, mime, size: file.size,
    });
    if (!resume.success) { flag("resume", resume.error.issues[0].message); return; }

    submitting.current = true;
    try {
      const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      if (!fileSignatureMatches(signature, mime)) {
        flag("resume", "The file contents do not match its PDF or DOCX format.");
        return;
      }
      setProgress(0);
      await submitApplication(file, {
        fields: fields.data, resume: resume.data, website: String(data.get("website") ?? ""),
      }, setProgress);
      setSubmitted(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The application could not be saved. Try again.");
    } finally {
      submitting.current = false;
      setProgress(null);
    }
  }

  if (submitted) {
    return (
      <section className="panel application-success" aria-labelledby="application-confirmation">
        <span className="square-icon blue-icon"><Check size={23} aria-hidden /></span>
        <h2 ref={confirmation} id="application-confirmation" tabIndex={-1}>
          Your application has been submitted successfully
        </h2>
        <Link href="/" className="button secondary">Back to Rizurf Hiring</Link>
      </section>
    );
  }

  return (
    <form className="panel form-stack application-form" onSubmit={submit} noValidate aria-busy={progress !== null}>
      {error && <Alert>{error}</Alert>}
      <fieldset className="form-stack" disabled={progress !== null}>
        <div className="form-grid">
          <label><span>Full name</span>
            <input name="candidateName" autoComplete="name" maxLength={160} required aria-invalid={invalid === "candidateName"} />
          </label>
          <label><span>Email address</span>
            <input name="email" type="email" autoComplete="email" maxLength={254} required aria-invalid={invalid === "email"} />
          </label>
        </div>
        <label><span>Position applied for</span>
          <input name="positionApplying" maxLength={180} required aria-invalid={invalid === "positionApplying"} />
        </label>
        <div className="form-grid">
          <label><span>Internship start date</span>
            <input type="date" name="internshipStart" required value={startDate}
              onChange={(event) => setStartDate(event.target.value)} aria-invalid={invalid === "internshipStart"} />
          </label>
          <label><span>Internship end date</span>
            <input type="date" name="internshipEnd" min={startDate || undefined} required aria-invalid={invalid === "internshipEnd"} />
          </label>
        </div>
        <div className="application-file">
          <label><span>Résumé upload</span>
            <input ref={fileInput} type="file" name="resume" accept={acceptedResumes} required
              aria-describedby="application-file-help" aria-invalid={invalid === "resume"} />
          </label>
          <small className="help-text" id="application-file-help">PDF or DOCX, up to 10 MB.</small>
        </div>
        <div hidden>
          <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
      </fieldset>
      <div className="application-actions">
        <p className="help-text">Your application is visible to the Rizurf recruitment team.</p>
        <button className="button primary" disabled={progress !== null}>
          {progress === null ? <Upload size={17} aria-hidden /> : <Spinner />}
          {progress === null ? "Submit résumé" : "Submitting…"}
        </button>
      </div>
      {progress !== null && (
        <div className="application-progress">
          <p role="status">{progress > 0 ? "Uploading résumé · " + Math.floor(progress * 100) + "%" : "Preparing your submission…"}</p>
          <progress value={progress || undefined} max={1} aria-label="Résumé upload progress" />
        </div>
      )}
    </form>
  );
}
