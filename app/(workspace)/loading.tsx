import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return <div className="workspace-loading" role="status"><LoaderCircle className="spinner" size={24} aria-hidden /> Loading workspace…</div>;
}
