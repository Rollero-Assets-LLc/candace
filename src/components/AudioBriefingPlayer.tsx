import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { VoiceName } from '../types';

interface AudioBriefingPlayerProps {
  script: string | null;
  audioBase64: string | null;
  voiceName: VoiceName;
  isGenerating: boolean;
  error: string | null;
  autoPlaySignal: number;
  sourceLabel: string;
  onRegenerate: () => void;
}

export const AudioBriefingPlayer: React.FC<AudioBriefingPlayerProps> = ({
  script,
  audioBase64,
  voiceName,
  isGenerating,
  error,
  autoPlaySignal,
  sourceLabel,
  onRegenerate,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.15 | 1.25>(1);
  const [usingBrowserFallback, setUsingBrowserFallback] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!audioBase64) {
      setAudioUrl(null);
      return;
    }

    const byteCharacters = atob(audioBase64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: 'audio/wav' });
    const objectUrl = URL.createObjectURL(blob);
    setAudioUrl(objectUrl);
    setUsingBrowserFallback(false);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [audioBase64]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioUrl]);

  useEffect(() => {
    if (autoPlaySignal === 0) return;

    if (audioUrl && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Browser autoplay may require interaction if tab wasn't focused yet
          setIsPlaying(false);
        });
    } else if (!audioUrl && script && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(script);
      utterance.rate = playbackRate;
      utterance.onend = () => setIsPlaying(false);
      utterance.onerror = () => setIsPlaying(false);
      setUsingBrowserFallback(true);
      setIsPlaying(true);
      window.speechSynthesis.speak(utterance);
    }
  }, [autoPlaySignal, audioUrl, script, playbackRate]);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const togglePlayPause = () => {
    if (audioUrl && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.playbackRate = playbackRate;
        audioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
      return;
    }

    if (script && 'speechSynthesis' in window) {
      if (isPlaying) {
        window.speechSynthesis.cancel();
        setIsPlaying(false);
      } else {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(script);
        utterance.rate = playbackRate;
        utterance.onend = () => setIsPlaying(false);
        utterance.onerror = () => setIsPlaying(false);
        setUsingBrowserFallback(true);
        setIsPlaying(true);
        window.speechSynthesis.speak(utterance);
      }
    }
  };

  const handleRestart = () => {
    if (audioUrl && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else if (script && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(script);
      utterance.rate = playbackRate;
      utterance.onend = () => setIsPlaying(false);
      setUsingBrowserFallback(true);
      setIsPlaying(true);
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const formatSeconds = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Voice Briefing Player
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            <span>{sourceLabel}</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span>Voice: {usingBrowserFallback ? 'Device Speech' : voiceName}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Playback speed">
            {([1, 1.15, 1.25] as const).map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-mono-tabular font-medium transition-colors ${
                  playbackRate === rate
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRegenerate}
            disabled={isGenerating}
            className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {isGenerating ? 'Preparing Audio...' : 'Refresh Briefing'}
          </button>
        </div>
      </div>

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={() => {
            if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
          }}
          onLoadedMetadata={() => {
            if (audioRef.current) setDuration(audioRef.current.duration);
          }}
          onEnded={() => setIsPlaying(false)}
        />
      )}

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {isGenerating && !script && (
        <div className="mt-4 space-y-2.5 py-2" aria-busy="true">
          <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
        </div>
      )}

      {!isGenerating && !script && !error && (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
          <Volume2 className="mx-auto h-5 w-5 text-slate-400" />
          <p className="mt-2 text-sm text-slate-600">
            Click <span className="font-medium text-slate-900">Read Appointments Now</span> or wait for your scheduled readout time to hear your upcoming calendar appointments.
          </p>
        </div>
      )}

      {script && (
        <div className="mt-4">
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <button
              type="button"
              onClick={togglePlayPause}
              disabled={isGenerating}
              aria-label={isPlaying ? 'Pause spoken briefing' : 'Play spoken briefing'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
            </button>

            <div className="min-w-0 flex-1">
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={0.1}
                value={audioUrl ? currentTime : 0}
                disabled={!audioUrl || duration === 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (audioRef.current) {
                    audioRef.current.currentTime = val;
                    setCurrentTime(val);
                  }
                }}
                aria-label="Audio playback progress"
                className="h-1.5 w-full cursor-pointer accent-teal-700 disabled:cursor-default"
              />
            </div>

            <span className="font-mono-tabular shrink-0 text-xs text-slate-600">
              {audioUrl ? `${formatSeconds(currentTime)} / ${formatSeconds(duration)}` : 'Ready'}
            </span>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart readout"
              className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop readout"
              className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
            >
              <VolumeX className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3.5 text-sm leading-relaxed text-slate-700">
            <p className="whitespace-pre-line">{script}</p>
          </div>
        </div>
      )}
    </section>
  );
};
