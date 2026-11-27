import React from 'react';
import { CalendarPlus, X } from 'lucide-react';
import type { MediRiteBookingDraft } from '../types';

interface ConfirmEventModalProps {
  draft: MediRiteBookingDraft | null;
  isSubmitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmEventModal: React.FC<ConfirmEventModalProps> = ({
  draft,
  isSubmitting,
  error,
  onCancel,
  onConfirm,
}) => {
  if (!draft) return null;

  const [y, m, d] = draft.dateYYYYMMDD.split('-').map(Number);
  const [hh, mm] = draft.startHHMM.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0);
  const endDate = new Date(startDate.getTime() + draft.durationMinutes * 60 * 1000);

  const dateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(startDate);

  const timeFmt = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-medi-rite-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <CalendarPlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="confirm-medi-rite-title"
                className="font-display text-lg font-semibold text-slate-900"
              >
                Confirm Google Calendar Event
              </h2>
              <p className="text-sm text-slate-600">
                Review these appointment details before adding to your calendar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="mt-5 divide-y divide-slate-100 border-y border-slate-200 text-sm">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Calendar</dt>
            <dd className="font-medium text-slate-900 text-right">{draft.calendarName}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Event Title</dt>
            <dd className="font-medium text-slate-900 text-right">{draft.title}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Date</dt>
            <dd className="font-medium text-slate-900 text-right">{dateLabel}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Time & Duration</dt>
            <dd className="font-mono-tabular font-medium text-slate-900 text-right">
              {timeFmt.format(startDate)} – {timeFmt.format(endDate)} ({draft.durationMinutes} min)
            </dd>
          </div>
          {draft.location.trim() && (
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-500">Location</dt>
              <dd className="font-medium text-slate-900 text-right">{draft.location}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="text-slate-500">Reminder</dt>
            <dd className="font-mono-tabular font-medium text-slate-900 text-right">
              {draft.reminderMinutes} min before
            </dd>
          </div>
        </dl>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            {isSubmitting ? 'Saving Appointment...' : 'Confirm & Add Appointment'}
          </button>
        </div>
      </div>
    </div>
  );
};
