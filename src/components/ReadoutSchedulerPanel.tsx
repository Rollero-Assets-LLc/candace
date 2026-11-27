import React, { useState } from 'react';
import { Bell, Clock, Play, Plus, Trash2 } from 'lucide-react';
import type { LookaheadWindow, ReadoutSchedule, VoiceName } from '../types';

interface ReadoutSchedulerPanelProps {
  schedules: ReadoutSchedule[];
  now: Date;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  onAddSchedule: (schedule: Omit<ReadoutSchedule, 'id'>) => void;
  onToggleSchedule: (id: string) => void;
  onDeleteSchedule: (id: string) => void;
  onRunScheduleNow: (schedule: ReadoutSchedule) => void;
}

const LOOKAHEAD_LABELS: Record<LookaheadWindow, string> = {
  today: 'Rest of today',
  next_24h: 'Next 24 hours',
  next_48h: 'Next 48 hours',
  next_7d: 'Next 7 days',
  from_readout: '24h starting at readout time',
};

const VOICES: Array<{ id: VoiceName; description: string }> = [
  { id: 'Kore', description: 'Kore (Warm & Clear)' },
  { id: 'Zephyr', description: 'Zephyr (Calm & Bright)' },
  { id: 'Charon', description: 'Charon (Steady & Deep)' },
  { id: 'Puck', description: 'Puck (Upbeat & Crisp)' },
  { id: 'Fenrir', description: 'Fenrir (Grounded & Even)' },
];

export function formatTimeHHMM12(timeHHMM: string): string {
  const [hStr, mStr] = timeHHMM.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const date = new Date(2026, 0, 1, Number.isFinite(h) ? h : 8, Number.isFinite(m) ? m : 0);
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

export function getNextTriggerDate(schedule: ReadoutSchedule, now: Date): Date | null {
  if (!schedule.enabled) return null;
  const [hh, mm] = schedule.timeHHMM.split(':').map(Number);

  if (schedule.repeatDaily) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hh || 0,
      mm || 0,
      0,
      0
    );
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
  }

  if (!schedule.targetDateYYYYMMDD) return null;
  const [y, m, d] = schedule.targetDateYYYYMMDD.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  if (target.getTime() <= now.getTime()) return null;
  return target;
}

export const ReadoutSchedulerPanel: React.FC<ReadoutSchedulerPanelProps> = ({
  schedules,
  now,
  notificationPermission,
  onRequestNotifications,
  onAddSchedule,
  onToggleSchedule,
  onDeleteSchedule,
  onRunScheduleNow,
}) => {
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const defaultTimeDate = new Date(now.getTime() + 5 * 60 * 1000);
  const defaultTimeHHMM = `${String(defaultTimeDate.getHours()).padStart(2, '0')}:${String(
    defaultTimeDate.getMinutes()
  ).padStart(2, '0')}`;

  const [label, setLabel] = useState('Morning Calendar Briefing');
  const [timeHHMM, setTimeHHMM] = useState(defaultTimeHHMM);
  const [repeatDaily, setRepeatDaily] = useState(false);
  const [targetDate, setTargetDate] = useState(todayStr);
  const [lookahead, setLookahead] = useState<LookaheadWindow>('next_24h');
  const [voice, setVoice] = useState<VoiceName>('Kore');
  const [includeMediRiteReminder, setIncludeMediRiteReminder] = useState(true);

  const applyQuickOffset = (minutesFromNow: number, presetLabel: string) => {
    const d = new Date(Date.now() + minutesFromNow * 60 * 1000);
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    setTimeHHMM(hhmm);
    setTargetDate(ymd);
    setRepeatDaily(false);
    setLabel(presetLabel);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeHHMM) return;
    onAddSchedule({
      label: label.trim() || 'Scheduled Appointment Readout',
      timeHHMM,
      repeatDaily,
      targetDateYYYYMMDD: repeatDaily ? undefined : targetDate,
      lookahead,
      voice,
      includeMediRiteReminder,
      enabled: true,
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Schedule Automatic Readout
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose the exact time you want Cadence to scan your selected calendars and read your upcoming appointments aloud.
            </p>
          </div>

          {notificationPermission !== 'unsupported' && notificationPermission !== 'granted' && (
            <button
              type="button"
              onClick={onRequestNotifications}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Bell className="h-3.5 w-3.5 text-teal-700" />
              Enable Desktop Alerts
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Quick time presets:</span>
          <button
            type="button"
            onClick={() => applyQuickOffset(1, '1-Minute Test Readout')}
            className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            In 1 minute
          </button>
          <button
            type="button"
            onClick={() => applyQuickOffset(15, '15-Minute Check-In')}
            className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            In 15 minutes
          </button>
          <button
            type="button"
            onClick={() => {
              setTimeHHMM('08:00');
              setRepeatDaily(true);
              setLabel('Daily Morning Briefing');
              setLookahead('today');
            }}
            className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Daily at 8:00 AM
          </button>
          <button
            type="button"
            onClick={() => {
              setTimeHHMM('18:00');
              setRepeatDaily(true);
              setLabel('Evening Next-Day Preview');
              setLookahead('next_24h');
            }}
            className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Daily at 6:00 PM
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="readout-label" className="block text-xs font-medium text-slate-700">
              Readout Name
            </label>
            <input
              id="readout-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Morning Calendar Briefing"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="readout-time" className="block text-xs font-medium text-slate-700">
              Readout Time
            </label>
            <input
              id="readout-time"
              type="time"
              value={timeHHMM}
              onChange={(e) => setTimeHHMM(e.target.value)}
              required
              className="font-mono-tabular mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="readout-frequency" className="block text-xs font-medium text-slate-700">
              Schedule Frequency
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <select
                id="readout-frequency"
                value={repeatDaily ? 'daily' : 'once'}
                onChange={(e) => setRepeatDaily(e.target.value === 'daily')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
              >
                <option value="once">Specific Date</option>
                <option value="daily">Every Day</option>
              </select>
              {!repeatDaily && (
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  aria-label="Readout date"
                  className="font-mono-tabular w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
                />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="readout-window" className="block text-xs font-medium text-slate-700">
              Appointments Window to Read
            </label>
            <select
              id="readout-window"
              value={lookahead}
              onChange={(e) => setLookahead(e.target.value as LookaheadWindow)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            >
              {Object.entries(LOOKAHEAD_LABELS).map(([k, text]) => (
                <option key={k} value={k}>
                  {text}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="readout-voice" className="block text-xs font-medium text-slate-700">
              Assistant Voice
            </label>
            <select
              id="readout-voice"
              value={voice}
              onChange={(e) => setVoice(e.target.value as VoiceName)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-1 focus:ring-teal-700"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.description}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end justify-between gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 pb-2">
              <input
                type="checkbox"
                checked={includeMediRiteReminder}
                onChange={(e) => setIncludeMediRiteReminder(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Remind to call Medi-Rite</span>
            </label>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" />
              Save Time
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Active Readout Times
          </h3>
          <span className="font-mono-tabular text-xs text-slate-500">
            {schedules.filter((s) => s.enabled).length} enabled
          </span>
        </div>

        {schedules.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
            <Clock className="mx-auto h-5 w-5 text-slate-400" />
            <p className="mt-2 text-sm text-slate-600">
              No scheduled readout times yet. Add a time above to have your upcoming appointments read aloud automatically.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
            {schedules.map((sch) => {
              const nextDate = getNextTriggerDate(sch, now);
              let countdownText = 'Inactive';
              if (sch.enabled && nextDate) {
                const diffSec = Math.max(0, Math.floor((nextDate.getTime() - now.getTime()) / 1000));
                const hrs = Math.floor(diffSec / 3600);
                const mins = Math.floor((diffSec % 3600) / 60);
                const secs = diffSec % 60;
                countdownText = `In ${String(hrs).padStart(2, '0')}:${String(mins).padStart(
                  2,
                  '0'
                )}:${String(secs).padStart(2, '0')}`;
              } else if (sch.enabled && !sch.repeatDaily) {
                countdownText = 'Completed';
              }

              return (
                <div
                  key={sch.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular text-base font-semibold text-slate-900">
                        {formatTimeHHMM12(sch.timeHHMM)}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-800">
                        {sch.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span>{sch.repeatDaily ? 'Daily' : sch.targetDateYYYYMMDD}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>{LOOKAHEAD_LABELS[sch.lookahead]}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>Voice: {sch.voice}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-slate-700">{countdownText}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRunScheduleNow(sch)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Play className="h-3.5 w-3.5 text-teal-700" />
                      Test Readout
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleSchedule(sch.id)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        sch.enabled
                          ? 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sch.enabled ? 'Enabled' : 'Paused'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteSchedule(sch.id)}
                      aria-label={`Delete schedule ${sch.label}`}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
