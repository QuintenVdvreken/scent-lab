const bar = 'animate-shimmer rounded-card bg-[linear-gradient(90deg,var(--fill),var(--surface),var(--fill))] bg-[length:200%_100%]';

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line/60 pb-4">
        <div className="space-y-2">
          <div className={`${bar} h-4 w-24`} />
          <div className={`${bar} h-8 w-56`} />
          <div className={`${bar} h-4 w-40`} />
        </div>
        <div className="flex gap-2">
          <div className={`${bar} h-[34px] w-28`} />
          <div className={`${bar} h-[34px] w-32`} />
        </div>
      </div>

      <div className="mb-4 flex gap-2 border-b border-line pb-2">
        <div className={`${bar} h-8 w-24`} />
        <div className={`${bar} h-8 w-20`} />
        <div className={`${bar} h-8 w-24`} />
        <div className={`${bar} h-8 w-28`} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${bar} h-56`} />
        <div className={`${bar} h-56`} />
      </div>
    </div>
  );
}
