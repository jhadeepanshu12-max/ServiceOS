import { z } from "zod";

export const registrationSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  fullName: z.string().trim().min(2).max(100),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(12)
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= 72,
      "Password must not exceed 72 UTF-8 bytes.",
    ),
  phone: z.string().trim().max(20).optional(),
});

export type RegistrationInput = z.infer<typeof registrationSchema>;
