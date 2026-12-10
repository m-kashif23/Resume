import { Dashboard } from "@/components/dashboard";
import { ServerIssue } from "@/components/ui";
import { pageViewer } from "@/lib/access";
import { listCandidates } from "@/lib/candidates";
import { AppError } from "@/lib/errors";
import { candidateMatch } from "@/lib/schemas/candidate";

export const metadata = { title: "Home" };

export default async function DashboardPage() {
  await pageViewer();
  try { return <Dashboard candidates={(await listCandidates()).map(candidateMatch)} />; }
  catch (error) {
    return <ServerIssue message={error instanceof AppError ? error.message : "Drive or Sheets could not be reached. Try again in a moment."} />;
  }
}
