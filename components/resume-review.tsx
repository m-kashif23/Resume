"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Check, ExternalLink, FileText, RefreshCw } from "lucide-react";
import { api, ApiError, json } from "@/lib/browser-api";
import { showDate } from "@/lib/dates";
import type { Candidate, CandidateMatch, ResumeFields } from "@/lib/schemas/candidate";
import { PDF } from "@/lib/schemas/uploads";
import { readResumeForm, ResumeInputs } from "./candidate-form";
import { Alert, Avatar, Dialog, Spinner } from "./ui";

type Correction = { label: string; entered: string };
type Decision = { action: "new" } | { action: "update"; candidateId: string };
const contactFields = [["candidateName", "Name"], ["email", "Email"], ["phone", "Phone"]] as const;

/** Contact details an applicant typed on the application form that reading the resume replaced. */
function corrections(before: Candidate, after: Candidate): Correction[] {
  if (!before.applicationSubmittedAt || after.parseState !== "Parsed") return [];
  return contactFields.flatMap(([key, label]) => before[key] && before[key] !== after[key] ? [{ label, entered: before[key] }] : []);
}

/** Review of a submitted application before it joins the pipeline as a New candidate. */
export function ResumeReview({ candidate, close }: { candidate: Candidate; close: () => void }) {
  const router = useRouter();
  const [current, setCurrent] = useState(candidate);
  const [changes, setChanges] = useState<Correction[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<CandidateMatch[]>([]);
  const [matchId, setMatchId] = useState("");
  const [pendingFields, setPendingFields] = useState<ResumeFields | null>(null);
  const endpoint = "/api/resumes/" + candidate.id;
  const resumeUrl = "/api/candidates/" + candidate.id + "/files/" + candidate.resumeFileId +
    (candidate.resumeMime === PDF ? "" : "?download=1");
  const busy = reading || saving;
  const application = Boolean(current.applicationSubmittedAt);
  const parsed = current.parseState === "Parsed";
  const duplicate = matches.length > 0 && pendingFields;

  async function read() {
    setReading(true); setError("");
    try {
      const updated = await api<Candidate>(endpoint, json("POST"));
      setChanges(corrections(current, updated));
      setCurrent(updated);
      setPendingFields(null);
      router.refresh();
    } catch (failure) { setError((failure as Error).message); }
    finally { setReading(false); }
  }

  async function save(fields: ResumeFields, decision?: Decision) {
    setSaving(true); setError(""); setPendingFields(fields);
    try {
      const saved = await api<Candidate>(endpoint, json("PUT", { fields, decision }));
      close();
      if (saved.id !== candidate.id) router.replace("/candidates/" + saved.id);
      router.refresh();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && Array.isArray(failure.details)) {
        const found = failure.details as CandidateMatch[];
        setMatches(found);
        setMatchId(found[0]?.id ?? "");
      } else setError((failure as Error).message);
    } finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(readResumeForm(new FormData(event.currentTarget)));
  }

  return (
    <Dialog title={duplicate ? "Duplicate candidate" : "Review resume"} close={close} busy={busy} wide>
      {error && <Alert>{error}</Alert>}
      {duplicate ? (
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
          <div className="resume-tools">
            <span className="resume-tools-file"><FileText size={18} aria-hidden /><span>{current.resumeName || "Resume"}</span></span>
            <div className="resume-tools-actions">
              <a className="button tertiary" href={resumeUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={16} aria-hidden /> Open resume
              </a>
              {!parsed && <button type="button" className="button secondary" onClick={read} disabled={busy}>
                {reading ? <Spinner /> : <RefreshCw size={16} aria-hidden />}{reading ? "Reading…" : "Read resume"}
              </button>}
            </div>
          </div>
          {application && <p className="help-text">Applicant availability {showDate(current.internshipStart)} – {showDate(current.internshipEnd)}</p>}
          {application && !parsed && <p className="help-text">Read resume replaces a mistyped name, email or phone number with the details in the resume.</p>}
          {changes.length > 0 && (
            <div className="message info-message" role="status">
              <RefreshCw size={18} aria-hidden />
              <div><strong>Updated from the resume.</strong> The applicant entered {changes.map(({ label, entered }) =>
                label.toLowerCase() + " “" + entered + "”").join(", ")}. Check the details below before saving.</div>
            </div>
          )}
          {current.parseError && <p className="help-text">{current.parseError}</p>}
          <ResumeInputs key={current.updatedAt} value={pendingFields || current} />
          <div className="dialog-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
            <button className="button primary" disabled={busy}>{saving ? <Spinner /> : <Check size={17} aria-hidden />} Save candidate</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
