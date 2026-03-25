import { useState, useEffect, useRef } from 'react';

export type SubtitleCue = {
  startTime: number;
  endTime: number;
  text: string;
};

export type SubtitleTrack = {
  language_code: string;
  label: string;
  audio_language: string | null;
  is_episode_level: boolean;
};

function parseVTT(vttText: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const lines = vttText.trim().split('\n');
  let i = 0;

  while (i < lines.length && !lines[i].includes('-->')) {
    i++;
  }

  while (i < lines.length) {
    const line = lines[i].trim();

    if (line.includes('-->')) {
      const [startStr, endStr] = line.split('-->').map((s) => s.trim());
      const startTime = parseTimestamp(startStr);
      const endTime = parseTimestamp(endStr);

      const textLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== '') {
        textLines.push(lines[i].trim());
        i++;
      }

      if (textLines.length > 0 && !isNaN(startTime) && !isNaN(endTime)) {
        cues.push({ startTime, endTime, text: textLines.join('\n') });
      }
    } else {
      i++;
    }
  }

  return cues;
}

function parseTimestamp(ts: string): number {
  const parts = ts.split(':');
  if (parts.length === 3) {
    const [h, m, s] = parts;
    return parseFloat(h) * 3600 + parseFloat(m) * 60 + parseFloat(s);
  } else if (parts.length === 2) {
    const [m, s] = parts;
    return parseFloat(m) * 60 + parseFloat(s);
  }
  return NaN;
}

/**
 * Derive caption VTT URL from the stream URL.
 *
 * Cloudflare stream URL:
 *   https://videodelivery.net/{signed_token}/manifest/video.m3u8
 *   -> https://videodelivery.net/{signed_token}/captions/{lang}
 *
 * Bunny stream URL (token-authenticated):
 *   https://{host}/{bcdn_token=...&expires=...&token_path=...}/{video_id}/playlist.m3u8
 *   -> https://{host}/{bcdn_token=...&expires=...&token_path=...}/{video_id}/captions/{lang}.vtt
 */
function buildCaptionUrl(streamUrl: string, provider: string, language: string): string | null {
  try {
    if (provider === 'bunny') {
      // Bunny captions are public — no auth token needed.
      // Extract host and video_id from stream URL.
      // Stream URL: https://{host}/{token_path}/{video_id}/playlist.m3u8
      // Caption URL: https://{host}/{video_id}/captions/{lang}.vtt
      const url = new URL(streamUrl);
      // Find the video_id (UUID format) in the path
      const uuidMatch = url.pathname.match(
        /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
      );
      if (!uuidMatch) return null;
      const videoId = uuidMatch[1];
      return `${url.origin}/${videoId}/captions/${language}.vtt`;
    } else {
      // Cloudflare: replace /manifest/video.m3u8 with /captions/{lang}
      const manifestIndex = streamUrl.indexOf('/manifest/');
      if (manifestIndex === -1) return null;
      const base = streamUrl.substring(0, manifestIndex);
      return `${base}/captions/${language}`;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

type UseSubtitlesParams = {
  subtitleTracks: SubtitleTrack[];
  currentAudioLanguage: string;
  selectedSubtitleLanguage: string;
  currentTime: number;
  enabled: boolean;
  streamUrl?: string | null;
  provider?: string | null;
};

export function useSubtitles({
  subtitleTracks,
  currentAudioLanguage,
  selectedSubtitleLanguage,
  currentTime,
  enabled,
  streamUrl,
  provider,
}: UseSubtitlesParams) {
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [activeCueText, setActiveCueText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fetchedKeyRef = useRef<string>('');

  const availableTracks = subtitleTracks.filter(
    (t) => t.is_episode_level || t.audio_language === currentAudioLanguage
  );

  // Resolve subtitle language: prefer selected, fallback to 'en', skip if neither exists
  const resolvedLanguage = (() => {
    if (availableTracks.some((t) => t.language_code === selectedSubtitleLanguage)) {
      return selectedSubtitleLanguage;
    }
    if (availableTracks.some((t) => t.language_code === 'en')) {
      return 'en';
    }
    return null;
  })();

  // Fetch and parse VTT when subtitle language or stream URL changes
  useEffect(() => {
    if (!enabled || !streamUrl || !provider || !resolvedLanguage) {
      setCues([]);
      setActiveCueText(null);
      return;
    }

    const fetchKey = `${streamUrl}_${resolvedLanguage}`;
    if (fetchKey === fetchedKeyRef.current) return;

    const vttUrl = buildCaptionUrl(streamUrl, provider, resolvedLanguage);
    console.log('[Subtitles] Fetching VTT:', vttUrl);

    if (!vttUrl) {
      setCues([]);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch(vttUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((vttText) => {
        if (cancelled) return;
        const parsed = parseVTT(vttText);
        console.log('[Subtitles] Parsed', parsed.length, 'cues');
        setCues(parsed);
        fetchedKeyRef.current = fetchKey;
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.log('[Subtitles] Fetch failed:', err.message);
        setCues([]);
        fetchedKeyRef.current = '';
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, streamUrl, provider, resolvedLanguage]);

  // Match current time to active cue — only update state when text changes
  const prevCueTextRef = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || cues.length === 0) {
      if (prevCueTextRef.current !== null) {
        prevCueTextRef.current = null;
        setActiveCueText(null);
      }
      return;
    }

    const active = cues.find((cue) => currentTime >= cue.startTime && currentTime <= cue.endTime);
    const newText = active?.text ?? null;
    if (newText !== prevCueTextRef.current) {
      prevCueTextRef.current = newText;
      setActiveCueText(newText);
    }
  }, [currentTime, cues, enabled]);

  return {
    activeCueText,
    availableTracks,
    loading,
    hasCues: cues.length > 0,
  };
}
