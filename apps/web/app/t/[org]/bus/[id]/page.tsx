import { BusDetail } from '@/components/rider/BusDetail';

export const metadata = { title: 'Bus' };

export default async function BusPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  return <BusDetail slug={org} busId={id} />;
}
