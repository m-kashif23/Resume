"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, Mic, Pause, X } from "lucide-react";
import { motion, MotionConfig } from "framer-motion";
import type { CandidateMatch } from "@/lib/schemas/candidate";
import { CandidateBrowser } from "./candidate-browser";
import { useVoice } from "./voice-workspace";
import { Waveform } from "./waveform";

export function Dashboard({ candidates }: { candidates: CandidateMatch[] }) {
  const { openVoice } = useVoice();
  const needsReview = candidates.filter((candidate) => candidate.status === "Needs review").length;
  const count = (status: CandidateMatch["status"]) => candidates.filter((item) => item.status === status).length;
  const stats = [
    { label: "Candidates", value: candidates.length },
    { label: "New applications", value: candidates.filter((item) => item.status === "New" ||
      (item.status === "Needs review" && item.applicationSubmittedAt)).length },
    { label: "Shortlisted", value: count("Shortlisted") },
    { label: "Approved", value: count("Approved") },
    { label: "On hold", value: count("On hold") },
    { label: "Rejected", value: count("Rejected") },
  ];
  return (
    <MotionConfig reducedMotion="user">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}>
        <div className="page-heading">
          <div><h1>Hiring overview</h1><p>Review applications and record decisions for the Rizurf internship programme.</p></div>
        </div>
        <section className="voice-banner" aria-labelledby="voice-banner-title">
          <div className="banner-copy">
            <p className="banner-eyebrow">Voice decisions</p>
            <h2 id="voice-banner-title">Decide by voice.</h2>
            <p>Say the candidate’s name and your decision. Rizurf matches the resume and saves the dates and notes for you.</p>
            <ul className="banner-decisions" aria-label="Decisions you can say">
              <li><Check size={15} aria-hidden /> Shortlist</li>
              <li><BadgeCheck size={15} aria-hidden /> Approve</li>
              <li><Pause size={14} aria-hidden /> Hold</li>
              <li><X size={15} aria-hidden /> Reject</li>
            </ul>
            <button type="button" className="button banner-button" onClick={() => openVoice()}><Mic size={18} aria-hidden /> Record a note</button>
          </div>
          <Waveform className="banner-wave" />
        </section>
        <dl className="stat-grid" aria-label="Pipeline summary">
          {stats.map(({ label, value }) => <div className="stat-tile" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {needsReview > 0 && (
          <Link href="/candidates" className="review-notice">
            <span>{needsReview} {needsReview === 1 ? "resume needs" : "resumes need"} review</span>
            <ArrowRight size={17} aria-hidden />
          </Link>
        )}
        <CandidateBrowser candidates={candidates} overview />
      </motion.div>
    </MotionConfig>
  );
}
