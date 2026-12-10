import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { roleForEmail } from "@/lib/team-access";

export function oauthConfigured() {
  return Boolean(process.env.NEXTAUTH_SECRET && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.NEXTAUTH_SECRET,
  trustHost: Boolean(process.env.NEXTAUTH_URL || process.env.VERCEL || process.env.NODE_ENV !== "production"),
  providers: [Google({
    clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authorization: { params: { scope: "openid email profile" } },
  })],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/", error: "/no-access" },
  callbacks: {
    async signIn({ account, profile }) {
      return account?.provider === "google" && profile?.email_verified === true && Boolean(await roleForEmail(profile.email));
    },
  },
});
