import { StagePlaceholder } from "@/components/StagePlaceholder";

export default function CheckoutPage() {
  return (
    <StagePlaceholder
      stageNumber={4}
      title="Checkout de Pruebas (Sandbox)"
      description="Flujo de pago simulado con firma HMAC en webhooks, protección contra eventos duplicados y transición atómica de pedido pagado a cola de procesamiento."
      plannedItems={[
        "Creación de sesión de checkout en POST /api/v1/payments/checkout.",
        "Confirmación mediante webhook verificado en POST /api/v1/webhooks/payments.",
        "Idempotencia garantizada por payment_events.provider_event_id.",
      ]}
    />
  );
}
