import { notFound } from "next/navigation";
import { CandidateDetail } from "@/components/candidate-detail";
import { ServerIssue } from "@/components/ui";
import { pageViewer } from "@/lib/access";
import { candidateDetails } from "@/lib/candidates";
import { AppError } from "@/lib/errors";
import { decisionRows } from "@/lib/google/index-sheet";
import { idSchema } from "@/lib/schemas/candidate";

export const metadata = { title: "Candidate details" };

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  try {
    const [{ candidate, notes }, rows] = await Promise.all([candidateDetails(parsed.data), decisionRows(parsed.data)]);
    const decisions = rows.map(({ value }) => value).sort((first, second) => second.madeAt.localeCompare(first.madeAt));
    return <CandidateDetail candidate={candidate} notes={notes} decisions={decisions}
      timeZone={process.env.APP_TIMEZONE || "Asia/Kuala_Lumpur"} admin={viewer.role === "admin"} />;
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    return <ServerIssue message={error instanceof AppError ? error.message : "The candidate could not be loaded. Try again in a moment."} />;
  }
}
