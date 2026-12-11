import { z } from "zod";
import { JobStatus } from "@prisma/client";

const optionalText = z.string().trim().max(500).optional().nullable();

export const addressCreateSchema = z.object({
  label: z.string().trim().min(1).max(40).default("Home"),
  line1: z.string().trim().min(1).max(180),
  line2: optionalText,
  landmark: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  postalCode: z.string().trim().min(3).max(16),
  country: z.string().trim().min(2).max(80).default("India"),
  isPrimary: z.boolean().default(false),
});
export const addressUpdateSchema = addressCreateSchema.partial();

export const assignmentCreateSchema = z.object({
  membershipId: z.string().cuid(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const technicianStatusSchema = z.object({
  status: z.nativeEnum(JobStatus),
  note: z.string().trim().max(1000).optional().nullable(),
}).refine((value) => ["EN_ROUTE", "IN_PROGRESS", "ON_HOLD", "COMPLETED"].includes(value.status), {
  message: "Technicians may only set EN_ROUTE, IN_PROGRESS, ON_HOLD or COMPLETED.",
  path: ["status"],
});

export const auditQuerySchema = z.object({
  entityType: z.string().trim().min(1).max(80).optional(),
  entityId: z.string().trim().min(1).max(100).optional(),
  action: z.string().trim().min(1).max(100).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
