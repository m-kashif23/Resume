"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Check, Pause, X } from "lucide-react";
import { api, json } from "@/lib/browser-api";
import type { Candidate, Decision, HiringDecision } from "@/lib/schemas/candidate";
import { Alert, Spinner } from "./ui";

const actions = [
  { status: "Shortlisted", title: "Shortlist", icon: Check, style: "secondary" },
  { status: "Approved", title: "Approve", icon: BadgeCheck, style: "primary" },
  { status: "On hold", title: "Put on hold", icon: Pause, style: "secondary" },
  { status: "Rejected", title: "Reject", icon: X, style: "danger-quiet" },
] as const;

export function CandidateDecisions({ candidate, decisions, timeZone }: {
  candidate: Candidate; decisions: HiringDecision[]; timeZone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState("");
  const [savedRevision, setSavedRevision] = useState<string | null>(null);
  const updating = savedRevision === candidate.updatedAt;
  const format = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  async function decide(status: Decision) {
    if (busy || updating) return;
    setError("");
    setSavedRevision(null);
    setBusy(status);
    try {
      await api("/api/candidates/" + candidate.id + "/decision", json("POST", { status, expectedUpdatedAt: candidate.updatedAt }));
      setSavedRevision(candidate.updatedAt);
      router.refresh();
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(null); }
  }

  return (
    <section className="panel detail-panel" aria-labelledby="candidate-decision-heading">
      <h2 id="candidate-decision-heading">Hiring decision</h2>
      <div className="candidate-actions">
        {actions.map(({ status, title, icon: Icon, style }) => (
          <button key={status} type="button" className={"button " + style}
            disabled={!!busy || updating || candidate.status === status} onClick={() => void decide(status)}>
            {busy === status ? <Spinner /> : <Icon size={17} aria-hidden />}{title}
          </button>
        ))}
      </div>
      {error && <Alert>{error}</Alert>}
      {savedRevision && <p className="decision-notice" role="status">Decision saved.</p>}
      <h3>Decision history</h3>
      {decisions.length ? (
        <ol className="decision-history" aria-label="Decision history">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <strong>{decision.previousStatus && decision.previousStatus !== decision.status
                ? decision.previousStatus + " → " + decision.status : decision.status + " recorded"}</strong>
              <small>{decision.madeBy} · <time dateTime={decision.madeAt}>{format.format(new Date(decision.madeAt))}</time></small>
            </li>
          ))}
        </ol>
      ) : <p>No decisions recorded yet.</p>}
    </section>
  );
}
