import { z } from "zod";

export const RegisterSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido")
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128, "La contraseña es demasiado larga"),
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre es demasiado largo")
    .optional(),
});

export type RegisterDto = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido")
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1, "La contraseña es requerida"),
});

export type LoginDto = z.infer<typeof LoginSchema>;
