import { extractYouTubeVideoId, STREAM_PROVIDERS } from '../shared/index.js';

export type StreamProvider = (typeof STREAM_PROVIDERS)[number];

export interface ProviderStatus {
  provider: StreamProvider;
  label: string;
  configured: boolean;
  requiresCredentials: boolean;
  note: string;
}

/** Reports real configuration readiness for each streaming/video provider without faking credentials. */
export function getProviderStatuses(): ProviderStatus[] {
  const ivsConfigured = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_IVS_CHANNEL_ARN);
  const zoomConfigured = Boolean(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
  const agoraConfigured = Boolean(process.env.AGORA_APP_ID && process.env.AGORA_APP_CERTIFICATE);
  return [
    { provider: 'youtube', label: 'YouTube Live / Video', configured: true, requiresCredentials: false, note: 'Embeds via privacy-enhanced YouTube URL.' },
    { provider: 'vimeo', label: 'Vimeo', configured: true, requiresCredentials: false, note: 'Embeds via Vimeo player URL.' },
    { provider: 'drive', label: 'Google Drive', configured: true, requiresCredentials: false, note: 'Embeds via Drive preview URL.' },
    { provider: 'local_video', label: 'Udvexa Protected Video Storage', configured: true, requiresCredentials: false, note: 'Multipart chunk upload with gated Range streaming.' },
    { provider: 'zoom', label: 'Zoom Meeting', configured: zoomConfigured, requiresCredentials: true, note: zoomConfigured ? 'Zoom API credentials active.' : 'Paste Zoom meeting link directly, or configure ZOOM_* keys in backend/.env.' },
    { provider: 'meet', label: 'Google Meet', configured: true, requiresCredentials: false, note: 'Paste Google Meet URL for enrolled students.' },
    { provider: 'aws_ivs', label: 'AWS IVS', configured: ivsConfigured, requiresCredentials: true, note: ivsConfigured ? 'AWS IVS credentials detected.' : 'Configure AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and AWS_IVS_CHANNEL_ARN in backend/.env.' },
    { provider: 'agora', label: 'Agora RTC', configured: agoraConfigured, requiresCredentials: true, note: agoraConfigured ? 'Agora credentials detected.' : 'Configure AGORA_APP_ID and AGORA_APP_CERTIFICATE in backend/.env.' },
    { provider: 'custom', label: 'Custom Meeting / Stream URL', configured: true, requiresCredentials: false, note: 'Any valid HTTPS stream or meeting link.' },
  ];
}

export function validateProviderLink(provider: StreamProvider, url: string): { ok: boolean; reason?: string } {
  if (!url) return { ok: true };
  if (/^\/api\/v1\/media\/video\/[a-zA-Z0-9_-]+$/.test(url)) return { ok: true };
  try {
    const u = new URL(url);
    if (!['https:', 'http:'].includes(u.protocol)) return { ok: false, reason: 'URL must start with https://' };
    const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
      const hasVideoId = Boolean(extractYouTubeVideoId(url));
      const isChannelLive = host === 'youtube.com' && /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+)\/live\/?$/i.test(u.pathname);
      if (!hasVideoId && !isChannelLive) {
        return { ok: false, reason: 'Enter a valid YouTube link (watch?v=..., youtu.be/..., or /live/...)' };
      }
    }
    if (provider === 'zoom' && !u.hostname.includes('zoom.us')) return { ok: false, reason: 'Provide a valid zoom.us link' };
    if (provider === 'meet' && !u.hostname.includes('meet.google.com')) return { ok: false, reason: 'Provide a valid meet.google.com link' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Enter a valid URL' };
  }
}
