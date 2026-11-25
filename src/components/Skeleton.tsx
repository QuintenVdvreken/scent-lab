export function Skeleton({ rows = 5 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading"><div className="skel" style={{ width: '40%', minHeight: 40 }} />{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" />)}</div>;
}
