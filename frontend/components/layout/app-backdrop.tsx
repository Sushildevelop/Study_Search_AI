/** Ambient backdrop for the bright app screens: the landing aurora and grid, fixed behind the content. */
export function AppBackdrop() {
  return (
    <div aria-hidden className="app-backdrop pointer-events-none fixed inset-0 overflow-hidden">
      <div className="aurora-blob aurora-a" />
      <div className="aurora-blob aurora-b" />
      <div className="aurora-blob aurora-c" />
      <div className="landing-grid absolute inset-0" />
    </div>
  );
}
