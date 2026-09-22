export default function Loading() {
  return (
    <div style={{ display: "grid", gap: "1rem" }} aria-hidden>
      <div className="skeleton" style={{ height: "2.8rem", width: "55%" }} />
      <div className="skeleton" style={{ height: "11rem" }} />
      <div className="skeleton" style={{ height: "7.5rem" }} />
    </div>
  );
}
