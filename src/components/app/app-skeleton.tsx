export function AppSkeleton() {
  return (
    <div className="flex h-screen flex-col" aria-busy="true">
      <div className="h-14 border-b bg-background" />
      <div className="flex-1 bg-surface" />
    </div>
  );
}
