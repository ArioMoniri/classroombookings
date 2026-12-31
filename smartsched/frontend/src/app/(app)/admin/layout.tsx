import { AdminGate } from "@/components/admin/admin-gate";
import { RouteFade } from "@/components/ui/transitions/route-fade";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminGate>
      <RouteFade>{children}</RouteFade>
    </AdminGate>
  );
}
