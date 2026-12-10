"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { AlertCircle, Check, CloudUpload, FileText, ImagePlus, RefreshCw, RotateCcw, Upload } from "lucide-react";
import { api, ApiError, json, uploadMedia } from "@/lib/browser-api";
import { showDate } from "@/lib/dates";
import type { Candidate, CandidateMatch, ResumeFields } from "@/lib/schemas/candidate";
import { acceptedResumes, MAX_FILES, MAX_FILE_SIZE, resumeMime } from "@/lib/schemas/uploads";
import { readResumeForm, ResumeInputs } from "./candidate-form";
import { Alert, Avatar, Dialog, Spinner } from "./ui";
import { useVoice } from "./voice-workspace";

type Correction = { label: string; entered: string };
type Job = {
  id: string; name: string; file?: File; phase: "queued" | "uploading" | "reading" | "review" | "failed" | "saved";
  progress: number; candidate?: Candidate; error?: string; corrections?: Correction[];
};
const contactFields = [["candidateName", "Name"], ["email", "Email"], ["phone", "Phone"]] as const;

/** Contact details an applicant typed on the application form that reading the resume replaced. */
function corrections(before: Candidate | undefined, after: Candidate): Correction[] {
  if (!before?.applicationSubmittedAt || after.parseState !== "Parsed") return [];
  return contactFields.flatMap(([key, label]) => before[key] && before[key] !== after[key] ? [{ label, entered: before[key] }] : []);
}
type Decision = { action: "new" } | { action: "update"; candidateId: string };
const phaseLabel: Record<Job["phase"], string> = {
  queued: "Queued", uploading: "Uploading", reading: "Reading", review: "Done · ready for review",
  failed: "Failed", saved: "Saved",
};

export function UploadWorkspace({ initial }: { initial?: Candidate }) {
  const [jobs, setJobs] = useState<Job[]>(initial ? [{
    id: initial.id, name: initial.resumeName || initial.candidateName, candidate: initial, progress: 1,
    phase: initial.parseState === "Failed" ? "failed" : "review", error: initial.parseError,
  }] : []);
  const [reviewId, setReviewId] = useState(initial?.id ?? "");
  const [matches, setMatches] = useState<CandidateMatch[]>([]);
  const [matchId, setMatchId] = useState("");
  const [pendingFields, setPendingFields] = useState<ResumeFields | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [working, setWorking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const active = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { resumeSaved } = useVoice();
  const review = jobs.find((job) => job.id === reviewId);

  function update(id: string, patch: Partial<Job>) {
    setJobs((current) => current.map((job) => job.id === id ? { ...job, ...patch } : job));
  }

  async function run(job: Job) {
    try {
      if (!job.candidate) {
        const file = job.file;
        const mime = file && resumeMime(file.name, file.type);
        if (!file || !mime) throw new Error("Choose a PDF or DOCX resume.");
        update(job.id, { phase: "uploading", error: "" });
        await uploadMedia(file, { id: job.id, kind: "resume", name: file.name, size: file.size, mime },
          (progress) => update(job.id, { progress }));
        update(job.id, { progress: 1 });
      }
      update(job.id, { phase: "reading", error: "" });
      const candidate = await api<Candidate>("/api/resumes/" + job.id, json("POST"));
      update(job.id, {
        candidate,
        phase: candidate.parseState === "Failed" ? "failed" : candidate.status === "Needs review" ? "review" : "saved",
        error: candidate.parseError,
        corrections: corrections(job.candidate, candidate),
      });
    } catch (failure) {
      update(job.id, { phase: "failed", error: (failure as Error).message });
    }
  }

  async function processBatch(batch: Job[]) {
    active.current = true;
    setWorking(true);
    let next = 0;
    const worker = async () => {
      while (next < batch.length) await run(batch[next++]);
    };
    try { await Promise.all(Array.from({ length: Math.min(batch.length, 3) }, worker)); }
    finally { active.current = false; setWorking(false); }
  }

  function addFiles(files: File[]) {
    if (active.current || !files.length) return;
    setError("");
    if (files.length > MAX_FILES) { setError("Choose up to 20 resumes per upload."); return; }
    const invalid: string[] = [];
    const batch = files.flatMap((file): Job[] => {
      if (!resumeMime(file.name, file.type) || !file.size || file.size > MAX_FILE_SIZE || file.name.length > 255) {
        invalid.push(file.name);
        return [];
      }
      return [{ id: crypto.randomUUID(), file, name: file.name, phase: "queued", progress: 0 }];
    });
    if (invalid.length) setError("Choose PDF or DOCX files up to 10 MB. Couldn’t add " + invalid.join(", ") + ".");
    if (!batch.length) return;
    setJobs((current) => [...current, ...batch]);
    void processBatch(batch);
  }

  async function addPhotos(files: File[]) {
    if (!files.length || active.current) return;
    setError("");
    if (files.length > 12) { setError("Choose up to 12 pages for one scanned resume."); return; }
    active.current = true;
    setWorking(true);
    let pdf: File | undefined;
    try {
      const { photosToPdf } = await import("@/lib/photos-to-pdf");
      pdf = await photosToPdf(files);
    } catch (failure) {
      setError((failure as Error).message);
    } finally { active.current = false; setWorking(false); }
    if (pdf) addFiles([pdf]);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  function openReview(job: Job) {
    setReviewError(""); setMatches([]); setPendingFields(null); setMatchId(""); setReviewId(job.id);
  }

  async function save(fields: ResumeFields, decision?: Decision) {
    if (!review) return;
    setReviewError("");
    setSaving(true);
    setPendingFields(fields);
    try {
      const saved = await api<Candidate>("/api/resumes/" + review.id, json("PUT", { fields, decision }));
      update(review.id, { phase: "saved", candidate: saved, error: "" });
      setReviewId("");
      setMatches([]);
      setPendingFields(null);
      const continuingVoice = resumeSaved(saved);
      if (!continuingVoice && initial) {
        router.replace("/upload");
      }
      router.refresh();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && Array.isArray(failure.details)) {
        setMatches(failure.details as CandidateMatch[]);
        setMatchId(failure.details[0]?.id ?? "");
      } else setReviewError((failure as Error).message);
    } finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(readResumeForm(new FormData(event.currentTarget)));
  }

  return (
    <>
      <div className="page-heading"><div><h1>Upload resumes</h1><p>Add applicants and review the details Rizurf extracts.</p></div></div>
      <div className={"upload-zone panel " + (dragging ? "dragging" : "")}
        onDragOver={(event) => { event.preventDefault(); if (!active.current) setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
        onDrop={drop}>
        <span className="square-icon blue-icon"><CloudUpload size={31} aria-hidden /></span>
        <h2>Drop resumes here</h2>
        <p>PDF or DOCX · up to {MAX_FILES} files at a time · 10 MB each</p>
        <div className="heading-actions">
          <button type="button" className="button primary" disabled={working}
            onClick={() => fileInput.current?.click()}><Upload size={17} aria-hidden /> Choose files</button>
          <button type="button" className="button secondary choose-photos" disabled={working}
            onClick={() => photoInput.current?.click()}><ImagePlus size={17} aria-hidden /> Scan from photos</button>
        </div>
        <input ref={fileInput} type="file" accept={acceptedResumes} multiple hidden aria-label="Resume files"
          onChange={(event) => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <input ref={photoInput} type="file" accept="image/*" multiple hidden aria-label="Resume photos"
          onChange={(event) => { void addPhotos(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </div>
      {error && <Alert>{error}</Alert>}
      {jobs.length > 0 && (
        <section className="upload-queue" aria-label="Upload progress">
          <div className="section-heading"><div><h2>Resume intake</h2><p>Review each resume before adding it to the pipeline.</p></div></div>
          <ul className="upload-list">
            {jobs.map((job) => (
              <li key={job.id} className="panel upload-card">
                <span className="square-icon blue-icon"><FileText size={22} aria-hidden /></span>
                <div className="upload-card-info">
                  <strong>{job.name}</strong>
                  <span className={"file-phase phase-" + job.phase} role="status">
                    {job.phase === "reading" ? <Spinner /> : job.phase === "saved" ? <Check size={15} aria-hidden /> :
                      job.phase === "failed" ? <AlertCircle size={15} aria-hidden /> : null}
                    {" "}{job.phase === "review" && job.candidate?.parseState === "Pending" ? "Ready for review" : phaseLabel[job.phase]}
                  </span>
                  {job.phase === "uploading" && <progress value={job.progress} max={1} aria-label={"Uploading " + job.name} />}
                  {job.error && <p>{job.error}</p>}
                </div>
                <div className="upload-card-actions">
                  {job.phase === "failed" && <button type="button" className="button tertiary" disabled={working}
                    onClick={() => void processBatch([job])}><RotateCcw size={15} aria-hidden /> Retry</button>}
                  {job.candidate && (job.phase === "review" || job.phase === "failed") &&
                    <button type="button" className="button secondary" onClick={() => openReview(job)}>
                      {job.phase === "failed" ? "Review manually" : "Review"}
                    </button>}
                  {job.phase === "saved" && job.candidate &&
                    <Link className="button tertiary" href={"/candidates/" + job.candidate.id}>View candidate</Link>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {review?.candidate && <Dialog title={matches.length ? "Duplicate candidate" : "Review resume"}
        close={() => setReviewId("")} busy={saving || review.phase === "reading"} wide>
        {reviewError && <Alert>{reviewError}</Alert>}
        {matches.length && pendingFields ? (
          <div className="form-stack">
            <p className="help-text">Update a matching candidate with this resume or save it as a new record.</p>
            <div className="match-list">
              {matches.map((match) => <label className="match-row duplicate-row" key={match.id}>
                <input type="radio" name="existingCandidate" value={match.id} checked={matchId === match.id}
                  onChange={() => setMatchId(match.id)} />
                <Avatar name={match.candidateName} /><span><strong>{match.candidateName}</strong>
                  <small>{[match.email, match.positionApplying].filter(Boolean).join(" · ")}</small></span>
              </label>)}
            </div>
            <div className="dialog-actions">
              <button type="button" className="button tertiary" disabled={saving} onClick={() => setMatches([])}>Back</button>
              <button type="button" className="button secondary" disabled={saving}
                onClick={() => save(pendingFields, { action: "new" })}>Save as new</button>
              <button type="button" className="button primary" disabled={saving || !matchId}
                onClick={() => save(pendingFields, { action: "update", candidateId: matchId })}>{saving && <Spinner />} Update existing</button>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            <div className="review-source">
              <FileText size={18} aria-hidden /> <span>{review.name}</span>
              <a href={"/api/candidates/" + review.id + "/files/" + review.candidate.resumeFileId +
                (review.candidate.resumeMime === "application/pdf" ? "" : "?download=1")} target="_blank" rel="noreferrer">Open resume</a>
            </div>
            {review.candidate.applicationSubmittedAt && (
              <p className="help-text">Applicant availability {showDate(review.candidate.internshipStart)} – {showDate(review.candidate.internshipEnd)}</p>
            )}
            {review.candidate.applicationSubmittedAt && review.candidate.parseState !== "Parsed" && (
              <p className="help-text">Read resume replaces a mistyped name, email or phone number with the details in the resume.</p>
            )}
            {!!review.corrections?.length && (
              <div className="message info-message" role="status">
                <RefreshCw size={18} aria-hidden />
                <div><strong>Updated from the resume.</strong> The applicant entered {review.corrections.map(({ label, entered }) =>
                  label.toLowerCase() + " “" + entered + "”").join(", ")}. Check the details below before saving.</div>
              </div>
            )}
            {review.error && <p className="help-text">{review.error}</p>}
            <ResumeInputs key={review.candidate.updatedAt} value={pendingFields || review.candidate} />
            <div className="dialog-actions">
              {review.candidate.parseState !== "Parsed" && <button type="button" className="button tertiary" disabled={working || saving}
                onClick={() => void processBatch([review])}>{review.phase === "reading" ? <Spinner /> : <FileText size={17} aria-hidden />}
                {review.phase === "reading" ? "Reading…" : "Read resume"}</button>}
              <button type="button" className="button secondary" disabled={saving || review.phase === "reading"} onClick={() => setReviewId("")}>Cancel</button>
              <button className="button primary" disabled={saving || review.phase === "reading"}>{saving ? <Spinner /> : <Check size={17} aria-hidden />} Save candidate</button>
            </div>
          </form>
        )}
      </Dialog>}
    </>
  );
}
