import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface BriefingEventInput {
  title: string;
  calendarName: string;
  startFormatted: string;
  endFormatted: string;
  isAllDay: boolean;
  location?: string;
  attendeesCount?: number;
  status?: string;
}

interface BriefingSlotInput {
  dayLabel: string;
  startLabel: string;
  endLabel: string;
}

const VALID_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/briefing', async (req: Request, res: Response) => {
    try {
      const {
        userName,
        currentTimeFormatted,
        windowLabel,
        events,
        openMediRiteSlots,
        includeMediRiteReminder,
      } = req.body as {
        userName?: string;
        currentTimeFormatted?: string;
        windowLabel?: string;
        events: BriefingEventInput[];
        openMediRiteSlots?: BriefingSlotInput[];
        includeMediRiteReminder?: boolean;
      };

      if (!Array.isArray(events)) {
        res.status(400).json({ error: 'Events array is required.' });
        return;
      }

      const ai = getGenAIClient();

      const eventLines =
        events.length === 0
          ? 'No scheduled appointments in this time window.'
          : events
              .map((ev, i) => {
                const timePart = ev.isAllDay
                  ? `All day (${ev.startFormatted})`
                  : `${ev.startFormatted} to ${ev.endFormatted}`;
                const locPart = ev.location ? ` at ${ev.location}` : '';
                return `${i + 1}. "${ev.title}" on calendar "${ev.calendarName}" — ${timePart}${locPart}`;
              })
              .join('\n');

      const slotLines =
        Array.isArray(openMediRiteSlots) && openMediRiteSlots.length > 0
          ? openMediRiteSlots
              .slice(0, 3)
              .map((s) => `- ${s.dayLabel}: ${s.startLabel} to ${s.endLabel}`)
              .join('\n')
          : 'No open daytime windows found in the scanned range.';

      const prompt = [
        `Prepare a clear, natural spoken appointment briefing for ${userName || 'the user'}.`,
        `Current local time: ${currentTimeFormatted || 'now'}.`,
        `Lookahead window: ${windowLabel || 'upcoming appointments'}.`,
        ``,
        `Appointments found across selected calendars:`,
        eventLines,
        ``,
        includeMediRiteReminder
          ? `Also include a brief, helpful closing reminder that they still want to call Medi-Rite to set up their appointment, and mention 1–2 of their best open calendar windows:\n${slotLines}`
          : '',
        ``,
        `Formatting rules for the spoken script:`,
        `- Write ONLY plain spoken prose meant to be read aloud cleanly by a voice assistant.`,
        `- Do NOT use markdown, bullet points, asterisks, emojis, or symbols like slashes.`,
        `- Pronounce times naturally (e.g., "at 9:30 AM", "from 2:00 to 3:00 PM").`,
        `- Mention which calendar an appointment belongs to when helpful, especially if multiple calendars are active.`,
        `- Note any back-to-back or overlapping appointments gently.`,
        `- Keep it concise, warm, and well-paced (around 45–120 words depending on event count).`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a calm, attentive personal scheduling assistant reading a user their calendar appointments aloud. Speak warmly, concisely, and clearly.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const script = (response.text ?? '').trim();
      if (!script) {
        res.status(502).json({ error: 'The model returned an empty briefing script.' });
        return;
      }

      res.json({ script });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate appointment briefing.';
      console.error('Briefing generation error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const { text, voiceName, style } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text to speak is required.' });
        return;
      }

      const safeVoice = voiceName && VALID_VOICES.has(voiceName) ? voiceName : 'Kore';
      const safeStyle = style?.trim() || 'Warm, clear, attentive personal assistant';

      const ai = getGenAIClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim().slice(0, 3500),
                speechMetadata: {
                  style: safeStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio data returned by the speech model.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate spoken audio.';
      console.error('TTS generation error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/medi-rite/script', async (req: Request, res: Response) => {
    try {
      const {
        userName,
        clinicName,
        appointmentType,
        durationMinutes,
        notes,
        openSlots,
      } = req.body as {
        userName?: string;
        clinicName?: string;
        appointmentType?: string;
        durationMinutes?: number;
        notes?: string;
        openSlots: BriefingSlotInput[];
      };

      const ai = getGenAIClient();
      const slotsText =
        Array.isArray(openSlots) && openSlots.length > 0
          ? openSlots
              .slice(0, 5)
              .map((s) => `- ${s.dayLabel}, ${s.startLabel} – ${s.endLabel}`)
              .join('\n')
          : 'No conflict-free slots were detected in the current search window.';

      const prompt = [
        `Write a brief, polite, ready-to-read phone call script for ${userName || 'a patient'} calling ${clinicName || 'Medi-Rite'} to book a ${durationMinutes || 30}-minute ${appointmentType || 'Medi-Rite appointment'}.`,
        notes ? `Extra patient context or reason: ${notes}` : '',
        `The patient's verified open calendar windows across all calendars are:`,
        slotsText,
        ``,
        `Return clean plain text with two short sections:`,
        `1. What to say when they answer (a natural 2–3 sentence opener mentioning the top 2–3 open windows clearly).`,
        `2. Quick confirmation checklist (3 brief questions to verify before hanging up: exact date & time, clinic address or suite, and anything to bring or prep).`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a practical personal assistant preparing a concise phone call script for booking a medical/pharmacy appointment.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const callScript = (response.text ?? '').trim();
      if (!callScript) {
        res.status(502).json({ error: 'The model returned an empty call script.' });
        return;
      }

      res.json({ callScript });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate Medi-Rite call script.';
      console.error('Medi-Rite script error:', err);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
