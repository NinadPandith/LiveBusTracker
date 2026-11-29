export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-surface-2 ${className}`} />;
}

export function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex h-dvh flex-col gap-3 p-4" role="status" aria-label={label}>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="flex-1" />
      <Skeleton className="h-24" />
    </div>
  );
}
