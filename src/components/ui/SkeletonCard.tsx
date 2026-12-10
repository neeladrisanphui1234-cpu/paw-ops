export default function SkeletonCard() {
  return (
    <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-3">
      <div className="h-36 w-full rounded-xl skeleton-shimmer" />
      <div className="flex items-center justify-between gap-2">
        <div className="h-4 w-32 rounded-md skeleton-shimmer" />
        <div className="h-4 w-16 rounded-md skeleton-shimmer" />
      </div>
      <div className="h-3.5 w-full rounded-md skeleton-shimmer" />
      <div className="h-3.5 w-2/3 rounded-md skeleton-shimmer" />
      <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="h-9 flex-1 rounded-xl skeleton-shimmer" />
        <div className="h-9 w-24 rounded-xl skeleton-shimmer" />
      </div>
    </div>
  );
}
