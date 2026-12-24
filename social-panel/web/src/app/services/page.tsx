import { StagePlaceholder } from "@/components/StagePlaceholder";

export default function ServicesPage() {
  return (
    <StagePlaceholder
      stageNumber={2}
      title="Catálogo de Servicios"
      description="Aquí los clientes verán los paquetes habilitados desde PostgreSQL, con precios calculados exclusivamente en el servidor y límites configurables."
      plannedItems={[
        "Listado en vivo desde GET /api/v1/services (solo servicios habilitados).",
        "Formulario de nueva solicitud con validación de usuario objetivo y cantidad.",
        "Cálculo transparente de subtotal en MXN verificado contra la base de datos.",
      ]}
    />
  );
}
