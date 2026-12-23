import type { ReactNode } from "react";
import { Header, PageTabs } from "../components/ui";

const TABS = [["history", "Einheiten"], ["calendar", "Kalender"], ["exercises", "Übungen"], ["endurance", "Ausdauer"]] as const;

/** Gemeinsamer Rahmen für alles, was zurückblickt. */
export function ProgressPage({ tab, children }: { tab: (typeof TABS)[number][0]; children: ReactNode }) {
  return (
    <div>
      <Header title="Fortschritt" />
      <PageTabs label="Fortschritt" tabs={TABS} active={tab} />
      {children}
    </div>
  );
}
