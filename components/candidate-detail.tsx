"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, AudioLines, Check, ChevronDown, Download, ExternalLink, FileText, Mail, Mic, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { api, json } from "@/lib/browser-api";
import { showDate } from "@/lib/dates";
import { fillFromResume, type ResumeChange } from "@/lib/resume-corrections";
import { candidateMatch, PIPELINE, type Candidate, type HiringDecision, type ResumeFields, type VoiceNote } from "@/lib/schemas/candidate";
import { PDF } from "@/lib/schemas/uploads";
import { InternshipInputs, readInternshipForm, readResumeForm, ResumeInputs } from "./candidate-form";
import { CandidateDecisions } from "./candidate-decisions";
import { ResumeReview } from "./resume-review";
import { Alert, Avatar, Dialog, Spinner, StatusPill } from "./ui";
import { useVoice } from "./voice-workspace";

function Detail({ label, children }: { label: string; children?: React.ReactNode }) {
  return <div><dt>{label}</dt><dd>{children || "—"}</dd></div>;
}

export function CandidateDetail({ candidate, notes, decisions, timeZone, admin }: {
  candidate: Candidate; notes: VoiceNote[]; decisions: HiringDecision[]; timeZone: string; admin: boolean;
}) {
  const router = useRouter();
  const { openVoice } = useVoice();
  const [dialog, setDialog] = useState<"edit" | "delete" | "review" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const editForm = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(candidate);
  const [formKey, setFormKey] = useState(0);
  const [changes, setChanges] = useState<ResumeChange[] | null>(null);
  const [reading, setReading] = useState(false);
  const endpoint = "/api/candidates/" + candidate.id;
  const resumeUrl = endpoint + "/files/" + candidate.resumeFileId;
  const isDraft = candidate.status === "Needs review";

  function openEditor(mode: "edit" | "delete") { setError(""); setDraft(candidate); setChanges(null); setDialog(mode); }

  async function readFromResume() {
    const form = editForm.current;
    if (!form) return;
    const data = new FormData(form);
    const current = { ...readResumeForm(data), ...readInternshipForm(data), interviewFeedback: String(data.get("interviewFeedback") ?? "") };
    const status = PIPELINE.find((value) => value === data.get("status")) ?? draft.status;
    setReading(true); setError("");
    try {
      const read = await api<ResumeFields>(endpoint + "/resume", json("POST"));
      const corrected = fillFromResume(current, read);
      setDraft({ ...draft, ...current, ...corrected.fields, status });
      setChanges(corrected.changes);
      setFormKey((key) => key + 1);
    } catch (failure) { setError((failure as Error).message); }
    finally { setReading(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      await api(endpoint, json("PATCH", {
        ...readResumeForm(form), ...readInternshipForm(form), interviewFeedback: form.get("interviewFeedback"),
        status: form.get("status"), expectedUpdatedAt: candidate.updatedAt,
      }));
      setDialog(null);
      router.refresh();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setError("");
    try {
      await api(endpoint, json("DELETE"));
      setDialog(null);
      router.replace("/candidates");
      router.refresh();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Link href="/candidates" className="back-link"><ArrowLeft size={17} aria-hidden /> Candidates</Link>
      <div className="page-heading detail-heading">
        <div className="detail-identity">
          <Avatar name={candidate.candidateName} />
          <div><h1>{candidate.candidateName}</h1>
            <div className="detail-subline"><p>{candidate.positionApplying || "Position unspecified"}</p><StatusPill status={candidate.status} /></div>
          </div>
        </div>
        <div className="heading-actions">
          {isDraft ? <button className="button secondary" type="button" onClick={() => setDialog("review")}><FileText size={18} aria-hidden /> Review resume</button>
            : <button className="button secondary" type="button" onClick={() => openEditor("edit")}><Pencil size={17} aria-hidden /> Edit</button>}
          <button className="button primary" type="button" onClick={() => openVoice(candidateMatch(candidate))}>
            <Mic size={18} aria-hidden /> Record a note
          </button>
          <Link href="/candidates" replace className="button secondary"><Check size={18} aria-hidden /> Done</Link>
        </div>
      </div>
      {isDraft && <div className="message info-message"><FileText size={19} aria-hidden /><div>{candidate.parseError ||
        (candidate.applicationSubmittedAt ? "This public application is ready for review." :
          "This resume is in Drive and ready for review.")}</div></div>}
      <div className="detail-grid">
        <div className="detail-column">
          <section className="panel detail-panel">
            <h2>Candidate details</h2>
            <dl className="detail-fields">
              <Detail label="Email">{candidate.email && <a href={"mailto:" + encodeURIComponent(candidate.email)}>{candidate.email}</a>}</Detail>
              <Detail label="Phone">{candidate.phone}</Detail>
              <Detail label="University">{candidate.university}</Detail>
              <Detail label="Degree">{candidate.degree}</Detail>
            </dl>
            {!!candidate.skills.length && <div className="skill-list" aria-label="Skills">{candidate.skills.map((skill, i) =>
              <span key={skill + i}>{skill}</span>)}</div>}
            <h3>Resume summary</h3>
            <p className="preserve-lines">{candidate.resumeSummary || "No summary saved."}</p>
          </section>
          <section className="panel detail-panel">
            <h2>Resume</h2>
            {candidate.resumeFileId ? <>
              <div className="file-row">
                <span className="square-icon blue-icon"><FileText size={21} aria-hidden /></span>
                <div><strong>{candidate.resumeName || "Uploaded resume"}</strong><small>{candidate.resumeMime === PDF ? "PDF document" : "Word document"}</small></div>
              </div>
              <div className="heading-actions file-actions">
                {candidate.resumeMime === PDF && <button type="button" className="button secondary" onClick={() => setPreview(!preview)}
                  aria-expanded={preview}>{preview ? "Hide preview" : "Preview PDF"}</button>}
                <a href={resumeUrl + "?download=1"} className="button tertiary"><Download size={17} aria-hidden /> Download</a>
                {admin && candidate.resumeLink.startsWith("https://drive.google.com/") &&
                  <a href={candidate.resumeLink} target="_blank" rel="noreferrer" className="button tertiary"><ExternalLink size={17} aria-hidden /> Open in Drive</a>}
              </div>
              {preview && <iframe className="resume-frame" title={"Resume for " + candidate.candidateName} src={resumeUrl} />}
            </> : <p>No resume attached.</p>}
          </section>
        </div>
        <div className="detail-column">
          <CandidateDecisions candidate={candidate} decisions={decisions} timeZone={timeZone} />
          <section className="panel detail-panel">
            <h2>Internship</h2>
            <dl className="detail-fields">
              <Detail label="Start date">{showDate(candidate.internshipStart)}</Detail>
              <Detail label="End date">{showDate(candidate.internshipEnd)}</Detail>
            </dl>
            <h3>Recruiter notes</h3><p className="preserve-lines">{candidate.recruiterNotes || "No notes saved."}</p>
            <h3>Interview feedback</h3><p className="preserve-lines">{candidate.interviewFeedback || "No interview feedback saved."}</p>
          </section>
          <section className="panel detail-panel">
            <h2>Voice and typed notes</h2>
            {notes.length ? <ul className="note-list">
              {notes.map((note) => <li key={note.id}>
                <div className="file-row">
                  <span className="square-icon blue-icon"><AudioLines size={20} aria-hidden /></span>
                  <div><strong>{note.fileId ? "Voice recording" : "Typed note"}</strong><small>{[showDate(note.createdAt), note.createdBy].filter(Boolean).join(" · ")}</small></div>
                </div>
                {note.fileId && <audio className="audio-player" controls preload="none" src={endpoint + "/files/" + note.fileId} />}
                <details className="form-details transcript"><summary>{note.fileId ? "Transcript" : "Full note"}</summary><p>{note.transcript}</p></details>
              </li>)}
            </ul> : <p>No recordings or typed notes yet.</p>}
          </section>
        </div>
      </div>
      <div className="detail-footer">
        <div><span>Added {showDate(candidate.createdAt)}{candidate.uploadedBy && " by " + candidate.uploadedBy}</span>
          {candidate.shortlistedBy && <span>Shortlisted by {candidate.shortlistedBy}</span>}
          <span>Updated {showDate(candidate.updatedAt)}</span></div>
        {admin && <button type="button" className="button danger-quiet" onClick={() => openEditor("delete")}><Trash2 size={17} aria-hidden /> Delete candidate</button>}
      </div>

      {dialog === "review" && <ResumeReview candidate={candidate} close={() => setDialog(null)} />}
      {(dialog === "edit" || dialog === "delete") && <Dialog title={dialog === "edit" ? "Edit candidate" : "Delete candidate?"}
        close={() => setDialog(null)} wide={dialog === "edit"} busy={busy || reading}>
        {error && <Alert>{error}</Alert>}
        {dialog === "edit" ? <form ref={editForm} key={formKey} className="form-stack" onSubmit={save}>
          {candidate.resumeFileId && <>
            <div className="resume-tools">
              <span className="resume-tools-file"><FileText size={18} aria-hidden /><span>{candidate.resumeName || "Resume"}</span></span>
              <div className="resume-tools-actions">
                <a className="button tertiary" href={resumeUrl + (candidate.resumeMime === PDF ? "" : "?download=1")} target="_blank" rel="noreferrer">
                  <ExternalLink size={16} aria-hidden /> Open resume
                </a>
                <button type="button" className="button secondary" onClick={readFromResume} disabled={busy || reading}>
                  {reading ? <Spinner /> : <RefreshCw size={16} aria-hidden />}{reading ? "Reading…" : "Read resume"}
                </button>
              </div>
            </div>
            {changes ? (
              <div className="message info-message" role="status">
                <RefreshCw size={18} aria-hidden />
                <div>{changes.length ? <><strong>Updated from the resume:</strong> {changes.map(({ label, previous }) =>
                  label.toLowerCase() + (previous ? " (was “" + previous + "”)" : "")).join(", ")}. Save changes to keep them.</>
                  : "The details already match the resume."}</div>
              </div>
            ) : (
              <p className="help-text">Details filled in wrongly? Read resume corrects the name, email, phone, education, skills and summary from the resume. Nothing is saved until you save changes.</p>
            )}
          </>}
          <ResumeInputs value={draft} />
          <InternshipInputs value={draft} />
          <label>Interview feedback<textarea name="interviewFeedback" rows={3} maxLength={6000}
            defaultValue={draft.interviewFeedback} /></label>
          <label>Status<span className="select-wrap"><select defaultValue={draft.status} name="status">
            {PIPELINE.map((status) => <option key={status}>{status}</option>)}
          </select><ChevronDown size={16} aria-hidden /></span></label>
          <div className="dialog-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
            <button className="button primary" disabled={busy}>{busy && <Spinner />} Save changes</button>
          </div>
        </form> : <>
          <p className="help-text">Remove {candidate.candidateName} from the index and move their resume and recordings to Drive Trash?</p>
          <div className="dialog-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
            <button type="button" className="button danger" disabled={busy} onClick={remove}>{busy ? <Spinner /> : <Trash2 size={17} aria-hidden />} Delete candidate</button>
          </div>
        </>}
      </Dialog>}
    </>
  );
}
