const bar = 'mb-3 min-h-12 animate-shimmer rounded-card bg-[linear-gradient(90deg,var(--fill),var(--surface),var(--fill))] bg-[length:200%_100%]';

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className={`${bar} w-2/5`} style={{ minHeight: 40 }} />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={bar} />
      ))}
    </div>
  );
}
