import { CandidateBrowser, ExportMenu } from "@/components/candidate-browser";
import { ServerIssue } from "@/components/ui";
import { pageViewer } from "@/lib/access";
import { listCandidates } from "@/lib/candidates";
import { AppError } from "@/lib/errors";
import { candidateMatch } from "@/lib/schemas/candidate";

export const metadata = { title: "Candidates" };

export default async function CandidatesPage() {
  await pageViewer();
  try {
    return (
      <>
        <div className="page-heading"><div><h1>Candidates</h1><p>Find applicants and manage their progress.</p></div><ExportMenu /></div>
        <CandidateBrowser candidates={(await listCandidates()).map(candidateMatch)} />
      </>
    );
  } catch (error) {
    return <ServerIssue message={error instanceof AppError ? error.message : "Drive or Sheets could not be reached. Try again in a moment."} />;
  }
}
