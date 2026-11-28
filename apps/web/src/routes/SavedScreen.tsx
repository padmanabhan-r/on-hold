// Placeholder until the pwa spec's screen task builds the Saved menus and past
// calls screen. `companyId` is set on /saved/<companyId>.
export interface SavedScreenProps {
  readonly companyId: string | null;
}

export function SavedScreen({ companyId }: SavedScreenProps) {
  return (
    <main data-company-id={companyId ?? undefined}>
      <h1>Saved menus and past calls</h1>
    </main>
  );
}
