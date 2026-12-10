import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export function roleForEmail(email?: string | null) {
  const address = email?.trim().toLowerCase();
  if (!address) return null;
  if (address === process.env.ADMIN_EMAIL?.trim().toLowerCase()) return "admin" as const;
  const allowed = (process.env.ALLOWED_EMAILS ?? "").split(/[,;\s]+/).map((entry) => entry.toLowerCase());
  return allowed.includes(address) ? "team" as const : null;
}

export function oauthConfigured() {
  return Boolean(process.env.NEXTAUTH_SECRET && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.NEXTAUTH_SECRET,
  trustHost: Boolean(process.env.NEXTAUTH_URL || process.env.VERCEL || process.env.NODE_ENV !== "production"),
  providers: [Google({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET })],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/", error: "/no-access" },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === "google" && profile?.email_verified === true && Boolean(roleForEmail(profile.email));
    },
  },
});
