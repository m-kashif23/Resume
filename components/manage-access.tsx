"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { api, json } from "@/lib/browser-api";
import { teamEmail, type TeamAccess } from "@/lib/schemas/team";
import { Alert, Dialog, Spinner } from "./ui";

type Team = { owner: string; members: TeamAccess[] };

export function ManageAccess({ close }: { close: () => void }) {
  const [team, setTeam] = useState<Team | null>(null);
  const [email, setEmail] = useState("");
  const [remove, setRemove] = useState("");
  const [busy, setBusy] = useState<"loading" | "adding" | "removing" | "">("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy("loading");
    setError("");
    try { setTeam(await api<Team>("/api/manage-access", { signal })); }
    catch (failure) { if (!signal?.aborted) setError((failure as Error).message); }
    finally { if (!signal?.aborted) setBusy(""); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setNotice("");
    setError("");
    const address = teamEmail.safeParse(email);
    if (!address.success) { setError("Enter a valid email address."); return; }
    if (team?.owner === address.data || team?.members.some((member) => member.email === address.data)) {
      setError("That email already has access.");
      return;
    }
    setBusy("adding");
    try {
      setTeam(await api<Team>("/api/manage-access", json("POST", { email: address.data })));
      setEmail("");
      setNotice("Access added for " + address.data + ".");
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(""); }
  }

  async function revoke() {
    if (busy) return;
    setError("");
    setBusy("removing");
    try {
      setTeam(await api<Team>("/api/manage-access", json("DELETE", { email: remove })));
      setNotice("Access removed for " + remove + ".");
      setRemove("");
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(""); }
  }

  function cancelRemoval() {
    setError("");
    setRemove("");
  }

  return (
    <Dialog title={remove ? "Remove access?" : "Manage Access"} close={remove ? cancelRemoval : close}
      busy={busy === "adding" || busy === "removing"}>
      {error && <Alert>{error}</Alert>}
      {remove ? (
        <>
          <p className="help-text">Remove <strong>{remove}</strong> from Rizurf Hiring? Their workspace access will end.</p>
          <div className="dialog-actions">
            <button type="button" className="button secondary" onClick={cancelRemoval} disabled={!!busy}>Cancel</button>
            <button type="button" className="button danger" onClick={revoke} disabled={!!busy}>
              {busy === "removing" ? <Spinner /> : <UserMinus size={17} aria-hidden />} Remove access
            </button>
          </div>
        </>
      ) : (
        <>
          {notice && <div className="message info-message" role="status"><Check size={17} aria-hidden /><div>{notice}</div></div>}
          {busy === "loading" && <p className="access-loading help-text" role="status"><Spinner /> Loading authorised users…</p>}
          {team ? (
            <>
              <form className="form-stack access-form" onSubmit={add} noValidate>
                <label>Email address
                  <input type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)}
                    maxLength={254} required />
                </label>
                <button className="button primary" disabled={!!busy}>
                  {busy === "adding" ? <Spinner /> : <UserPlus size={17} aria-hidden />} Add access
                </button>
              </form>
              <section className="access-section" aria-labelledby="authorised-users-title">
                <h3 id="authorised-users-title">Authorised users</h3>
                <ul className="access-list">
                  <li><ShieldCheck size={20} aria-hidden /><span>{team.owner}</span><strong>Owner</strong></li>
                  {team.members.map((member) => (
                    <li key={member.email}>
                      <span>{member.email}</span>
                      <button type="button" className="button danger-quiet" aria-label={"Remove access for " + member.email}
                        onClick={() => { setNotice(""); setError(""); setRemove(member.email); }} disabled={!!busy}>
                        Remove access
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : !busy && <div className="dialog-actions">
            <button type="button" className="button secondary" onClick={() => void load()}>Try again</button>
          </div>}
        </>
      )}
    </Dialog>
  );
}
