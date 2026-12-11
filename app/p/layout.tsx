import type { Metadata } from "next";

// Proposal links are private: keep them out of search engines and don't leak the URL to other sites.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
