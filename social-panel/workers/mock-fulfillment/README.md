# Mock Fulfillment Worker

Este directorio está reservado para ejecutar el trabajador de BullMQ (`fulfillment`) como proceso independiente cuando se requiera escalar fuera del proceso principal de NestJS.

En la Etapa 3 implementaremos el motor de simulación por lotes sobre Redis + BullMQ respetando el contrato definido en `api/src/providers/fulfillment-provider.interface.ts`.
