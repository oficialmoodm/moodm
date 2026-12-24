import { StagePlaceholder } from "@/components/StagePlaceholder";

export default function AdminPage() {
  return (
    <StagePlaceholder
      stageNumber={5}
      title="Panel de Administración"
      description="Consola protegida por rol ADMIN para supervisar métricas, administrar catálogo, pausar o reanudar el motor simulado y auditar transacciones."
      plannedItems={[
        "Protegido por JwtAuthGuard + RolesGuard(UserRole.ADMIN).",
        "Gestión de servicios, filtros de pedidos y supervisión de clientes.",
        "Control del Mock Fulfillment Engine, reintentos y registros de auditoría.",
      ]}
    />
  );
}
