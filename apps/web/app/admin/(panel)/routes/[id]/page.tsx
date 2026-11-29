import { RouteEditor } from '@/components/admin/RouteEditor';

export default async function RouteEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteEditor routeId={id === 'new' ? null : id} />;
}
