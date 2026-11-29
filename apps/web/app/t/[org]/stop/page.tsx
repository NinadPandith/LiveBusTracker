import { PickStop } from '@/components/rider/PickStop';

export const metadata = { title: 'Pick your stop' };

export default async function PickStopPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  return <PickStop slug={org} />;
}
