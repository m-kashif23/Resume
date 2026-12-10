"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AudioLines, BadgeCheck, Check, Keyboard, Mic, Pause, Plus, Square, X } from "lucide-react";
import { api, json, uploadMedia } from "@/lib/browser-api";
import { endFromDuration } from "@/lib/dates";
import type { VoiceFields } from "@/lib/openai/voice";
import type { Candidate, CandidateMatch, Decision } from "@/lib/schemas/candidate";
import { MAX_FILE_SIZE } from "@/lib/schemas/uploads";
import { InternshipInputs, readInternshipForm, readResumeForm, ResumeInputs } from "./candidate-form";
import { useRecorder, type Recording } from "./use-recorder";
import { Alert, Avatar, Dialog, Spinner } from "./ui";
import { Waveform } from "./waveform";

type VoiceResult = { transcript: string; fields: VoiceFields; selected: CandidateMatch | null; choices: CandidateMatch[] };
type VoiceContextValue = { openVoice: (candidate?: CandidateMatch) => void };
const VoiceContext = createContext<VoiceContextValue | null>(null);
export function useVoice() {
  const context = useContext(VoiceContext);
  if (!context) throw new Error("Voice workspace is unavailable");
  return context;
}

const decisionOptions = [
  { value: "Shortlisted", label: "Shortlist", action: "Shortlist", className: "decision-shortlist", icon: Check },
  { value: "Approved", label: "Approve", action: "Approve", className: "decision-approve", icon: BadgeCheck },
  { value: "On hold", label: "Hold", action: "Put on hold", className: "decision-hold", icon: Pause },
  { value: "Rejected", label: "Reject", action: "Reject", className: "decision-reject", icon: X },
] as const satisfies readonly { value: Decision; label: string; action: string; className: string; icon: unknown }[];

const timeLabel = (milliseconds: number) => {
  const seconds = Math.floor(milliseconds / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
};

export function VoiceWorkspace({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [candidate, setCandidate] = useState<CandidateMatch | null>(null);
  const [pinned, setPinned] = useState<CandidateMatch | null>(null);
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [decision, setDecision] = useState<Decision>("Shortlisted");
  const [picking, setPicking] = useState(false);
  const [typedMode, setTypedMode] = useState(false);
  const [typed, setTyped] = useState("");
  const [audio, setAudio] = useState<Recording | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);
  const [noteId, setNoteId] = useState("");
  const [busy, setBusy] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!audio) { setAudioUrl(""); return; }
    const url = URL.createObjectURL(audio.blob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audio]);

  async function process(source: { kind: "audio"; ticket: string } | { kind: "typed"; text: string }) {
    setBusy(source.kind === "audio" ? "Transcribing and matching…" : "Reading your note…");
    const data = await api<VoiceResult>("/api/voice", json("POST", { source, candidateId: pinned?.id ?? null }));
    setResult(data);
    setDecision(data.fields.decision ?? "Shortlisted");
    setCandidate(data.selected);
    setPicking(!data.selected);
  }

  async function processAudio(recording: Recording, existing: string | null = null) {
    setError("");
    setAudio(recording);
    if (recording.blob.size > MAX_FILE_SIZE) {
      setError("The recording is over 10 MB. Record a shorter note or type it instead.");
      return;
    }
    setBusy("Saving recording…");
    try {
      const receipt = existing ?? await uploadMedia(recording.blob, {
        id: recording.id, kind: "voice", size: recording.blob.size, mime: recording.mime, durationMs: recording.durationMs,
      });
      setTicket(receipt);
      await process({ kind: "audio", ticket: receipt });
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setBusy(""); }
  }

  const recorder = useRecorder((recording) => { void processAudio(recording); });

  function openVoice(match?: CandidateMatch) {
    setCandidate(match ?? null);
    setPinned(match ?? null);
    setResult(null);
    setDecision("Shortlisted");
    setPicking(false);
    setTypedMode(false);
    setTyped("");
    setTicket(null);
    setAudio(null);
    setNoteId(crypto.randomUUID());
    setError("");
    setOpen(true);
  }

  function close() {
    recorder.cancel();
    setOpen(false);
    setResult(null);
    setAudio(null);
    setTicket(null);
    setError("");
  }

  async function startRecording() {
    setError("");
    setTicket(null);
    setAudio(null);
    setBusy("Opening microphone…");
    try {
      await recorder.start((message) => { setError(message); setTypedMode(true); });
    } finally { setBusy(""); }
  }

  async function submitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!typed.trim()) { setError("Enter a note first."); return; }
    setError("");
    setTicket(null);
    setAudio(null);
    try { await process({ kind: "typed", text: typed }); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(""); }
  }

  async function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || busy) return;
    const returnToCandidates = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "candidates";
    const form = new FormData(event.currentTarget);
    const fields = { ...readResumeForm(form), ...readInternshipForm(form) };
    setError("");
    setFinishing(returnToCandidates);
    setBusy("Saving decision…");
    try {
      const saved = await api<Candidate>("/api/voice", json("PUT", {
        noteId, candidateId: candidate?.id ?? null, expectedUpdatedAt: candidate?.updatedAt,
        ticket, transcript: result.transcript, decision, fields,
      }));
      close();
      const detail = "/candidates/" + saved.id;
      if (returnToCandidates) router.replace("/candidates");
      else if (pathname !== detail) router.push(detail);
      router.refresh();
    } catch (failure) { setError((failure as Error).message); }
    finally { setFinishing(false); setBusy(""); }
  }

  const fields = result?.fields;
  const draftStart = fields?.internshipStart || candidate?.internshipStart || "";
  const extractedEnd = fields?.internshipEnd || (result && endFromDuration(draftStart, result.transcript));
  const title = !result ? "Voice note" : picking ? "Match a candidate" : "Review decision";
  const chosen = decisionOptions.find((option) => option.value === decision) ?? decisionOptions[0];

  return (
    <VoiceContext.Provider value={{ openVoice }}>
      {children}
      {open && (
        <Dialog title={title} close={close} busy={Boolean(busy)} wide={Boolean(result)}
          footer={result && fields && !picking ? (
            <>
              {error && <Alert>{error}</Alert>}
              <div className="dialog-actions">
                <button type="button" className="button secondary" disabled={!!busy} onClick={close}>Cancel</button>
                <button type="submit" form="decision-review-form" className={"button primary save-" + chosen.className} disabled={!!busy}>
                  {busy && !finishing ? <Spinner /> : <chosen.icon size={18} aria-hidden />}{busy && !finishing ? busy : chosen.action}
                </button>
                <button type="submit" form="decision-review-form" value="candidates" className="button secondary" disabled={!!busy}
                  title="Save the decision and return to Candidates">
                  {finishing ? <Spinner /> : <Check size={18} aria-hidden />}{finishing ? busy : "Done"}
                </button>
              </div>
            </>
          ) : undefined}>
          {error && (!result || picking) && <Alert>{error}</Alert>}
          {!result && (
            <div className="voice-compose">
              <p className="help-text">{pinned ? "Recording for " + pinned.candidateName + ". Say approve, shortlist, hold or reject, and add any notes." :
                "Say the candidate’s name and your decision, plus internship dates and any notes."}</p>
              {typedMode ? (
                <form className="form-stack" onSubmit={submitTyped}>
                  <label>Your note<textarea value={typed} onChange={(event) => setTyped(event.target.value)}
                    rows={5} maxLength={10000} required placeholder="Shortlist Nur Aisyah for the Data Science internship, starting 12 January 2027 for six months." /></label>
                  <div className="dialog-actions">
                    <button type="button" className="button tertiary" onClick={() => { setTypedMode(false); setError(""); }} disabled={!!busy}>
                      <Mic size={17} aria-hidden /> Use microphone
                    </button>
                    <button className="button primary" disabled={!!busy}>{busy && <Spinner />}{busy || "Read note"}</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className={"recorder-panel " + (recorder.recording ? "is-recording" : "")}>
                    <Waveform live={recorder.recording ? recorder.levels : undefined} />
                    <span className="recorder-time">{timeLabel(recorder.recording ? recorder.time : audio?.durationMs ?? 0)}</span>
                    <button className="capture-button" type="button" aria-label={recorder.recording ? "Done" : "Start recording"}
                      disabled={!!busy} onClick={recorder.recording ? recorder.stop : startRecording}>
                      {busy ? <Spinner /> : recorder.recording ? (
                        <><Square size={16} fill="currentColor" aria-hidden /><span>Done</span></>
                      ) : <Mic size={29} aria-hidden />}
                    </button>
                    <span className="record-caption" role="status">{busy || (recorder.recording ? "Recording" : "Tap to record · up to 2 minutes")}</span>
                  </div>
                  {audioUrl && !busy && <audio className="audio-player" controls src={audioUrl} />}
                  <div className="dialog-actions">
                    <button type="button" className="button tertiary" disabled={!!busy || recorder.recording}
                      onClick={() => { setTypedMode(true); setError(""); }}><Keyboard size={18} aria-hidden /> Type a note</button>
                    {audio && error && <button type="button" className="button secondary" disabled={!!busy}
                      onClick={() => processAudio(audio, ticket)}>Retry recording</button>}
                  </div>
                </>
              )}
            </div>
          )}
          {result && picking && (
            <div className="form-stack">
              <p className="help-text">{result.choices.length ? "Choose the candidate you meant."
                : fields?.candidateName ? "No match for " + fields.candidateName + "." : "The note did not include a candidate name."}</p>
              {result.choices.length > 0 && <ul className="match-list">
                {result.choices.map((match) => (
                  <li key={match.id}><button type="button" className="match-row" onClick={() => { setCandidate(match); setPicking(false); setError(""); }}>
                    <Avatar name={match.candidateName} /><span><strong>{match.candidateName}</strong>
                      <small>{[match.positionApplying, match.university].filter(Boolean).join(" · ") || "Candidate record"}</small>
                      {match.resumeSummary && <small className="match-summary">{match.resumeSummary}</small>}
                    </span>
                  </button></li>
                ))}
              </ul>}
              <div className="dialog-actions">
                <button type="button" className="button primary" onClick={() => { setCandidate(null); setPicking(false); }}>
                  <Plus size={17} aria-hidden /> Create candidate
                </button>
              </div>
            </div>
          )}
          {result && fields && !picking && (
            <form id="decision-review-form" className="form-stack" onSubmit={saveDecision} key={candidate?.id || "voice-only"}>
              <div className="voice-review-context">
                <span className="square-icon blue-icon"><AudioLines size={21} aria-hidden /></span>
                <span>{candidate ? "Matched to " + candidate.candidateName : "New candidate from note"}</span>
                {!pinned && <button type="button" className="button tertiary" onClick={() => setPicking(true)} disabled={!!busy}>Change</button>}
              </div>
              <fieldset className="decision-picker">
                <legend className="field-heading">
                  <span>Decision</span>
                  {fields.decision && <span className="voice-tag">{ticket ? "From voice" : "From your note"}</span>}
                </legend>
                <div className="decision-options">
                  {decisionOptions.map(({ value, label, className, icon: Icon }) => (
                    <label key={value} className={"decision-option " + className}>
                      <input type="radio" name="decision" value={value} checked={decision === value}
                        onChange={() => setDecision(value)} disabled={!!busy} />
                      <Icon size={17} aria-hidden /><span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <ResumeInputs value={{
                ...candidate, candidateName: candidate?.candidateName || fields.candidateName,
                positionApplying: fields.positionApplying || candidate?.positionApplying,
              }} voicePosition={!!fields.positionApplying && !!ticket} voiceName={!candidate && !!fields.candidateName && !!ticket} compact />
              <InternshipInputs value={{
                internshipStart: draftStart,
                internshipEnd: extractedEnd || candidate?.internshipEnd,
                recruiterNotes: fields.recruiterNotes || candidate?.recruiterNotes,
              }} voiceStart={!!fields.internshipStart && !!ticket} voiceEnd={!!extractedEnd && !!ticket}
              voiceNotes={!!fields.recruiterNotes && !!ticket} />
              <details className="form-details transcript"><summary>Full transcript</summary><p>{result.transcript}</p></details>
              {audioUrl && <audio className="audio-player" controls src={audioUrl} />}
            </form>
          )}
        </Dialog>
      )}
    </VoiceContext.Provider>
  );
}
