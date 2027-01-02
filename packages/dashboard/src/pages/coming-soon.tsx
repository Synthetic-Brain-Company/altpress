import { Page, PageHeader } from "@altpress/ui";

/** A page that is in the menu but not built yet. It says so, in plain words. */
export function ComingSoon({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <Page width="form">
      <PageHeader
        title={title}
        description="This screen is not built yet. It comes in a later release."
      />
      {children}
    </Page>
  );
}
