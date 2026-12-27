import type { Metadata } from 'next';

// Private surface (team office / auth / app): never indexable.
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) { return children; }
