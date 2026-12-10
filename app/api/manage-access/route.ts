import { requireViewer } from "@/lib/access";
import { errorResponse, readJson } from "@/lib/errors";
import { accessChange } from "@/lib/schemas/team";
import { activeTeam, addTeamAccess, removeTeamAccess } from "@/lib/team-access";

export async function GET(request: Request) {
  try {
    const owner = await requireViewer(request, true);
    return Response.json({ owner: owner.email, members: await activeTeam() }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const owner = await requireViewer(request, true);
    const { email } = await readJson(request, accessChange);
    await addTeamAccess(email, owner.email);
    return Response.json({ owner: owner.email, members: await activeTeam() }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    const owner = await requireViewer(request, true);
    const { email } = await readJson(request, accessChange);
    await removeTeamAccess(email);
    return Response.json({ owner: owner.email, members: await activeTeam() });
  } catch (error) { return errorResponse(error); }
}
