/** Shown in place of a page this person has not been given. */
export default function AccessDenied() {
  return (
    <div className="card" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center' }}>
      <div style={{ fontSize: 32, marginBottom: 8 }}>🔒</div>
      <h3 style={{ marginBottom: 6 }}>No access</h3>
      <div style={{ color: 'var(--text2)', fontSize: 14 }}>
        You don’t have permission to view this section. Ask an admin if you need access.
      </div>
    </div>
  );
}
