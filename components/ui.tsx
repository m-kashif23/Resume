"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion, MotionConfig } from "framer-motion";
import { AlertCircle, CircleHelp, LoaderCircle, X } from "lucide-react";
import type { Status } from "@/lib/schemas/candidate";

export function StatusPill({ status }: { status: Status }) {
  return <span className={"status-pill status-" + status.toLowerCase().replace(" ", "-")}><i />{status}</span>;
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]?.toUpperCase()).join("") || "?";
}

export function Avatar({ name, className = "" }: { name: string; className?: string }) {
  const palette = ["blue", "violet", "mint", "warm"];
  const shade = palette[(name.codePointAt(0) ?? 0) % palette.length];
  return <span className={"avatar avatar-" + shade + " " + className} aria-hidden>{initials(name)}</span>;
}

export function Spinner() { return <LoaderCircle size={18} className="spinner" aria-hidden />; }

export function Alert({ children }: { children: ReactNode }) {
  return <div className="message error-message" role="alert"><AlertCircle size={19} aria-hidden /><div>{children}</div></div>;
}

export function ServerIssue({ message }: { message: string }) {
  return (
    <div className="panel empty-state">
      <span className="square-icon blue-icon"><CircleHelp size={24} aria-hidden /></span>
      <h2>Couldn’t open the workspace</h2>
      <p>{message}</p>
      <button className="button secondary" onClick={() => location.reload()}>Try again</button>
    </div>
  );
}

export function Dialog({ title, children, close, busy = false, wide = false, footer }: {
  title: string; children: ReactNode; close: () => void; busy?: boolean; wide?: boolean; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    titleRef.current?.focus();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className={"sheet" + (wide ? " sheet-wide" : "") + (footer ? " sheet-with-footer" : "")}
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
      onClick={(event) => { if (!busy && event.target === event.currentTarget) close(); }}>
      <MotionConfig reducedMotion="user">
        <motion.div className="sheet-content" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 310, damping: 29 }}>
          <div className="sheet-handle" aria-hidden />
          <div className="sheet-heading">
            <h2 tabIndex={-1} ref={titleRef}>{title}</h2>
            <button type="button" className="icon-button" aria-label="Close" onClick={close} disabled={busy}>
              <X size={21} aria-hidden />
            </button>
          </div>
          {footer ? <><div className="sheet-body">{children}</div><div className="sheet-footer">{footer}</div></> : children}
        </motion.div>
      </MotionConfig>
    </dialog>
  );
}
