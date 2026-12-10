"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronDown, Download, FileSpreadsheet, GraduationCap, Search, Users } from "lucide-react";
import { showDate } from "@/lib/dates";
import { normalized } from "@/lib/matching";
import { PIPELINE, type CandidateMatch, type Status } from "@/lib/schemas/candidate";
import { Avatar, StatusPill } from "./ui";

type Tab = "All" | Status;

export function ExportMenu() {
  return (
    <details className="export-menu">
      <summary className="button secondary"><Download size={17} aria-hidden /> Export shortlist <ChevronDown size={15} aria-hidden /></summary>
      <div className="action-menu">
        <a href="/api/export?format=csv" download><Download size={17} aria-hidden /> Download CSV</a>
        <a href="/api/export?format=xlsx" download><FileSpreadsheet size={17} aria-hidden /> Download Excel</a>
      </div>
    </details>
  );
}

function CandidateCard({ candidate }: { candidate: CandidateMatch }) {
  const { id, candidateName, positionApplying, university, status, internshipStart, internshipEnd } = candidate;
  return (
    <Link className="candidate-card panel" href={"/candidates/" + id}>
      <div className="candidate-card-top"><Avatar name={candidateName} /><StatusPill status={status} /></div>
      <div className="candidate-card-name"><h3>{candidateName}</h3><ArrowUpRight size={17} aria-hidden /></div>
      <p className="candidate-position">{positionApplying || "Position unspecified"}</p>
      {university && <p className="card-metadata"><GraduationCap size={16} aria-hidden /> {university}</p>}
      {(internshipStart || internshipEnd) && <p className="card-metadata"><CalendarDays size={15} aria-hidden />
        {[showDate(internshipStart), showDate(internshipEnd)].filter(Boolean).join(" – ")}</p>}
    </Link>
  );
}

export function CandidateBrowser({ candidates, overview = false }: { candidates: CandidateMatch[]; overview?: boolean }) {
  const [tab, setTab] = useState<Tab>("All");
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("");
  const [month, setMonth] = useState("");
  const [showAll, setShowAll] = useState(!overview);
  const positions = useMemo(() => [...new Set(candidates.map((item) => item.positionApplying).filter(Boolean))].sort(), [candidates]);
  const months = useMemo(() => [...new Set(candidates.map((item) => item.internshipStart.slice(0, 7)).filter(Boolean))].sort(), [candidates]);
  const tabs: Tab[] = ["All", ...PIPELINE];
  if (candidates.some((item) => item.status === "Needs review")) tabs.push("Needs review");
  const tokens = normalized(query).split(" ").filter(Boolean);
  const filtered = candidates.filter((item) => {
    const search = normalized([item.candidateName, item.email, item.positionApplying, ...item.skills].join(" "));
    return (tab === "All" || item.status === tab) && (!position || item.positionApplying === position) &&
      (!month || item.internshipStart.startsWith(month)) && tokens.every((token) => search.includes(token));
  });
  const visible = showAll ? filtered : filtered.slice(0, 6);

  function clear() { setQuery(""); setPosition(""); setMonth(""); setTab("All"); }

  return (
    <section className="candidate-browser" aria-label="Candidate list">
      {overview && <div className="section-heading"><div><h2>Candidates</h2><p>Search and review your internship pipeline.</p></div><ExportMenu /></div>}
      <div className="filters">
        <div className="segmented" aria-label="Candidate status">
          {tabs.map((item) => (
            <button key={item} aria-pressed={item === tab} type="button" onClick={() => setTab(item)}>
              {item} <span>{item === "All" ? candidates.length : candidates.filter((candidate) => candidate.status === item).length}</span>
            </button>
          ))}
        </div>
        <div className="filter-inputs">
          <label className="search-box"><Search size={18} aria-hidden />
            <input type="search" aria-label="Search candidates" placeholder="Search candidates" value={query}
              onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="select-wrap">
            <select aria-label="Filter by position" value={position} onChange={(event) => setPosition(event.target.value)}>
              <option value="">All positions</option>{positions.map((role) => <option key={role}>{role}</option>)}
            </select><ChevronDown size={16} aria-hidden />
          </label>
          <label className="select-wrap">
            <select aria-label="Filter by start month" value={month} onChange={(event) => setMonth(event.target.value)}>
              <option value="">Any start month</option>
              {months.map((value) => <option key={value} value={value}>{new Intl.DateTimeFormat("en-GB", {
                month: "long", year: "numeric", timeZone: "UTC",
              }).format(new Date(value + "-01T00:00:00Z"))}</option>)}
            </select><ChevronDown size={16} aria-hidden />
          </label>
        </div>
      </div>
      {visible.length ? (
        <>
          <div className="candidate-grid">{visible.map((candidate) => <CandidateCard candidate={candidate} key={candidate.id} />)}</div>
          {visible.length < filtered.length && <button type="button" className="button secondary show-more" onClick={() => setShowAll(true)}>
            Show all {filtered.length} candidates
          </button>}
        </>
      ) : (
        <div className="panel empty-state">
          <span className="square-icon blue-icon"><Users size={24} aria-hidden /></span>
          <h3>{candidates.length ? "No matching candidates" : "No candidates yet"}</h3>
          <p>{candidates.length ? "Try a different search or clear the filters."
            : "Share the application page with applicants. Their resumes will appear here for review."}</p>
          {candidates.length ? <button className="button secondary" onClick={clear}>Clear filters</button>
            : <Link className="button secondary" href="/apply">Open application page</Link>}
        </div>
      )}
    </section>
  );
}
