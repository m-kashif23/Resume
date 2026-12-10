import { AppError } from "./errors";
import { teamRows, writeTeamAccess } from "./google/index-sheet";
import { teamEmail } from "./schemas/team";

function ownerEmail() {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
}

export async function roleForEmail(email?: string | null) {
  const address = teamEmail.safeParse(email);
  if (!address.success) return null;
  if (address.data === ownerEmail()) return "admin" as const;
  const members = await teamRows();
  return members.some(({ value }) => value.email === address.data && !value.revokedAt) ? "team" as const : null;
}

export async function activeTeam() {
  const owner = ownerEmail();
  const rows = await teamRows();
  return rows.filter(({ value }) => !value.revokedAt && value.email !== owner).map(({ value }) => value)
    .sort((first, second) => first.email.localeCompare(second.email));
}

export async function addTeamAccess(email: string, actor: string) {
  if (email === ownerEmail()) throw new AppError(409, "The owner already has access.");
  const duplicate = () => new AppError(409, "That email already has access.");
  const entry = (await teamRows()).find(({ value }) => value.email === email);
  if (entry && !entry.value.revokedAt) throw duplicate();
  try {
    await writeTeamAccess({ email, grantedBy: actor, grantedAt: new Date().toISOString(), revokedAt: "" }, entry?.row);
  } catch (error) {
    if ((await teamRows()).some(({ value }) => value.email === email && !value.revokedAt)) throw duplicate();
    throw error;
  }
}

export async function removeTeamAccess(email: string) {
  if (email === ownerEmail()) throw new AppError(403, "The owner’s access cannot be removed.");
  const rows = await teamRows();
  const member = rows.find(({ value }) => value.email === email && !value.revokedAt);
  if (member) await writeTeamAccess({ ...member.value, revokedAt: new Date().toISOString() }, member.row);
}
