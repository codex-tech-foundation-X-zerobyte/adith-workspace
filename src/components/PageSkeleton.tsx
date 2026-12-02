// Shown at once while a page loads, so a click never feels dead.
export default function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" style={{ display: 'grid', gap: 18, padding: '8px 8px 40px' }}>
      <div className="sk" style={{ height: 44, width: 'min(320px,60%)' }} />
      <div className="sk" style={{ height: 18, width: 'min(480px,80%)' }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16, marginTop: 14 }}>{[0, 1, 2, 3].map((n) => <div key={n} className="sk" style={{ height: 104 }} />)}</div>
      <div className="sk" style={{ height: 280 }} />
    </div>
  );
}
