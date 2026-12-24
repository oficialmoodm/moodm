import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { getEnv } from "./config/env";

async function bootstrap() {
  const env = getEnv();
  const logger = new Logger("Bootstrap");

  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix("api/v1");
  app.enableCors({
    origin: env.WEB_ORIGIN.split(",").map((origin) => origin.trim()),
    credentials: true,
  });
  app.enableShutdownHooks();

  await app.listen(env.API_PORT);
  logger.log(
    `Social Panel API escuchando en http://localhost:${env.API_PORT}/api/v1`,
  );
}

bootstrap();
