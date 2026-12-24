import { StagePlaceholder } from "@/components/StagePlaceholder";

export default function OrdersPage() {
  return (
    <StagePlaceholder
      stageNumber={2}
      title="Historial y Seguimiento de Pedidos"
      description="Vista autenticada para que cada cliente consulte únicamente sus propios pedidos, estado de pago y progreso del motor de simulación."
      plannedItems={[
        "Aislamiento estricto por usuario (denegar acceso a pedidos ajenos).",
        "Barra de progreso de simulated_delivered vs requested_quantity (Etapa 3).",
        "Estados AWAITING_PAYMENT, PAID, PROCESSING, COMPLETED, FAILED y REFUNDED.",
      ]}
    />
  );
}
