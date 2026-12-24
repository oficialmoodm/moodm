import "dotenv/config";
import { PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminPasswordHash = await bcrypt.hash("Admin1234!", 12);
  const customerPasswordHash = await bcrypt.hash("Cliente1234!", 12);

  await prisma.user.upsert({
    where: { email: "admin@socialpanel.local" },
    update: {},
    create: {
      email: "admin@socialpanel.local",
      name: "Administrador Demo",
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
    },
  });

  await prisma.user.upsert({
    where: { email: "demo@socialpanel.local" },
    update: {},
    create: {
      email: "demo@socialpanel.local",
      name: "Cliente Demo",
      passwordHash: customerPasswordHash,
      role: UserRole.CUSTOMER,
    },
  });

  const defaultServices = [
    {
      code: "SIM-REACH-STD",
      name: "Campaña de Alcance (Simulador Estándar)",
      description:
        "Paquete de prueba para el motor simulado. Procesa unidades por lotes locales sin conectarse a Instagram.",
      category: "simulation",
      priceCents: BigInt(10000), // $100.00 MXN por cada 1,000 unidades
      unitQuantity: 1000,
      minQuantity: 100,
      maxQuantity: 10000,
      currency: "MXN",
      providerKey: "mock-fulfillment",
      enabled: true,
    },
    {
      code: "SIM-PROMO-FAST",
      name: "Impulso de Perfil (Simulador Rápido)",
      description:
        "Simulación de alta velocidad para probar colas de BullMQ, reintentos y métricas en el dashboard.",
      category: "simulation",
      priceCents: BigInt(18000), // $180.00 MXN por cada 1,000 unidades
      unitQuantity: 1000,
      minQuantity: 100,
      maxQuantity: 10000,
      currency: "MXN",
      providerKey: "mock-fulfillment",
      enabled: true,
    },
    {
      code: "SIM-AUDIT-PACK",
      name: "Paquete Corporativo (Simulador Gradual)",
      description:
        "Entrega simulada gradual en múltiples lotes para validar pausa, reanudación y reembolsos.",
      category: "simulation",
      priceCents: BigInt(25000), // $250.00 MXN por cada 1,000 unidades
      unitQuantity: 1000,
      minQuantity: 500,
      maxQuantity: 10000,
      currency: "MXN",
      providerKey: "mock-fulfillment",
      enabled: true,
    },
  ];

  for (const svc of defaultServices) {
    await prisma.service.upsert({
      where: { code: svc.code },
      update: {
        name: svc.name,
        description: svc.description,
        priceCents: svc.priceCents,
        unitQuantity: svc.unitQuantity,
        minQuantity: svc.minQuantity,
        maxQuantity: svc.maxQuantity,
        enabled: svc.enabled,
      },
      create: svc,
    });
  }

  console.log("Seed completado: usuarios demo y servicios simulados creados.");
}

main()
  .catch((error) => {
    console.error("Error ejecutando seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
