import { CustomerType } from "@prisma/client";
import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

export const createCustomerSchema = z.object({
  type: z.nativeEnum(CustomerType).optional(),
  name: z.string().trim().min(2).max(150),
  email: z.union([z.string().trim().email().max(254), z.literal(""), z.null()]).optional(),
  phone: z.string().trim().min(5).max(30),
  alternatePhone: optionalText(30),
  notes: optionalText(5000),
}).strict();

export const updateCustomerSchema = z.object({
  type: z.nativeEnum(CustomerType).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  email: z.union([z.string().trim().email().max(254), z.literal(""), z.null()]).optional(),
  phone: z.string().trim().min(5).max(30).optional(),
  alternatePhone: optionalText(30),
  notes: optionalText(5000),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field must be provided.",
});

export const customerListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  isActive: z.enum(["true", "false"]).optional(),
});
