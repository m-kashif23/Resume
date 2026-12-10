import { UploadWorkspace } from "@/components/upload-workspace";
import { ServerIssue } from "@/components/ui";
import { pageViewer } from "@/lib/access";
import { candidateDetails } from "@/lib/candidates";
import { AppError } from "@/lib/errors";
import { idSchema } from "@/lib/schemas/candidate";

export const metadata = { title: "Upload resumes" };

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  await pageViewer();
  const { draft } = await searchParams;
  const parsed = idSchema.safeParse(draft);
  if (!parsed.success) return <UploadWorkspace />;
  try {
    const { candidate } = await candidateDetails(parsed.data);
    return <UploadWorkspace key={parsed.data} initial={candidate.status === "Needs review" ? candidate : undefined} />;
  } catch (error) {
    return <ServerIssue message={error instanceof AppError ? error.message : "The draft could not be loaded. Try again in a moment."} />;
  }
}
