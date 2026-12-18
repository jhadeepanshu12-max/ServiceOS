
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { tenantCreateData, tenantWhere } from "@/lib/auth/tenant-scope";
import {
  authorize,
  readJson,
  validationError,
  pageParams,
  isPrismaCode,
} from "@/lib/api/route-helpers";
import { writeAuditLog } from "@/lib/modules/audit";

const itemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.number().positive().max(100000),
  unitPrice: z.number().min(0).max(100000000),
  taxRate: z.number().min(0).max(100).default(0),
});

const schema = z.object({
  customerId: z.string().min(1),
  validUntil: z.coerce.date().nullable().optional(),
  discount: z.number().min(0).default(0),
  notes: z.string().max(3000).nullable().optional(),
  items: z.array(itemSchema).min(1).max(100),
});

const code = () =>
  `QUO-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "quotations:read");
  if ("response" in auth) return auth.response;

  const { skip, take, page, pageSize } = pageParams(request);
  const where = tenantWhere(auth.context, {});

  const [data, total] = await prisma.$transaction([
    prisma.quotation.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { id: true, name: true } },
        items: true,
      },
    }),
    prisma.quotation.count({ where }),
  ]);

  return NextResponse.json({
    data,
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.ceil(total / pageSize),
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request, "quotations:manage");
  if ("response" in auth) return auth.response;

  const body = await readJson(request);
  if ("response" in body) return body.response;

  const parsed = schema.safeParse(body.data);
  if (!parsed.success) {
    return validationError(
      parsed.error.issues[0]?.message ?? "Invalid quotation.",
    );
  }

  const customer = await prisma.customer.findFirst({
    where: tenantWhere(auth.context, {
      id: parsed.data.customerId,
      isActive: true,
    }),
    select: { id: true },
  });

  if (!customer) {
    return NextResponse.json(
      { error: "Customer not found." },
      { status: 400 },
    );
  }

  const calculations = parsed.data.items.map((item) => {
    const base = item.quantity * item.unitPrice;
    const tax = (base * item.taxRate) / 100;

    return {
      ...item,
      lineTotal: Number((base + tax).toFixed(2)),
    };
  });

  const subtotal = calculations.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0,
  );

  const taxAmount = calculations.reduce(
    (sum, item) =>
      sum + (item.quantity * item.unitPrice * item.taxRate) / 100,
    0,
  );

  const total = Math.max(
    0,
    Number((subtotal + taxAmount - parsed.data.discount).toFixed(2)),
  );

  try {
    const data = await prisma.$transaction(async (tx) => {
      const quotation = await tx.quotation.create({
        data: tenantCreateData(auth.context, {
          customerId: parsed.data.customerId,
          quoteCode: code(),
          validUntil: parsed.data.validUntil,
          discount: parsed.data.discount,
          notes: parsed.data.notes,
          subtotal,
          taxAmount,
          total,
        }),
      });

      await tx.quoteItem.createMany({
        data: calculations.map((item) => ({
          tenantId: auth.context.tenant.id,
          quotationId: quotation.id,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          taxRate: item.taxRate,
          lineTotal: item.lineTotal,
        })),
      });

      return tx.quotation.findFirstOrThrow({
        where: tenantWhere(auth.context, { id: quotation.id }),
        include: {
          items: true,
          customer: { select: { id: true, name: true } },
        },
      });
    });

    await writeAuditLog(
      auth.context,
      "QUOTATION_CREATED",
      "Quotation",
      data.id,
    );

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) {
      return NextResponse.json(
        { error: "Quotation code conflict. Retry." },
        { status: 409 },
      );
    }

    throw error;
  }
}
