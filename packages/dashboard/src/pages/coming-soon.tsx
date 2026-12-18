/** A page that is in the menu but not built yet. It says so, in plain words. */
export function ComingSoon({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-8 py-6">
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">{title}</h1>
      <p className="mt-2 text-[13px] text-muted">
        This screen is not built yet. It comes in a later release.
      </p>
      {children}
    </div>
  );
}
