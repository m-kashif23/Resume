import Link from "next/link";
import { AudioLines } from "lucide-react";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="Rizurf Hiring home">
      <span className="brand-mark"><AudioLines size={23} strokeWidth={2.25} aria-hidden /></span>
      <span>Rizurf <span className="brand-light">Hiring</span></span>
    </Link>
  );
}

export function GoogleLogo() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.39 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M47 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.28 5.48-4.81 7.17l7.73 6C44.37 38 47 31.86 47 24.55Z" />
      <path fill="#FBBC05" d="M10.54 28.59A14.46 14.46 0 0 1 9.75 24c0-1.6.28-3.14.79-4.59l-7.98-6.19a24.01 24.01 0 0 0 0 21.56l7.98-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.86-5.81l-7.73-6A14.45 14.45 0 0 1 24 38.5c-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  );
}
