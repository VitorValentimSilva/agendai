import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AppointmentSource, AppointmentStatus, Business } from '@prisma/client';
import { PrismaService } from '../common/prisma.service.js';
import { AvailabilityService } from '../availability/availability.service.js';
import { localDayRange, toLocalDate, pickLeastBusyProfessional } from '../availability/availability.engine.js';
import { generateAppointmentCode, generateManageToken } from '../common/ids.js';
import { isBookingConflict, isNotFound, isUniqueViolation } from '../common/prisma-errors.js';
import { isValidBrazilianWhatsapp } from '../common/phone.js';
import type { SessionUser } from '../common/decorators.js';
import { env } from '../common/env.js';
import { formatLongDateTime } from '../common/dates.js';
import { appointmentInclude, type AppointmentWithRelations } from './appointment.mapper.js';
import { findOrCreateCustomer } from '../common/customers.js';
import { checkCustomerChange, checkStatusTransition } from './status-rules.js';
import { buildIcs } from './ics.js';
import { AppointmentEvents } from './appointment-events.js';
import type { CustomerInputDto } from './appointments.dto.js';

export const SLOT_TAKEN_MESSAGE = 'Ops! Esse horário acabou de ser reservado por outra pessoa. Escolha outro horário, por favor.';

export interface BookingRequest {
  business: Business;
  serviceId: string;
  professionalId: string; // * id or "any"
  startsAt: string;
  customer: CustomerInputDto;
  notes?: string;
  source: AppointmentSource;
  /** Dashboard: ignores the minimum notice and the days-ahead limit. */
  relaxed?: boolean;
  /** Creates as PENDING_PAYMENT (holds the slot until the Pix is paid) if the service has a price. */
  holdForPayment?: boolean;
  now?: Date;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly events: AppointmentEvents,
  ) {}

  async book(req: BookingRequest): Promise<AppointmentWithRelations> {
    const startsAt = new Date(req.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw new BadRequestException('Horário inválido.');
    if (!isValidBrazilianWhatsapp(req.customer.whatsapp)) {
      throw new BadRequestException('Informe um WhatsApp válido com DDD.');
    }

    const { business } = req;
    const date = toLocalDate(startsAt, business.timezone);
    const { service, slots } = await this.availability.slotsForDate(
      { business, serviceId: req.serviceId, professionalId: req.professionalId, relaxed: req.relaxed, now: req.now },
      date,
    );
    const slot = slots.find((s) => s.start.getTime() === startsAt.getTime());
    if (!slot) throw new ConflictException('Esse horário não está mais disponível. Escolha outro, por favor.');

    const candidates =
      req.professionalId === 'any' ? await this.orderByLeastBusy(slot.professionalIds, business, startsAt) : slot.professionalIds;

    const customer = await findOrCreateCustomer(this.prisma, business.id, req.customer, req.source === 'MANUAL');
    const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);

    for (const professionalId of candidates) {
      try {
        const created = await this.createWithUniqueCode({
          businessId: business.id,
          serviceId: service.id,
          professionalId,
          customerId: customer.id,
          startsAt,
          endsAt,
          priceCents: service.priceCents,
          source: req.source,
          notes: req.notes ?? null,
          status: req.holdForPayment && service.priceCents > 0 ? 'PENDING_PAYMENT' : 'SCHEDULED',
        });
        await this.events.emit('created', created);
        return created;
      } catch (error) {
        if (isBookingConflict(error)) continue; // ? someone booked first: try the next free professional
        throw error;
      }
    }
    throw new ConflictException(SLOT_TAKEN_MESSAGE);
  }

  async findByToken(token: string): Promise<AppointmentWithRelations> {
    const appointment = await this.prisma.appointment.findUnique({ where: { manageToken: token }, include: appointmentInclude });
    if (!appointment) throw new NotFoundException('Agendamento não encontrado. Confira o link recebido.');
    return appointment;
  }

  async cancelByToken(token: string, now = new Date()): Promise<AppointmentWithRelations> {
    const appointment = await this.findByToken(token);
    // * Pix not paid yet: the customer can give up at any time (frees the slot).
    if (appointment.status === 'PENDING_PAYMENT') return this.cancel(appointment.id, now, ['PENDING_PAYMENT']);
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: appointment.businessId } });
    const check = checkCustomerChange(appointment, business.cancellationPolicyHours, now);
    if (!check.ok) throw new UnprocessableEntityException(check.reason);
    return this.cancel(appointment.id, now, ['SCHEDULED', 'CONFIRMED']);
  }

  /**
   * Cancels and notifies the listeners (waitlist, Google Calendar, Pix).
   * The update is conditional (`from`): if another flow changed the status first (e.g. Pix paid while expiring),
   * nothing happens and no event is emitted — avoids cancelling a paid appointment and duplicate notices.
   */
  async cancel(
    id: string,
    now = new Date(),
    from: AppointmentStatus[] = ['SCHEDULED', 'CONFIRMED', 'PENDING_PAYMENT', 'COMPLETED', 'NO_SHOW'],
  ): Promise<AppointmentWithRelations> {
    const { count } = await this.prisma.appointment.updateMany({
      where: { id, status: { in: from } },
      data: { status: 'CANCELED', canceledAt: now },
    });
    if (count) {
      const canceled = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
      await this.events.emit('canceled', canceled);
    }
    // ? Listeners may have changed related data (e.g. a cancelled Pix charge)
    return this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  }

  /**
   * Confirms (from the WhatsApp reply or the Pix payment) only if the status is still `from`.
   * Returns null when another flow got there first (e.g. cancelled at the same moment).
   */
  async confirm(
    id: string,
    via: 'WHATSAPP' | 'PIX' | 'PAINEL',
    from: AppointmentStatus[] = ['SCHEDULED', 'PENDING_PAYMENT'],
  ): Promise<AppointmentWithRelations | null> {
    const { count } = await this.prisma.appointment.updateMany({
      where: { id, status: { in: from } },
      data: { status: 'CONFIRMED', confirmedVia: via },
    });
    if (!count) return null;
    const confirmed = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
    await this.events.emit('status-changed', confirmed);
    return confirmed;
  }

  /**
   * Reactivates a cancelled appointment (e.g. Pix paid right after expiring) if the slot is still free.
   * The exclusion constraint blocks it if someone took the slot in the meantime → returns null.
   */
  async reactivate(id: string, via: 'PIX' | 'PAINEL'): Promise<AppointmentWithRelations | null> {
    try {
      const { count } = await this.prisma.appointment.updateMany({
        where: { id, status: 'CANCELED' },
        data: { status: 'CONFIRMED', confirmedVia: via, canceledAt: null },
      });
      if (!count) return null;
    } catch (error) {
      if (isBookingConflict(error)) return null;
      throw error;
    }
    const reactivated = await this.prisma.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
    await this.events.emit('created', reactivated);
    return reactivated;
  }

  async rescheduleByToken(token: string, newStart: string, now = new Date()): Promise<AppointmentWithRelations> {
    const appointment = await this.findByToken(token);
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: appointment.businessId } });
    const check = checkCustomerChange(appointment, business.cancellationPolicyHours, now);
    if (!check.ok) throw new UnprocessableEntityException(check.reason);

    const startsAt = new Date(newStart);
    const { slots } = await this.availability.slotsForDate(
      {
        business,
        serviceId: appointment.serviceId,
        professionalId: appointment.professionalId,
        excludeAppointmentId: appointment.id,
        now,
      },
      toLocalDate(startsAt, business.timezone),
    );
    if (!slots.some((s) => s.start.getTime() === startsAt.getTime())) {
      throw new ConflictException('Esse horário não está disponível. Escolha outro, por favor.');
    }
    const duration = appointment.endsAt.getTime() - appointment.startsAt.getTime();
    try {
      const updated = await this.prisma.appointment.update({
        // * New time: the reminder must be sent again. The status is kept (a confirmed appointment or one
        // * with a paid deposit stays that way); the update is conditional so a cancelled one is not revived midway.
        where: { id: appointment.id, status: appointment.status, startsAt: appointment.startsAt },
        data: { startsAt, endsAt: new Date(startsAt.getTime() + duration), reminderSentAt: null },
        include: appointmentInclude,
      });
      await this.events.emit('rescheduled', updated);
      // * The old slot is free now (the waitlist may notify someone)
      await this.events.emit('slot-freed', appointment);
      return updated;
    } catch (error) {
      if (isBookingConflict(error)) throw new ConflictException(SLOT_TAKEN_MESSAGE);
      if (isNotFound(error)) throw new ConflictException('Este agendamento acabou de ser alterado. Atualize a página e tente de novo.');
      throw error;
    }
  }

  async icsByToken(token: string): Promise<{ filename: string; content: string }> {
    const a = await this.findByToken(token);
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: a.businessId } });
    const manageUrl = `${env.webOrigin}/meu-agendamento/${a.manageToken}`;
    const content = buildIcs({
      uid: `${a.id}@agendai.app`,
      start: a.startsAt,
      end: a.endsAt,
      summary: `${a.service.name} — ${business.name}`,
      description: [
        `Profissional: ${a.professional.name}`,
        `Quando: ${formatLongDateTime(a.startsAt, business.timezone)}`,
        `Código: ${a.code}`,
        `Gerenciar: ${manageUrl}`,
      ].join('\n'),
      location: `${business.name}, ${business.addressLine}, ${business.city} - ${business.state}`,
      url: manageUrl,
    });
    return { filename: `agendamento-${a.code}.ics`, content };
  }

  // * ---------- Dashboard ----------

  async findForUser(id: string, user: SessionUser): Promise<AppointmentWithRelations> {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, businessId: user.businessId },
      include: appointmentInclude,
    });
    if (!appointment) throw new NotFoundException('Agendamento não encontrado.');
    if (user.role === 'PROFESSIONAL' && appointment.professionalId !== user.professionalId) {
      throw new ForbiddenException('Você só pode gerenciar a sua própria agenda.');
    }
    return appointment;
  }

  async changeStatus(id: string, status: AppointmentStatus, user: SessionUser, now = new Date()) {
    const appointment = await this.findForUser(id, user);
    const check = checkStatusTransition(appointment, status, now);
    if (!check.ok) throw new UnprocessableEntityException(check.reason);
    if (status === 'CANCELED') return this.cancel(id, now, [appointment.status]);
    // ! Conditional on the status read: if the customer cancelled/paid at the same moment, do not overwrite it.
    const updated = await this.prisma.appointment
      .update({
        where: { id, status: appointment.status },
        data: { status, canceledAt: null, ...(status === 'CONFIRMED' ? { confirmedVia: 'PAINEL' } : {}) },
        include: appointmentInclude,
      })
      .catch((error: unknown) => {
        if (isNotFound(error)) throw new ConflictException('Este agendamento acabou de ser alterado. Atualize a agenda.');
        if (isBookingConflict(error)) throw new ConflictException('Esse horário já foi ocupado por outro agendamento.');
        throw error;
      });
    await this.events.emit('status-changed', updated);
    return updated;
  }

  // * ---------- Internals ----------

  private async orderByLeastBusy(ids: string[], business: Business, startsAt: Date): Promise<string[]> {
    const day = localDayRange(toLocalDate(startsAt, business.timezone), business.timezone);
    const counts = await this.prisma.appointment.groupBy({
      by: ['professionalId'],
      where: { professionalId: { in: ids }, status: { not: 'CANCELED' }, startsAt: { gte: day.start, lt: day.end } },
      _count: { _all: true },
    });
    const map = Object.fromEntries(counts.map((c) => [c.professionalId, c._count._all]));
    return pickLeastBusyProfessional(ids, map);
  }

  private async createWithUniqueCode(data: {
    businessId: string;
    serviceId: string;
    professionalId: string;
    customerId: string;
    startsAt: Date;
    endsAt: Date;
    priceCents: number;
    source: AppointmentSource;
    notes: string | null;
    status: AppointmentStatus;
  }): Promise<AppointmentWithRelations> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.prisma.appointment.create({
          data: { ...data, code: generateAppointmentCode(), manageToken: generateManageToken() },
          include: appointmentInclude,
        });
      } catch (error) {
        if (isUniqueViolation(error, 'code')) continue;
        throw error;
      }
    }
    throw new ConflictException('Não foi possível gerar o código do agendamento. Tente novamente.');
  }
}
