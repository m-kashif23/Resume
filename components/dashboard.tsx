"use client";

import Link from "next/link";
import { ArrowUpRight, Check, FilePlus2, Inbox, Mic, Upload, Users } from "lucide-react";
import { motion, MotionConfig } from "framer-motion";
import type { CandidateMatch } from "@/lib/schemas/candidate";
import { CandidateBrowser } from "./candidate-browser";
import { useVoice } from "./voice-workspace";
import { Waveform } from "./waveform";

export function Dashboard({ candidates }: { candidates: CandidateMatch[] }) {
  const { openVoice } = useVoice();
  const needsReview = candidates.filter((candidate) => candidate.status === "Needs review").length;
  const stats = [
    { label: "Total candidates", value: candidates.length, icon: Users },
    { label: "New applications", value: candidates.filter((item) => item.status === "New" ||
      (item.status === "Needs review" && item.applicationSubmittedAt)).length, icon: Inbox },
    { label: "Shortlisted", value: candidates.filter((item) => item.status === "Shortlisted").length, icon: Check },
  ];
  return (
    <MotionConfig reducedMotion="user">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }}>
        <div className="page-heading">
          <div><h1>Hiring overview</h1><p>Review applicants and build your internship shortlist.</p></div>
          <Link href="/upload" className="button primary"><Upload size={18} aria-hidden /> Upload resumes</Link>
        </div>
        <div className="overview-grid">
          <section className="voice-banner" aria-labelledby="voice-banner-title">
            <div className="banner-pattern" aria-hidden /><Waveform className="banner-wave" />
            <div className="banner-copy">
              <span className="square-icon banner-icon"><Mic size={23} aria-hidden /></span>
              <h2 id="voice-banner-title">Shortlist by voice</h2>
              <p>Say who you want to shortlist. Rizurf will match the resume and fill in the form.</p>
              <button type="button" className="button banner-button" onClick={() => openVoice()}><Mic size={18} aria-hidden /> Record a note</button>
            </div>
          </section>
          <section className="panel stats-panel" aria-label="Pipeline summary">
            <h2>Internship pipeline</h2>
            <dl>
              {stats.map(({ label, value, icon: Icon }) => <div className="stat-row" key={label}>
                <dt><span className="square-icon blue-icon"><Icon size={18} aria-hidden /></span>{label}</dt>
                <dd>{value}</dd>
              </div>)}
            </dl>
          </section>
        </div>
        {needsReview > 0 && (
          <Link href="/candidates" className="review-notice">
            <FilePlus2 size={20} aria-hidden /><span>{needsReview} {needsReview === 1 ? "resume needs" : "resumes need"} review</span>
            <ArrowUpRight size={17} aria-hidden />
          </Link>
        )}
        <CandidateBrowser candidates={candidates} overview />
      </motion.div>
    </MotionConfig>
  );
}
