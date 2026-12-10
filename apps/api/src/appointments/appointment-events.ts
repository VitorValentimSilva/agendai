import { Injectable, Logger } from '@nestjs/common';
import type { AppointmentWithRelations } from './appointment.mapper.js';

/** `slot-freed`: the old slot of a reschedule became free (the appointment stays active). */
export type AppointmentEvent = 'created' | 'rescheduled' | 'status-changed' | 'canceled' | 'slot-freed';

/** Reacts to appointment changes (waitlist, Google Calendar...). */
export interface AppointmentListener {
  onAppointmentEvent(event: AppointmentEvent, appointment: AppointmentWithRelations): Promise<void>;
}

/**
 * Simple appointment event bus. Listeners are awaited (on serverless, "detached"
 * work can be cut off when the response ends), but a failing listener
 * never breaks the main operation — it is only logged.
 */
@Injectable()
export class AppointmentEvents {
  private readonly logger = new Logger(AppointmentEvents.name);
  private readonly listeners: AppointmentListener[] = [];

  register(listener: AppointmentListener): void {
    this.listeners.push(listener);
  }

  async emit(event: AppointmentEvent, appointment: AppointmentWithRelations): Promise<void> {
    for (const listener of this.listeners) {
      try {
        await listener.onAppointmentEvent(event, appointment);
      } catch (error) {
        this.logger.error(`Falha ao processar evento "${event}" do agendamento ${appointment.id}`, error as Error);
      }
    }
  }
}
