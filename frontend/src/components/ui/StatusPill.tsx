export function StatusPill({ tone, children }: { tone: 'good' | 'wait' | 'bad'; children: React.ReactNode }) {
  return (
    <span className={`pill ${tone}`}>
      <span className="dot" aria-hidden />
      {children}
    </span>
  );
}
