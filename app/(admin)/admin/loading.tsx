export default function Loading() {
  return (
    <div role="status" className="space-y-5 p-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading admin page…</span>
      <div className="h-9 w-48 rounded-lg bg-carbon" />
      <div className="h-16 rounded-xl bg-obsidian" />
      <div className="divide-y divide-white/10 rounded-xl bg-obsidian px-5">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex justify-between py-6">
            <div className="h-4 w-1/3 rounded bg-carbon" />
            <div className="h-4 w-20 rounded bg-carbon" />
          </div>
        ))}
      </div>
    </div>
  );
}
