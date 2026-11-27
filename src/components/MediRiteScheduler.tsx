import React, { useEffect, useState } from 'react';
import { CalendarCheck, Check, Copy, FileText, Phone, Volume2 } from 'lucide-react';
import type {
  CalendarInfo,
  MediRiteBookingDraft,
  MediRiteConfig,
  OpenSlot,
  VoiceName,
} from '../types';

interface MediRiteSchedulerProps {
  calendars: CalendarInfo[];
  openSlots: OpenSlot[];
  config: MediRiteConfig;
  voiceName: VoiceName;
  userName: string;
  onUpdateConfig: (next: MediRiteConfig) => void;
  onRequestConfirmBooking: (draft: MediRiteBookingDraft) => void;
  onSpeakText: (text: string, label: string) => void;
  lastCreatedLink: string | null;
}

const APPOINTMENT_TYPES = [
  'Prescription Consultation',
  'Lab Work / Blood Draw',
  'Vaccination / Immunization',
  'Routine Checkup',
  'Medication Review',
  'Follow-up Visit',
];

export const MediRiteScheduler: React.FC<MediRiteSchedulerProps> = ({
  calendars,
  openSlots,
  config,
  userName,
  onUpdateConfig,
  onRequestConfirmBooking,
  onSpeakText,
  lastCreatedLink,
}) => {
  const writableCalendars = calendars.filter(
    (c) => c.accessRole === 'owner' || c.accessRole === 'writer' || c.primary
  );
  const calendarChoices = writableCalendars.length > 0 ? writableCalendars : calendars;

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [targetCalendarId, setTargetCalendarId] = useState<string>(
    () => calendarChoices.find((c) => c.primary)?.id || calendarChoices[0]?.id || 'primary'
  );
  const [eventTitle, setEventTitle] = useState(`Medi-Rite — ${config.appointmentType}`);
  const [dateYYYYMMDD, setDateYYYYMMDD] = useState(() => {
    const first = openSlots[0];
    if (first) return first.dateYYYYMMDD;
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(
      tomorrow.getDate()
    ).padStart(2, '0')}`;
  });
  const [startHHMM, setStartHHMM] = useState('10:00');
  const [reminderMinutes, setReminderMinutes] = useState(30);
  const [location, setLocation] = useState(config.clinicName);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const [callScript, setCallScript] = useState<string | null>(null);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);

  useEffect(() => {
    if (calendarChoices.length > 0 && !calendarChoices.some((c) => c.id === targetCalendarId)) {
      setTargetCalendarId(calendarChoices.find((c) => c.primary)?.id || calendarChoices[0].id);
    }
  }, [calendarChoices, targetCalendarId]);

  const handleSelectSlot = (slot: OpenSlot) => {
    setSelectedSlotId(slot.id);
    setDateYYYYMMDD(slot.dateYYYYMMDD);
    const startDt = new Date(slot.startIso);
    const hh = String(startDt.getHours()).padStart(2, '0');
    const mm = String(startDt.getMinutes()).padStart(2, '0');
    setStartHHMM(`${hh}:${mm}`);
    setEventTitle(`Medi-Rite — ${config.appointmentType}`);
    setLocation(config.clinicName);
  };

  const handleCopyPhone = async () => {
    if (!config.phoneNumber.trim()) return;
    try {
      await navigator.clipboard.writeText(config.phoneNumber.trim());
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleGenerateCallScript = async () => {
    setIsGeneratingScript(true);
    setScriptError(null);
    try {
      const res = await fetch('/api/medi-rite/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName,
          clinicName: config.clinicName,
          appointmentType: config.appointmentType,
          durationMinutes: config.durationMinutes,
          notes: config.notes,
          openSlots: openSlots.slice(0, 5).map((s) => ({
            dayLabel: s.dayLabel,
            startLabel: s.startLabel,
            endLabel: s.endLabel,
          })),
        }),
      });
      const data = (await res.json()) as { callScript?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to prepare Medi-Rite call script.');
      }
      setCallScript(data.callScript || '');
    } catch (err: unknown) {
      setScriptError(err instanceof Error ? err.message : 'Unable to generate call script.');
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const handleBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCal = calendarChoices.find((c) => c.id === targetCalendarId);
    onRequestConfirmBooking({
      calendarId: targetCalendarId || 'primary',
      calendarName: chosenCal?.summary || 'Primary Calendar',
      title: eventTitle.trim() || `Medi-Rite — ${config.appointmentType}`,
      dateYYYYMMDD,
      startHHMM,
      durationMinutes: config.durationMinutes,
      location: location.trim() || config.clinicName,
      description: [
        `Appointment Type: ${config.appointmentType}`,
        config.phoneNumber ? `Clinic Phone: ${config.phoneNumber}` : '',
        config.notes ? `Notes: ${config.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      reminderMinutes,
    });
  };

  const cleanTelHref = config.phoneNumber.replace(/[^+\d]/g, '');

  return (
    <div className="space-y-6">
      {/* Clinic Call Header Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Medi-Rite Call & Appointment Setup
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Call Medi-Rite with your verified open calendar windows, then log the confirmed appointment directly onto Google Calendar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {cleanTelHref ? (
              <a
                href={`tel:${cleanTelHref}`}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                <Phone className="h-4 w-4" />
                Call {config.phoneNumber}
              </a>
            ) : (
              <span className="text-xs text-slate-500">Enter clinic phone below to call</span>
            )}

            <button
              type="button"
              onClick={handleCopyPhone}
              disabled={!config.phoneNumber.trim()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {copiedPhone ? (
                <>
                  <Check className="h-4 w-4 text-teal-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy Number
                </>
              )}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="medirite-clinic" className="block text-xs font-medium text-slate-700">
              Clinic Name
            </label>
            <input
              id="medirite-clinic"
              type="text"
              value={config.clinicName}
              onChange={(e) => {
                onUpdateConfig({ ...config, clinicName: e.target.value });
                setLocation(e.target.value);
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="medirite-phone" className="block text-xs font-medium text-slate-700">
              Medi-Rite Phone Number
            </label>
            <input
              id="medirite-phone"
              type="tel"
              value={config.phoneNumber}
              onChange={(e) => onUpdateConfig({ ...config, phoneNumber: e.target.value })}
              placeholder="(555) 234-5678"
              className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="medirite-type" className="block text-xs font-medium text-slate-700">
              Visit Reason
            </label>
            <select
              id="medirite-type"
              value={config.appointmentType}
              onChange={(e) => {
                const nextType = e.target.value;
                onUpdateConfig({ ...config, appointmentType: nextType });
                setEventTitle(`Medi-Rite — ${nextType}`);
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            >
              {APPOINTMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="medirite-duration" className="block text-xs font-medium text-slate-700">
                Duration
              </label>
              <select
                id="medirite-duration"
                value={config.durationMinutes}
                onChange={(e) =>
                  onUpdateConfig({ ...config, durationMinutes: Number(e.target.value) })
                }
                className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              >
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>

            <div>
              <label htmlFor="medirite-window" className="block text-xs font-medium text-slate-700">
                Preferred Time
              </label>
              <select
                id="medirite-window"
                value={config.preferredWindow}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    preferredWindow: e.target.value as MediRiteConfig['preferredWindow'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              >
                <option value="any">Anytime</option>
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {lastCreatedLink && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          <div className="flex items-center gap-2.5">
            <CalendarCheck className="h-4 w-4 text-teal-700 shrink-0" />
            <span>Your Medi-Rite appointment has been saved to Google Calendar.</span>
          </div>
          <a
            href={lastCreatedLink}
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap shrink-0 font-medium text-teal-800 underline underline-offset-2 hover:text-teal-950"
          >
            Open in Google Calendar
          </a>
        </div>
      )}

      {/* Two-Column Split: Left = Open Slots + Call Script, Right = Save Appointment Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Open Slots & Call Prep */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Available Calendar Windows
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Conflict-free {config.durationMinutes}-minute slots across all selected calendars (includes 15-min travel buffer).
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-slate-500">
                {openSlots.length} windows found
              </span>
            </div>

            {openSlots.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600">
                No conflict-free {config.durationMinutes}-minute weekday slots matched your preferred window over the next 8 days. Try switching Preferred Time to Anytime.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {openSlots.slice(0, 10).map((slot) => {
                  const isSelected = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => handleSelectSlot(slot)}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-teal-700 bg-teal-50/70 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">{slot.dayLabel}</p>
                        <p className="font-mono-tabular mt-0.5 text-sm font-semibold text-slate-900">
                          {slot.startLabel} – {slot.endLabel}
                        </p>
                      </div>
                      <span className="whitespace-nowrap shrink-0 text-xs font-medium text-teal-700">
                        {isSelected ? 'Selected' : 'Use Slot'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Phone Call Script & Checklist
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Keep your exact open times ready while speaking with the Medi-Rite desk.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {callScript && (
                  <button
                    type="button"
                    onClick={() => onSpeakText(callScript, 'Medi-Rite Call Script')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                    Read Aloud
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGenerateCallScript}
                  disabled={isGeneratingScript}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5 text-teal-700" />
                  {isGeneratingScript ? 'Preparing Script...' : callScript ? 'Refresh Script' : 'Generate Call Script'}
                </button>
              </div>
            </div>

            {scriptError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {scriptError}
              </div>
            )}

            {callScript ? (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {callScript}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-600">
                Click <span className="font-medium text-slate-900">Generate Call Script</span> to prepare a concise phone script listing your best open slots for {config.appointmentType}.
              </p>
            )}
          </section>
        </div>

        {/* Right: Log Confirmed Appointment to Google Calendar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Save Confirmed Appointment
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Once Medi-Rite confirms a time on the phone, review and save it to your calendar.
          </p>

          <form onSubmit={handleBookingSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="booking-cal" className="block text-xs font-medium text-slate-700">
                Destination Calendar
              </label>
              <select
                id="booking-cal"
                value={targetCalendarId}
                onChange={(e) => setTargetCalendarId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              >
                {calendarChoices.map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.summary} {cal.primary ? '(Primary)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="booking-title" className="block text-xs font-medium text-slate-700">
                Appointment Title
              </label>
              <input
                id="booking-title"
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="booking-date" className="block text-xs font-medium text-slate-700">
                  Date
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={dateYYYYMMDD}
                  onChange={(e) => setDateYYYYMMDD(e.target.value)}
                  required
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
                />
              </div>

              <div>
                <label htmlFor="booking-time" className="block text-xs font-medium text-slate-700">
                  Start Time
                </label>
                <input
                  id="booking-time"
                  type="time"
                  value={startHHMM}
                  onChange={(e) => setStartHHMM(e.target.value)}
                  required
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="booking-loc" className="block text-xs font-medium text-slate-700">
                  Location
                </label>
                <input
                  id="booking-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Medi-Rite Clinic"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
                />
              </div>

              <div>
                <label htmlFor="booking-reminder" className="block text-xs font-medium text-slate-700">
                  Popup Reminder
                </label>
                <select
                  id="booking-reminder"
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(Number(e.target.value))}
                  className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
                >
                  <option value={15}>15 min before</option>
                  <option value={30}>30 min before</option>
                  <option value={60}>1 hour before</option>
                  <option value={120}>2 hours before</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="booking-notes" className="block text-xs font-medium text-slate-700">
                Notes / Prep Instructions
              </label>
              <textarea
                id="booking-notes"
                rows={3}
                value={config.notes}
                onChange={(e) => onUpdateConfig({ ...config, notes: e.target.value })}
                placeholder="Confirmation number, insurance card, fasting instructions..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              />
            </div>

            <button
              type="submit"
              className="w-full whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              Review & Add to Google Calendar
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
