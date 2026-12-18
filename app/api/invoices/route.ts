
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
  dueDate: z.coerce.date().nullable().optional(),
  discount: z.number().min(0).default(0),
  notes: z.string().max(3000).nullable().optional(),
  items: z.array(itemSchema).min(1).max(100),
});

const code = () =>
  `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

export async function GET(request: NextRequest) {
  const auth = await authorize(request, "invoices:read");
  if ("response" in auth) return auth.response;

  const { skip, take, page, pageSize } = pageParams(request);
  const where = tenantWhere(auth.context, {});

  const [data, total] = await prisma.$transaction([
    prisma.invoice.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { id: true, name: true } },
        items: true,
        payments: true,
      },
    }),
    prisma.invoice.count({ where }),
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
  const auth = await authorize(request, "invoices:manage");
  if ("response" in auth) return auth.response;

  const body = await readJson(request);
  if ("response" in body) return body.response;

  const parsed = schema.safeParse(body.data);
  if (!parsed.success) {
    return validationError(
      parsed.error.issues[0]?.message ?? "Invalid invoice.",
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

  const lines = parsed.data.items.map((item) => {
    const base = item.quantity * item.unitPrice;

    return {
      ...item,
      lineTotal: Number(
        (base * (1 + item.taxRate / 100)).toFixed(2),
      ),
    };
  });

  const subtotal = lines.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0,
  );

  const taxAmount = lines.reduce(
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
      const invoice = await tx.invoice.create({
        data: tenantCreateData(auth.context, {
          customerId: parsed.data.customerId,
          invoiceCode: code(),
          dueDate: parsed.data.dueDate,
          discount: parsed.data.discount,
          notes: parsed.data.notes,
          subtotal,
          taxAmount,
          total,
        }),
      });

      await tx.invoiceItem.createMany({
        data: lines.map((item) => ({
          tenantId: auth.context.tenant.id,
          invoiceId: invoice.id,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          taxRate: item.taxRate,
          lineTotal: item.lineTotal,
        })),
      });

      return tx.invoice.findFirstOrThrow({
        where: tenantWhere(auth.context, { id: invoice.id }),
        include: {
          items: true,
          customer: { select: { id: true, name: true } },
        },
      });
    });

    await writeAuditLog(
      auth.context,
      "INVOICE_CREATED",
      "Invoice",
      data.id,
    );

    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2002")) {
      return NextResponse.json(
        { error: "Invoice code conflict. Retry." },
        { status: 409 },
      );
    }

    throw error;
  }
}
