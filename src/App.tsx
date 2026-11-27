import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  Clock,
  LogOut,
  Menu,
  PhoneCall,
  Volume2,
  X,
} from 'lucide-react';
import {
  clearCachedAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  AuthExpiredError,
  computeOpenSlots,
  createMediRiteCalendarEvent,
  fetchEventsAcrossCalendars,
  fetchUserCalendars,
} from './lib/googleCalendar';
import type {
  CalendarEventItem,
  CalendarInfo,
  LookaheadWindow,
  MediRiteBookingDraft,
  MediRiteConfig,
  ReadoutSchedule,
  VoiceName,
} from './types';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { AudioBriefingPlayer } from './components/AudioBriefingPlayer';
import {
  formatTimeHHMM12,
  getNextTriggerDate,
  ReadoutSchedulerPanel,
} from './components/ReadoutSchedulerPanel';
import { filterEventsByWindow, UpcomingTimeline } from './components/UpcomingTimeline';
import { MediRiteScheduler } from './components/MediRiteScheduler';
import { ConfirmEventModal } from './components/ConfirmEventModal';

type ActiveTab = 'overview' | 'schedules' | 'medirite';

const STORAGE_SCHEDULES_KEY = 'cadence_readout_schedules_v1';
const STORAGE_CAL_SELECTION_KEY = 'cadence_selected_calendars_v1';
const STORAGE_MEDIRITE_KEY = 'cadence_medirite_config_v1';

const DEFAULT_MEDIRITE_CONFIG: MediRiteConfig = {
  clinicName: 'Medi-Rite Pharmacy & Clinic',
  phoneNumber: '',
  appointmentType: 'Prescription Consultation',
  durationMinutes: 30,
  notes: '',
  preferredWindow: 'any',
  clinicStartHour: 8,
  clinicEndHour: 17,
};

function loadStoredSchedules(): ReadoutSchedule[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCHEDULES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read issues
  }
  return [
    {
      id: 'default-morning',
      label: 'Morning Appointment Briefing',
      timeHHMM: '08:00',
      repeatDaily: true,
      lookahead: 'today',
      voice: 'Kore',
      includeMediRiteReminder: true,
      enabled: true,
    },
  ];
}

function loadStoredMediRiteConfig(): MediRiteConfig {
  try {
    const raw = localStorage.getItem(STORAGE_MEDIRITE_KEY);
    if (raw) {
      return { ...DEFAULT_MEDIRITE_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage read issues
  }
  return DEFAULT_MEDIRITE_CONFIG;
}

function loadSelectedCalendarIds(): string[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_CAL_SELECTION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

export default function App() {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [isLoadingCalendarData, setIsLoadingCalendarData] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);

  const [timelineWindow, setTimelineWindow] = useState<LookaheadWindow>('next_48h');
  const [schedules, setSchedules] = useState<ReadoutSchedule[]>(loadStoredSchedules);
  const [mediRiteConfig, setMediRiteConfig] = useState<MediRiteConfig>(loadStoredMediRiteConfig);

  const [now, setNow] = useState<Date>(() => new Date());
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => ('Notification' in window ? Notification.permission : 'unsupported'));

  // Audio briefing state
  const [briefingScript, setBriefingScript] = useState<string | null>(null);
  const [briefingAudioBase64, setBriefingAudioBase64] = useState<string | null>(null);
  const [briefingVoice, setBriefingVoice] = useState<VoiceName>('Kore');
  const [briefingSourceLabel, setBriefingSourceLabel] = useState('Upcoming appointments');
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);

  // Medi-Rite confirmation modal state
  const [pendingBooking, setPendingBooking] = useState<MediRiteBookingDraft | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [lastCreatedEventLink, setLastCreatedEventLink] = useState<string | null>(null);

  const triggeredMinuteKeysRef = useRef<Set<string>>(new Set());

  // Persist user preferences (never OAuth tokens)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SCHEDULES_KEY, JSON.stringify(schedules));
    } catch {
      // Ignore quota errors
    }
  }, [schedules]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MEDIRITE_KEY, JSON.stringify(mediRiteConfig));
    } catch {
      // Ignore quota errors
    }
  }, [mediRiteConfig]);

  // Live clock tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const syncCalendarsAndEvents = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride || getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return null;
    }

    setIsLoadingCalendarData(true);
    setCalendarError(null);

    try {
      const loadedCalendars = await fetchUserCalendars(token);
      const savedSelected = loadSelectedCalendarIds();
      const mergedCalendars = loadedCalendars.map((c) => ({
        ...c,
        selected: savedSelected ? savedSelected.includes(c.id) : true,
      }));
      // Ensure at least primary is selected if saved list matched nothing
      if (mergedCalendars.length > 0 && !mergedCalendars.some((c) => c.selected)) {
        mergedCalendars[0].selected = true;
      }

      setCalendars(mergedCalendars);

      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start.getTime() + 10 * 24 * 60 * 60 * 1000);

      const loadedEvents = await fetchEventsAcrossCalendars(token, mergedCalendars, start, end);
      setEvents(loadedEvents);
      return { calendars: mergedCalendars, events: loadedEvents };
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        clearCachedAccessToken();
        setNeedsAuth(true);
        setAuthError(err.message);
      } else {
        setCalendarError(
          err instanceof Error ? err.message : 'Unable to sync Google Calendar events.'
        );
      }
      return null;
    } finally {
      setIsLoadingCalendarData(false);
    }
  }, []);

  const refreshEventsOnly = useCallback(
    async (calendarsToUse: CalendarInfo[]) => {
      const token = getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return null;
      }
      setIsLoadingCalendarData(true);
      setCalendarError(null);
      try {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date(start.getTime() + 10 * 24 * 60 * 60 * 1000);
        const loadedEvents = await fetchEventsAcrossCalendars(token, calendarsToUse, start, end);
        setEvents(loadedEvents);
        return loadedEvents;
      } catch (err: unknown) {
        if (err instanceof AuthExpiredError) {
          clearCachedAccessToken();
          setNeedsAuth(true);
          setAuthError(err.message);
        } else {
          setCalendarError(
            err instanceof Error ? err.message : 'Unable to load calendar events.'
          );
        }
        return null;
      } finally {
        setIsLoadingCalendarData(false);
      }
    },
    []
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setAuthError(null);
        void syncCalendarsAndEvents(token);
      },
      (firebaseUser) => {
        setUser(firebaseUser);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, [syncCalendarsAndEvents]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const { user: signedInUser, accessToken } = await googleSignIn();
      setUser(signedInUser);
      setNeedsAuth(false);
      await syncCalendarsAndEvents(accessToken);
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in failed. Please allow the popup and try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setCalendars([]);
    setEvents([]);
    setBriefingScript(null);
    setBriefingAudioBase64(null);
    setNeedsAuth(true);
  };

  const handleToggleCalendar = async (calendarId: string) => {
    const updated = calendars.map((c) =>
      c.id === calendarId ? { ...c, selected: !c.selected } : c
    );
    setCalendars(updated);
    try {
      localStorage.setItem(
        STORAGE_CAL_SELECTION_KEY,
        JSON.stringify(updated.filter((c) => c.selected).map((c) => c.id))
      );
    } catch {
      // Ignore storage write error
    }
    await refreshEventsOnly(updated);
  };

  const openMediRiteSlots = useMemo(
    () =>
      computeOpenSlots(events, {
        daysAhead: 8,
        durationMinutes: mediRiteConfig.durationMinutes,
        clinicStartHour: mediRiteConfig.clinicStartHour,
        clinicEndHour: mediRiteConfig.clinicEndHour,
        preferredWindow: mediRiteConfig.preferredWindow,
      }),
    [events, mediRiteConfig]
  );

  const speakCustomText = useCallback(
    async (text: string, sourceLabel: string, voice: VoiceName = briefingVoice) => {
      setIsGeneratingAudio(true);
      setAudioError(null);
      setBriefingScript(text);
      setBriefingVoice(voice);
      setBriefingSourceLabel(sourceLabel);
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voiceName: voice }),
        });
        const data = (await res.json()) as { audioBase64?: string; error?: string };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not synthesize audio.');
        }
        setBriefingAudioBase64(data.audioBase64);
        setAutoPlaySignal((n) => n + 1);
      } catch (err: unknown) {
        setAudioError(err instanceof Error ? err.message : 'Unable to generate voice playback.');
        // Still allow browser fallback via autoPlaySignal when script is present
        setBriefingAudioBase64(null);
        setAutoPlaySignal((n) => n + 1);
      } finally {
        setIsGeneratingAudio(false);
      }
    },
    [briefingVoice]
  );

  const runBriefingReadout = useCallback(
    async (options: {
      eventsList?: CalendarEventItem[];
      windowType: LookaheadWindow;
      voice: VoiceName;
      includeMediRiteReminder: boolean;
      sourceLabel: string;
      refreshFirst?: boolean;
    }) => {
      setIsGeneratingAudio(true);
      setAudioError(null);
      setBriefingVoice(options.voice);
      setBriefingSourceLabel(options.sourceLabel);

      try {
        let sourceEvents = options.eventsList ?? events;
        if (options.refreshFirst && getAccessToken() && calendars.length > 0) {
          const fresh = await refreshEventsOnly(calendars);
          if (fresh) sourceEvents = fresh;
        }

        const { filtered, label } = filterEventsByWindow(sourceEvents, options.windowType, new Date());

        const timeFmt = new Intl.DateTimeFormat(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });

        const formattedEvents = filtered.map((ev) => ({
          title: ev.title,
          calendarName: ev.calendarName,
          startFormatted: timeFmt.format(new Date(ev.startMs)),
          endFormatted: timeFmt.format(new Date(ev.endMs)),
          isAllDay: ev.isAllDay,
          location: ev.location,
          attendeesCount: ev.attendeesCount,
          status: ev.status,
        }));

        const freshSlots = computeOpenSlots(sourceEvents, {
          daysAhead: 8,
          durationMinutes: mediRiteConfig.durationMinutes,
          clinicStartHour: mediRiteConfig.clinicStartHour,
          clinicEndHour: mediRiteConfig.clinicEndHour,
          preferredWindow: mediRiteConfig.preferredWindow,
        });

        const briefingRes = await fetch('/api/briefing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userName: user?.displayName || user?.email?.split('@')[0] || 'there',
            currentTimeFormatted: timeFmt.format(new Date()),
            windowLabel: label,
            events: formattedEvents,
            openMediRiteSlots: freshSlots.slice(0, 3).map((s) => ({
              dayLabel: s.dayLabel,
              startLabel: s.startLabel,
              endLabel: s.endLabel,
            })),
            includeMediRiteReminder: options.includeMediRiteReminder,
          }),
        });

        const briefingData = (await briefingRes.json()) as { script?: string; error?: string };
        if (!briefingRes.ok || !briefingData.script) {
          throw new Error(briefingData.error || 'Failed to generate appointment briefing.');
        }

        setBriefingScript(briefingData.script);

        const ttsRes = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: briefingData.script,
            voiceName: options.voice,
          }),
        });

        const ttsData = (await ttsRes.json()) as { audioBase64?: string; error?: string };
        if (!ttsRes.ok || !ttsData.audioBase64) {
          throw new Error(ttsData.error || 'Failed to synthesize voice audio.');
        }

        setBriefingAudioBase64(ttsData.audioBase64);
        setAutoPlaySignal((n) => n + 1);
      } catch (err: unknown) {
        setAudioError(err instanceof Error ? err.message : 'Unable to complete appointment readout.');
        setBriefingAudioBase64(null);
      } finally {
        setIsGeneratingAudio(false);
      }
    },
    [events, calendars, refreshEventsOnly, mediRiteConfig, user]
  );

  // Automatic Scheduled Readout Trigger Watcher
  useEffect(() => {
    if (needsAuth || !getAccessToken()) return;

    const currentYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const minuteKey = `${currentYMD} ${currentHHMM}`;

    for (const sch of schedules) {
      if (!sch.enabled) continue;
      if (sch.timeHHMM !== currentHHMM) continue;
      if (!sch.repeatDaily && sch.targetDateYYYYMMDD !== currentYMD) continue;

      const triggerSignature = `${sch.id}::${minuteKey}`;
      if (
        triggeredMinuteKeysRef.current.has(triggerSignature) ||
        sch.lastTriggeredKey === minuteKey
      ) {
        continue;
      }

      triggeredMinuteKeysRef.current.add(triggerSignature);

      setSchedules((prev) =>
        prev.map((item) =>
          item.id === sch.id
            ? {
                ...item,
                lastTriggeredKey: minuteKey,
                enabled: item.repeatDaily ? item.enabled : false,
              }
            : item
        )
      );

      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`Cadence: ${sch.label}`, {
          body: 'Reading your upcoming calendar appointments aloud now.',
        });
      }

      void runBriefingReadout({
        windowType: sch.lookahead,
        voice: sch.voice,
        includeMediRiteReminder: sch.includeMediRiteReminder,
        sourceLabel: `${sch.label} (${formatTimeHHMM12(sch.timeHHMM)})`,
        refreshFirst: true,
      });
      break;
    }
  }, [now, schedules, needsAuth, runBriefingReadout]);

  const nextScheduledInfo = useMemo(() => {
    let earliest: { schedule: ReadoutSchedule; date: Date } | null = null;
    for (const sch of schedules) {
      const candidate = getNextTriggerDate(sch, now);
      if (!candidate) continue;
      if (!earliest || candidate.getTime() < earliest.date.getTime()) {
        earliest = { schedule: sch, date: candidate };
      }
    }
    if (!earliest) return null;
    const diffSec = Math.max(0, Math.floor((earliest.date.getTime() - now.getTime()) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    return {
      label: earliest.schedule.label,
      timeStr: formatTimeHHMM12(earliest.schedule.timeHHMM),
      countdown: `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
        secs
      ).padStart(2, '0')}`,
    };
  }, [schedules, now]);

  const handleRequestNotifications = async () => {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
  };

  const handleConfirmMediRiteBooking = async () => {
    if (!pendingBooking) return;
    const token = getAccessToken();
    if (!token) {
      setPendingBooking(null);
      setNeedsAuth(true);
      return;
    }

    setIsSubmittingBooking(true);
    setBookingError(null);
    try {
      const created = await createMediRiteCalendarEvent(token, pendingBooking);
      setLastCreatedEventLink(created.htmlLink || 'https://calendar.google.com');
      setPendingBooking(null);
      await refreshEventsOnly(calendars);
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        setPendingBooking(null);
        clearCachedAccessToken();
        setNeedsAuth(true);
        setAuthError(err.message);
      } else {
        setBookingError(
          err instanceof Error ? err.message : 'Unable to save appointment to Google Calendar.'
        );
      }
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const liveClockStr = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      }).format(now),
    [now]
  );

  const selectedCalendarsCount = calendars.filter((c) => c.selected).length;

  const pageTitle =
    activeTab === 'overview'
      ? 'Briefing & Appointments'
      : activeTab === 'schedules'
      ? 'Scheduled Readouts'
      : 'Medi-Rite Call & Booking';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Cadence
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="p-3 space-y-1" aria-label="Workspace sections">
          <button
            type="button"
            onClick={() => {
              setActiveTab('overview');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === 'overview'
                ? 'bg-teal-50 text-teal-800'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Calendar className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Briefing & Agenda</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('schedules');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === 'schedules'
                ? 'bg-teal-50 text-teal-800'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Readout Times</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('medirite');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === 'medirite'
                ? 'bg-teal-50 text-teal-800'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <PhoneCall className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">Medi-Rite Call Hub</span>
          </button>
        </nav>

        {/* Multi-Calendar Checklist */}
        <div className="flex-1 overflow-y-auto border-t border-slate-200 px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-500">Calendars Included</h2>
            {!needsAuth && calendars.length > 0 && (
              <span className="font-mono-tabular text-xs text-slate-500">
                {selectedCalendarsCount}/{calendars.length}
              </span>
            )}
          </div>

          {needsAuth ? (
            <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
              Sign in with Google to view and select which calendars Cadence scans for appointments.
            </p>
          ) : isLoadingCalendarData && calendars.length === 0 ? (
            <div className="mt-3 space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-5 w-full animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : calendars.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-500">No calendars found.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {calendars.map((cal) => (
                <li key={cal.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={cal.selected}
                      onChange={() => void handleToggleCalendar(cal.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                    />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: cal.backgroundColor }}
                      aria-hidden="true"
                    />
                    <span className="truncate flex-1">{cal.summary}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Account Footer */}
        <div className="border-t border-slate-200 p-4">
          {user && !needsAuth ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {user.displayName || 'Google Account'}
                </p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Google Calendar disconnected</p>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Clean 3-Zone Contract) */}
        <header className="flex h-16 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="font-display truncate text-base font-semibold text-slate-900">
              {pageTitle}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 shrink-0">
            <span className="font-mono-tabular text-slate-700">{liveClockStr}</span>
            {nextScheduledInfo && !needsAuth && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Next readout at{' '}
                  <span className="font-mono-tabular font-medium text-slate-900">
                    {nextScheduledInfo.timeStr}
                  </span>{' '}
                  (<span className="font-mono-tabular">{nextScheduledInfo.countdown}</span>)
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!needsAuth && (
              <button
                type="button"
                onClick={() =>
                  void runBriefingReadout({
                    windowType: timelineWindow,
                    voice: briefingVoice,
                    includeMediRiteReminder: true,
                    sourceLabel: 'On-demand briefing',
                    refreshFirst: true,
                  })
                }
                disabled={isGeneratingAudio}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                <Volume2 className="h-3.5 w-3.5" />
                {isGeneratingAudio ? 'Preparing Voice...' : 'Read Appointments Now'}
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {needsAuth ? (
            <div className="mx-auto mt-8 max-w-2xl rounded-xl border border-slate-200 bg-white p-8">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Connect Your Google Calendars
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sign in with Google so Cadence can scan across all of your calendars, read your upcoming appointments aloud at the exact time you choose, and help you find open windows to call and schedule your Medi-Rite appointment.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 border-y border-slate-100 py-5 sm:grid-cols-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">Multi-Calendar Scan</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Combines work, personal, and shared calendars into one chronological agenda.
                  </p>
                </div>
                <div>
                  <p className="font-medium text-slate-900">Timed Voice Readout</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Pick any time of day to automatically hear what is coming up next.
                  </p>
                </div>
                <div>
                  <p className="font-medium text-slate-900">Medi-Rite Call Setup</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Generates conflict-free slots, a call script, and saves your booking with confirmation.
                  </p>
                </div>
              </div>

              {authError && (
                <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-4">
                <GoogleSignInButton
                  onClick={() => void handleLogin()}
                  disabled={isLoggingIn}
                  label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                />
                {user && (
                  <span className="text-xs text-slate-500">
                    Signed in as {user.email} — re-confirm Google Calendar access to load live events.
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Contextual Action Strip for Medi-Rite + Next Scheduled Readout */}
              {activeTab === 'overview' && (
                <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 lg:col-span-7">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">
                        Medi-Rite Appointment Task
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {openMediRiteSlots.length > 0
                          ? `Next open window: ${openMediRiteSlots[0].dayLabel}, ${openMediRiteSlots[0].startLabel} – ${openMediRiteSlots[0].endLabel}`
                          : 'Ready to call Medi-Rite and schedule your visit'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {openMediRiteSlots.length} conflict-free slots found across{' '}
                        {selectedCalendarsCount} calendar{selectedCalendarsCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('medirite')}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-teal-700 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      Call & Schedule Medi-Rite
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 lg:col-span-5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">
                        Scheduled Voice Readout
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {nextScheduledInfo
                          ? `${nextScheduledInfo.timeStr} · In ${nextScheduledInfo.countdown}`
                          : 'No active readout time'}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {nextScheduledInfo
                          ? nextScheduledInfo.label
                          : 'Set a time to hear upcoming events'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedules')}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Clock className="h-3.5 w-3.5 text-teal-700" />
                      Set Time
                    </button>
                  </div>
                </section>
              )}

              {activeTab === 'overview' && (
                <>
                  <AudioBriefingPlayer
                    script={briefingScript}
                    audioBase64={briefingAudioBase64}
                    voiceName={briefingVoice}
                    isGenerating={isGeneratingAudio}
                    error={audioError}
                    autoPlaySignal={autoPlaySignal}
                    sourceLabel={briefingSourceLabel}
                    onRegenerate={() =>
                      void runBriefingReadout({
                        windowType: timelineWindow,
                        voice: briefingVoice,
                        includeMediRiteReminder: true,
                        sourceLabel: 'Refreshed briefing',
                        refreshFirst: true,
                      })
                    }
                  />

                  <UpcomingTimeline
                    events={events}
                    isLoading={isLoadingCalendarData}
                    error={calendarError}
                    activeWindow={timelineWindow}
                    onChangeWindow={setTimelineWindow}
                    onRefresh={() => void refreshEventsOnly(calendars)}
                    isGeneratingAudio={isGeneratingAudio}
                    onReadFilteredAloud={(filteredEvents, label) =>
                      void runBriefingReadout({
                        eventsList: filteredEvents,
                        windowType: timelineWindow,
                        voice: briefingVoice,
                        includeMediRiteReminder: true,
                        sourceLabel: `Briefing for ${label}`,
                        refreshFirst: false,
                      })
                    }
                  />
                </>
              )}

              {activeTab === 'schedules' && (
                <>
                  <AudioBriefingPlayer
                    script={briefingScript}
                    audioBase64={briefingAudioBase64}
                    voiceName={briefingVoice}
                    isGenerating={isGeneratingAudio}
                    error={audioError}
                    autoPlaySignal={autoPlaySignal}
                    sourceLabel={briefingSourceLabel}
                    onRegenerate={() =>
                      void runBriefingReadout({
                        windowType: timelineWindow,
                        voice: briefingVoice,
                        includeMediRiteReminder: true,
                        sourceLabel: 'Refreshed briefing',
                        refreshFirst: true,
                      })
                    }
                  />

                  <ReadoutSchedulerPanel
                    schedules={schedules}
                    now={now}
                    notificationPermission={notificationPermission}
                    onRequestNotifications={() => void handleRequestNotifications()}
                    onAddSchedule={(newSch) => {
                      const created: ReadoutSchedule = {
                        ...newSch,
                        id: `sch-${Date.now()}`,
                      };
                      setSchedules((prev) => [created, ...prev]);
                    }}
                    onToggleSchedule={(id) =>
                      setSchedules((prev) =>
                        prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
                      )
                    }
                    onDeleteSchedule={(id) =>
                      setSchedules((prev) => prev.filter((s) => s.id !== id))
                    }
                    onRunScheduleNow={(sch) =>
                      void runBriefingReadout({
                        windowType: sch.lookahead,
                        voice: sch.voice,
                        includeMediRiteReminder: sch.includeMediRiteReminder,
                        sourceLabel: `${sch.label} (Manual Run)`,
                        refreshFirst: true,
                      })
                    }
                  />
                </>
              )}

              {activeTab === 'medirite' && (
                <>
                  {briefingScript && (
                    <AudioBriefingPlayer
                      script={briefingScript}
                      audioBase64={briefingAudioBase64}
                      voiceName={briefingVoice}
                      isGenerating={isGeneratingAudio}
                      error={audioError}
                      autoPlaySignal={autoPlaySignal}
                      sourceLabel={briefingSourceLabel}
                      onRegenerate={() =>
                        void speakCustomText(briefingScript, briefingSourceLabel, briefingVoice)
                      }
                    />
                  )}

                  <MediRiteScheduler
                    calendars={calendars}
                    openSlots={openMediRiteSlots}
                    config={mediRiteConfig}
                    voiceName={briefingVoice}
                    userName={user?.displayName || user?.email?.split('@')[0] || 'Patient'}
                    onUpdateConfig={setMediRiteConfig}
                    onRequestConfirmBooking={(draft) => {
                      setBookingError(null);
                      setPendingBooking(draft);
                    }}
                    onSpeakText={(text, label) => void speakCustomText(text, label, briefingVoice)}
                    lastCreatedLink={lastCreatedEventLink}
                  />
                </>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mandatory Explicit Confirmation Modal Before Creating Google Calendar Event */}
      <ConfirmEventModal
        draft={pendingBooking}
        isSubmitting={isSubmittingBooking}
        error={bookingError}
        onCancel={() => {
          if (!isSubmittingBooking) setPendingBooking(null);
        }}
        onConfirm={() => void handleConfirmMediRiteBooking()}
      />
    </div>
  );
}
