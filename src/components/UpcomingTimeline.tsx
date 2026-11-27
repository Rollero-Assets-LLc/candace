import React, { useMemo, useState } from 'react';
import { Calendar, ExternalLink, Search, Volume2 } from 'lucide-react';
import type { CalendarEventItem, LookaheadWindow } from '../types';

interface UpcomingTimelineProps {
  events: CalendarEventItem[];
  isLoading: boolean;
  error: string | null;
  activeWindow: LookaheadWindow;
  onChangeWindow: (win: LookaheadWindow) => void;
  onRefresh: () => void;
  onReadFilteredAloud: (filteredEvents: CalendarEventItem[], windowLabel: string) => void;
  isGeneratingAudio: boolean;
}

const WINDOW_TABS: Array<{ id: LookaheadWindow; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'next_24h', label: 'Next 24h' },
  { id: 'next_48h', label: 'Next 48h' },
  { id: 'next_7d', label: 'Next 7 Days' },
];

export function filterEventsByWindow(
  events: CalendarEventItem[],
  windowType: LookaheadWindow,
  referenceDate: Date = new Date()
): { filtered: CalendarEventItem[]; label: string } {
  const startMs = referenceDate.getTime();
  let endMs = startMs + 24 * 60 * 60 * 1000;
  let label = 'the next 24 hours';

  if (windowType === 'today') {
    const endOfDay = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      23,
      59,
      59,
      999
    );
    endMs = endOfDay.getTime();
    label = 'the rest of today';
  } else if (windowType === 'next_48h') {
    endMs = startMs + 48 * 60 * 60 * 1000;
    label = 'the next 48 hours';
  } else if (windowType === 'next_7d') {
    endMs = startMs + 7 * 24 * 60 * 60 * 1000;
    label = 'the next 7 days';
  } else if (windowType === 'from_readout') {
    endMs = startMs + 24 * 60 * 60 * 1000;
    label = '24 hours from your scheduled readout';
  }

  const filtered = events.filter((ev) => ev.endMs >= startMs && ev.startMs <= endMs);
  return { filtered, label };
}

export const UpcomingTimeline: React.FC<UpcomingTimelineProps> = ({
  events,
  isLoading,
  error,
  activeWindow,
  onChangeWindow,
  onRefresh,
  onReadFilteredAloud,
  isGeneratingAudio,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const { filtered: windowedEvents, label: windowLabel } = useMemo(
    () => filterEventsByWindow(events, activeWindow),
    [events, activeWindow]
  );

  const visibleEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return windowedEvents;
    return windowedEvents.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        ev.calendarName.toLowerCase().includes(q) ||
        (ev.location && ev.location.toLowerCase().includes(q))
    );
  }, [windowedEvents, searchQuery]);

  const groupedByDay = useMemo(() => {
    const dayFmt = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of visibleEvents) {
      const key = dayFmt.format(new Date(ev.startMs));
      const existing = map.get(key) ?? [];
      existing.push(ev);
      map.set(key, existing);
    }
    return Array.from(map.entries());
  }, [visibleEvents]);

  const timeFmt = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Upcoming Appointments Across Calendars
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Showing {visibleEvents.length} appointment{visibleEvents.length === 1 ? '' : 's'} for{' '}
            {windowLabel}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5">
            {WINDOW_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeWindow(tab.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeWindow === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onReadFilteredAloud(visibleEvents, windowLabel)}
            disabled={isGeneratingAudio || isLoading}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
          >
            <Volume2 className="h-3.5 w-3.5" />
            {isGeneratingAudio ? 'Preparing...' : 'Read This List'}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title, calendar, or location..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
          />
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {isLoading ? 'Syncing...' : 'Sync Calendars'}
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading && events.length === 0 ? (
        <div className="mt-5 space-y-3" aria-busy="true">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 border-b border-slate-100 py-3"
            >
              <div className="space-y-2 flex-1">
                <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-72 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : groupedByDay.length === 0 ? (
        <div className="mt-5 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
          <Calendar className="mx-auto h-5 w-5 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            No appointments scheduled in {windowLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try expanding the window to Next 7 Days or check that your calendars are toggled on in the sidebar.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {groupedByDay.map(([dayLabel, dayEvents]) => (
            <div key={dayLabel}>
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 pb-2 border-b border-slate-200">
                {dayLabel}
              </h3>
              <div className="divide-y divide-slate-100">
                {dayEvents.map((ev) => {
                  const durationMin = Math.max(1, Math.round((ev.endMs - ev.startMs) / 60000));
                  const timeStr = ev.isAllDay
                    ? 'All day'
                    : `${timeFmt.format(new Date(ev.startMs))} – ${timeFmt.format(
                        new Date(ev.endMs)
                      )}`;
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3 transition-colors hover:bg-slate-50/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: ev.calendarColor }}
                            aria-hidden="true"
                          />
                          <p className="truncate text-sm font-medium text-slate-900">
                            {ev.title}
                          </p>
                        </div>

                        <p className="mt-1 pl-5 text-xs text-slate-500">
                          <span>{ev.calendarName}</span>
                          {ev.location && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              <span>{ev.location}</span>
                            </>
                          )}
                          {ev.attendeesCount > 0 && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono-tabular">
                                {ev.attendeesCount} attendee{ev.attendeesCount === 1 ? '' : 's'}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="font-mono-tabular text-xs font-medium text-slate-900">
                            {timeStr}
                          </p>
                          {!ev.isAllDay && (
                            <p className="font-mono-tabular text-xs text-slate-500">
                              {durationMin} min
                            </p>
                          )}
                        </div>
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${ev.title} in Google Calendar`}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
