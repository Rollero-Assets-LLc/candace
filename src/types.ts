export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export type LookaheadWindow = 'today' | 'next_24h' | 'next_48h' | 'next_7d' | 'from_readout';

export interface CalendarInfo {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
  selected: boolean;
}

export interface CalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  title: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  startMs: number;
  endMs: number;
  isAllDay: boolean;
  htmlLink?: string;
  hangoutLink?: string;
  attendeesCount: number;
  status?: string;
}

export interface ReadoutSchedule {
  id: string;
  label: string;
  timeHHMM: string; // 24-hour HH:MM
  repeatDaily: boolean;
  targetDateYYYYMMDD?: string; // used when repeatDaily is false
  lookahead: LookaheadWindow;
  voice: VoiceName;
  includeMediRiteReminder: boolean;
  enabled: boolean;
  lastTriggeredKey?: string;
}

export interface OpenSlot {
  id: string;
  dateYYYYMMDD: string;
  dayLabel: string;
  startIso: string;
  endIso: string;
  startLabel: string;
  endLabel: string;
  durationMinutes: number;
}

export interface MediRiteConfig {
  clinicName: string;
  phoneNumber: string;
  appointmentType: string;
  durationMinutes: number;
  notes: string;
  preferredWindow: 'any' | 'morning' | 'afternoon';
  clinicStartHour: number;
  clinicEndHour: number;
}

export interface MediRiteBookingDraft {
  calendarId: string;
  calendarName: string;
  title: string;
  dateYYYYMMDD: string;
  startHHMM: string;
  durationMinutes: number;
  location: string;
  description: string;
  reminderMinutes: number;
}
