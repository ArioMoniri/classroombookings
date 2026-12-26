import { AppShell } from "@/components/shell/app-shell";
import { RouteFade } from "@/components/ui/transitions/route-fade";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <RouteFade except="/admin">{children}</RouteFade>
    </AppShell>
  );
}
