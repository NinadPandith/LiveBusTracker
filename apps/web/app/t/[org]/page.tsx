import { RiderHome } from '@/components/rider/RiderHome';

export default async function RiderPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  return <RiderHome slug={org} />;
}
