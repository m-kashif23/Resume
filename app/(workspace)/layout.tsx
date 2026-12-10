import { pageViewer } from "@/lib/access";
import { WorkspaceShell } from "@/components/workspace-shell";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell viewer={await pageViewer()}>{children}</WorkspaceShell>;
}
