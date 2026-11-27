import type { CalendarEventItem, CalendarInfo, MediRiteBookingDraft, OpenSlot } from '../types';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google Calendar session expired. Please sign in again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

interface RawCalendarListEntry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

interface RawCalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  status?: string;
  htmlLink?: string;
  hangoutLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ email?: string }>;
}

export async function fetchUserCalendars(accessToken: string): Promise<CalendarInfo[]> {
  const url = new URL('https://www.googleapis.com/calendar/v3/users/me/calendarList');
  url.searchParams.set('minAccessRole', 'reader');
  url.searchParams.set('maxResults', '100');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to load calendars (${res.status}).`);
  }

  const data = (await res.json()) as { items?: RawCalendarListEntry[] };
  const items = data.items ?? [];

  return items
    .map((item) => ({
      id: item.id,
      summary: item.summaryOverride || item.summary || item.id,
      primary: Boolean(item.primary),
      backgroundColor: item.backgroundColor || '#0f766e',
      accessRole: item.accessRole,
      selected: true,
    }))
    .sort((a, b) => {
      if (a.primary && !b.primary) return -1;
      if (!a.primary && b.primary) return 1;
      return a.summary.localeCompare(b.summary);
    });
}

function parseGoogleDate(
  startObj: { dateTime?: string; date?: string } | undefined,
  endObj: { dateTime?: string; date?: string } | undefined
): { startIso: string; endIso: string; startMs: number; endMs: number; isAllDay: boolean } {
  if (startObj?.dateTime && endObj?.dateTime) {
    return {
      startIso: startObj.dateTime,
      endIso: endObj.dateTime,
      startMs: new Date(startObj.dateTime).getTime(),
      endMs: new Date(endObj.dateTime).getTime(),
      isAllDay: false,
    };
  }

  // All-day event: YYYY-MM-DD in local time
  const startDateStr = startObj?.date || new Date().toISOString().slice(0, 10);
  const endDateStr = endObj?.date || startDateStr;
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const startLocal = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0);
  const endLocal = new Date(ey, (em || 1) - 1, ed || 1, 0, 0, 0, 0);

  return {
    startIso: startLocal.toISOString(),
    endIso: endLocal.toISOString(),
    startMs: startLocal.getTime(),
    endMs: endLocal.getTime(),
    isAllDay: true,
  };
}

export async function fetchEventsAcrossCalendars(
  accessToken: string,
  calendars: CalendarInfo[],
  timeMin: Date,
  timeMax: Date
): Promise<CalendarEventItem[]> {
  const activeCalendars = calendars.filter((c) => c.selected);
  if (activeCalendars.length === 0) return [];

  const results = await Promise.all(
    activeCalendars.map(async (cal) => {
      const url = new URL(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events`
      );
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('timeMin', timeMin.toISOString());
      url.searchParams.set('timeMax', timeMax.toISOString());
      url.searchParams.set('maxResults', '100');

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (res.status === 401) {
        throw new AuthExpiredError();
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Failed to load events for "${cal.summary}" (${res.status}).`
        );
      }

      const data = (await res.json()) as { items?: RawCalendarEvent[] };
      const rawEvents = data.items ?? [];

      return rawEvents
        .filter((ev) => ev.status !== 'cancelled')
        .map((ev): CalendarEventItem => {
          const parsed = parseGoogleDate(ev.start, ev.end);
          return {
            id: `${cal.id}::${ev.id}`,
            calendarId: cal.id,
            calendarName: cal.summary,
            calendarColor: cal.backgroundColor || '#0f766e',
            title: ev.summary?.trim() || '(No title)',
            description: ev.description,
            location: ev.location,
            startIso: parsed.startIso,
            endIso: parsed.endIso,
            startMs: parsed.startMs,
            endMs: parsed.endMs,
            isAllDay: parsed.isAllDay,
            htmlLink: ev.htmlLink,
            hangoutLink: ev.hangoutLink,
            attendeesCount: ev.attendees?.length ?? 0,
            status: ev.status,
          };
        });
    })
  );

  return results
    .flat()
    .sort((a, b) => a.startMs - b.startMs);
}

export async function createMediRiteCalendarEvent(
  accessToken: string,
  draft: MediRiteBookingDraft
): Promise<{ htmlLink?: string; id: string }> {
  const [year, month, day] = draft.dateYYYYMMDD.split('-').map(Number);
  const [hour, minute] = draft.startHHMM.split(':').map(Number);

  const startDate = new Date(year, (month || 1) - 1, day || 1, hour || 9, minute || 0, 0, 0);
  const endDate = new Date(startDate.getTime() + draft.durationMinutes * 60 * 1000);

  const body = {
    summary: draft.title.trim() || 'Medi-Rite Appointment',
    location: draft.location.trim() || undefined,
    description: draft.description.trim() || undefined,
    start: {
      dateTime: startDate.toISOString(),
    },
    end: {
      dateTime: endDate.toISOString(),
    },
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: draft.reminderMinutes }],
    },
  };

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    draft.calendarId
  )}/events`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to create calendar event (${res.status}).`);
  }

  const created = (await res.json()) as { id: string; htmlLink?: string };
  return created;
}

export function computeOpenSlots(
  events: CalendarEventItem[],
  options: {
    daysAhead?: number;
    durationMinutes: number;
    clinicStartHour: number;
    clinicEndHour: number;
    preferredWindow: 'any' | 'morning' | 'afternoon';
    includeWeekends?: boolean;
  }
): OpenSlot[] {
  const {
    daysAhead = 8,
    durationMinutes,
    clinicStartHour,
    clinicEndHour,
    preferredWindow,
    includeWeekends = false,
  } = options;

  const now = new Date();
  const minLeadMs = now.getTime() + 30 * 60 * 1000; // at least 30m from now
  const bufferMs = 15 * 60 * 1000;
  const durationMs = durationMinutes * 60 * 1000;

  // Timed events block intervals; all-day events are ignored as blockers unless marked,
  // or users often have holidays/birthdays as all-day. Filter to timed events for accurate slot blocking.
  const timedBusy = events
    .filter((ev) => !ev.isAllDay)
    .map((ev) => ({
      start: ev.startMs - bufferMs,
      end: ev.endMs + bufferMs,
    }));

  const slots: OpenSlot[] = [];
  const timeFmt = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  const dayFmt = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  for (let d = 0; d < daysAhead && slots.length < 16; d++) {
    const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const dow = dayDate.getDay();
    if (!includeWeekends && (dow === 0 || dow === 6)) continue;

    let windowStartHour = clinicStartHour;
    let windowEndHour = clinicEndHour;

    if (preferredWindow === 'morning') {
      windowEndHour = Math.min(clinicEndHour, 12);
    } else if (preferredWindow === 'afternoon') {
      windowStartHour = Math.max(clinicStartHour, 12);
    }

    if (windowEndHour <= windowStartHour) continue;

    const yyyy = dayDate.getFullYear();
    const mm = String(dayDate.getMonth() + 1).padStart(2, '0');
    const dd = String(dayDate.getDate()).padStart(2, '0');
    const dateYYYYMMDD = `${yyyy}-${mm}-${dd}`;
    const dayLabel = dayFmt.format(dayDate);

    // Step in 30-minute increments within the day's window
    const startBoundary = new Date(yyyy, dayDate.getMonth(), dayDate.getDate(), windowStartHour, 0, 0).getTime();
    const endBoundary = new Date(yyyy, dayDate.getMonth(), dayDate.getDate(), windowEndHour, 0, 0).getTime();

    let daySlotCount = 0;
    for (
      let cursor = startBoundary;
      cursor + durationMs <= endBoundary && daySlotCount < 3 && slots.length < 16;
      cursor += 30 * 60 * 1000
    ) {
      if (cursor < minLeadMs) continue;
      const slotEnd = cursor + durationMs;
      const overlaps = timedBusy.some((busy) => cursor < busy.end && slotEnd > busy.start);
      if (!overlaps) {
        const startObj = new Date(cursor);
        const endObj = new Date(slotEnd);
        slots.push({
          id: `${dateYYYYMMDD}-${startObj.getHours()}-${startObj.getMinutes()}`,
          dateYYYYMMDD,
          dayLabel,
          startIso: startObj.toISOString(),
          endIso: endObj.toISOString(),
          startLabel: timeFmt.format(startObj),
          endLabel: timeFmt.format(endObj),
          durationMinutes,
        });
        daySlotCount++;
        // Jump ahead by at least 60 minutes so we offer varied times of day
        cursor += 60 * 60 * 1000 - 30 * 60 * 1000;
      }
    }
  }

  return slots;
}
