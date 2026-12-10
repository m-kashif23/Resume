import { z } from "zod";

export const teamEmail = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));
export const accessChange = z.strictObject({ email: teamEmail });

export type TeamAccess = {
  email: string;
  grantedBy: string;
  grantedAt: string;
  revokedAt: string;
};
