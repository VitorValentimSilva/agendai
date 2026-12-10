import type { Customer, PrismaClient } from '@prisma/client';
import { normalizeWhatsapp } from './phone.js';
import { isUniqueViolation } from './prisma-errors.js';

export interface CustomerInput {
  name: string;
  whatsapp: string;
  email?: string;
}

/**
 * Creates the customer or reuses the existing one (same WhatsApp in the same business).
 * Coming from the site (`trusted = false`) we do NOT overwrite the name/e-mail of an existing customer:
 * anyone could type someone else's WhatsApp and change their data. We only fill in
 * the e-mail if it is missing. Coming from the dashboard (`trusted = true`), the given data updates the record.
 */
export async function findOrCreateCustomer(
  prisma: Pick<PrismaClient, 'customer'>,
  businessId: string,
  input: CustomerInput,
  trusted: boolean,
): Promise<Customer> {
  const whatsapp = normalizeWhatsapp(input.whatsapp);
  const email = input.email?.toLowerCase();
  const where = { businessId_whatsapp: { businessId, whatsapp } };
  try {
    const existing = await prisma.customer.findUnique({ where });
    if (existing) {
      if (trusted) return prisma.customer.update({ where, data: { name: input.name, ...(email ? { email } : {}) } });
      if (email && !existing.email) return prisma.customer.update({ where, data: { email } });
      return existing;
    }
    return await prisma.customer.create({ data: { businessId, whatsapp, name: input.name, ...(email ? { email } : {}) } });
  } catch (error) {
    // ? Two simultaneous requests from the same customer: the second finds the record created by the first.
    if (isUniqueViolation(error)) return prisma.customer.findUniqueOrThrow({ where });
    throw error;
  }
}
