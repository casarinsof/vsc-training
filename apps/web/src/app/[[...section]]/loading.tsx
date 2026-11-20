export default function Loading() {
  return (
    <div className="content" aria-busy="true" aria-label="Caricamento">
      <div className="skeleton" style={{ width: 220, height: 38, marginBottom: 28 }} />
      <div className="panel">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton" style={{ height: 52, marginBottom: 10 }} />
        ))}
      </div>
    </div>
  );
}
