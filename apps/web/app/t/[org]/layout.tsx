import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: Promise<{ org: string }> }): Promise<Metadata> {
  const { org } = await params;
  return {
    title: 'Live buses',
    manifest: `/t/${org}/manifest.webmanifest`,
  };
}

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
