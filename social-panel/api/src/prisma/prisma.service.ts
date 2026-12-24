import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log("Conectado a PostgreSQL correctamente.");
    } catch (error) {
      this.logger.warn(
        "No se pudo conectar a PostgreSQL al iniciar. Asegúrate de ejecutar `docker compose up -d`.",
      );
      if (error instanceof Error) {
        this.logger.debug(error.message);
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
