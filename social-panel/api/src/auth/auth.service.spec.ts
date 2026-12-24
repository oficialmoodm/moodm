import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { UserRole } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";

describe("AuthService", () => {
  const prismaMock = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  } as unknown as PrismaService;

  const jwtService = new JwtService({
    secret: "test-secret-key-for-unit-tests-only",
    signOptions: { expiresIn: "1h" },
  });

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(prismaMock, jwtService);
  });

  it("registra un cliente nuevo, hashea la contraseña y devuelve JWT", async () => {
    (prismaMock.user.findUnique as jest.Mock).mockResolvedValue(null);
    (prismaMock.user.create as jest.Mock).mockImplementation(
      async ({ data }: { data: { email: string; name: string | null; passwordHash: string; role: UserRole } }) => ({
        id: "11111111-1111-4111-8111-111111111111",
        email: data.email,
        name: data.name,
        role: data.role,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      }),
    );

    const result = await service.register({
      email: "nuevo@ejemplo.com",
      password: "Password123!",
      name: "Nuevo Cliente",
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.user.email).toBe("nuevo@ejemplo.com");
    expect(result.user.role).toBe(UserRole.CUSTOMER);

    const createCall = (prismaMock.user.create as jest.Mock).mock.calls[0][0];
    expect(createCall.data.passwordHash).not.toBe("Password123!");
    expect(
      await bcrypt.compare("Password123!", createCall.data.passwordHash),
    ).toBe(true);
  });

  it("rechaza correos duplicados con ConflictException", async () => {
    (prismaMock.user.findUnique as jest.Mock).mockResolvedValue({
      id: "existing-id",
    });

    await expect(
      service.register({
        email: "duplicado@ejemplo.com",
        password: "Password123!",
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("inicia sesión con contraseña válida", async () => {
    const hash = await bcrypt.hash("Correcta123!", 4);
    (prismaMock.user.findUnique as jest.Mock).mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      email: "demo@ejemplo.com",
      name: "Demo",
      role: UserRole.CUSTOMER,
      passwordHash: hash,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });

    const result = await service.login({
      email: "demo@ejemplo.com",
      password: "Correcta123!",
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.user.email).toBe("demo@ejemplo.com");
    expect((result.user as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it("rechaza contraseñas inválidas con UnauthorizedException", async () => {
    const hash = await bcrypt.hash("Correcta123!", 4);
    (prismaMock.user.findUnique as jest.Mock).mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      email: "demo@ejemplo.com",
      name: "Demo",
      role: UserRole.CUSTOMER,
      passwordHash: hash,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });

    await expect(
      service.login({
        email: "demo@ejemplo.com",
        password: "Incorrecta!",
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
