"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, AudioLines, ChevronDown, Download, ExternalLink, FileText, Mail, Mic, Pencil, Trash2 } from "lucide-react";
import { api, json } from "@/lib/browser-api";
import { showDate } from "@/lib/dates";
import { candidateMatch, PIPELINE, type Candidate, type VoiceNote } from "@/lib/schemas/candidate";
import { PDF } from "@/lib/schemas/uploads";
import { InternshipInputs, readInternshipForm, readResumeForm, ResumeInputs } from "./candidate-form";
import { Alert, Avatar, Dialog, Spinner, StatusPill } from "./ui";
import { useVoice } from "./voice-workspace";

function Detail({ label, children }: { label: string; children?: React.ReactNode }) {
  return <div><dt>{label}</dt><dd>{children || "—"}</dd></div>;
}

export function CandidateDetail({ candidate, notes, admin }: { candidate: Candidate; notes: VoiceNote[]; admin: boolean }) {
  const router = useRouter();
  const { openVoice } = useVoice();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const endpoint = "/api/candidates/" + candidate.id;
  const reviewLink = "/upload?draft=" + candidate.id;
  const resumeUrl = endpoint + "/files/" + candidate.resumeFileId;
  const isDraft = candidate.status === "Needs review";

  function openEditor(mode: "edit" | "delete") { setError(""); setDialog(mode); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      await api(endpoint, json("PATCH", {
        ...readResumeForm(form), ...readInternshipForm(form), status: form.get("status"), expectedUpdatedAt: candidate.updatedAt,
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
          {isDraft ? <Link className="button secondary" href={reviewLink}><FileText size={18} aria-hidden /> Review resume</Link>
            : <button className="button secondary" type="button" onClick={() => openEditor("edit")}><Pencil size={17} aria-hidden /> Edit</button>}
          <button className="button primary" type="button" onClick={() => openVoice(candidateMatch(candidate))}>
            <Mic size={18} aria-hidden /> Record a note
          </button>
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
          <section className="panel detail-panel">
            <h2>Internship</h2>
            <dl className="detail-fields">
              <Detail label="Start date">{showDate(candidate.internshipStart)}</Detail>
              <Detail label="End date">{showDate(candidate.internshipEnd)}</Detail>
            </dl>
            <h3>Recruiter notes</h3><p className="preserve-lines">{candidate.recruiterNotes || "No notes saved."}</p>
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

      {dialog && <Dialog title={dialog === "edit" ? "Edit candidate" : "Delete candidate?"}
        close={() => setDialog(null)} wide={dialog === "edit"} busy={busy}>
        {error && <Alert>{error}</Alert>}
        {dialog === "edit" ? <form className="form-stack" onSubmit={save}>
          <ResumeInputs value={candidate} />
          <InternshipInputs value={candidate} />
          <label>Status<span className="select-wrap"><select defaultValue={candidate.status} name="status">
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
