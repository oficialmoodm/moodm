import type { MusicAppId } from './appUsageTracker';

export function MusicAppLogo({ appId, size = 28 }: { appId: MusicAppId; size?: number }) {
  switch (appId) {
    case 'spotify':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="16" fill="#1DB954" />
          <path
            d="M23.1 14.3c-4.2-2.5-11.1-2.7-15.1-1.5-.6.2-1.3-.2-1.5-.8-.2-.6.2-1.3.8-1.5 4.6-1.4 12.2-1.1 17 1.7.6.3.8 1.1.4 1.7-.3.5-1.1.7-1.6.4zm-.1 3.8c-.3.5-1 .6-1.5.3-3.5-2.1-8.8-2.8-12.9-1.5-.5.2-1.1-.1-1.3-.6-.2-.5.1-1.1.6-1.3 4.7-1.4 10.6-.7 14.7 1.8.5.3.6.9.4 1.3zm-1.4 3.6c-.2.4-.8.5-1.2.3-3-1.8-6.8-2.2-11.3-1.2-.4.1-.9-.2-1-.6-.1-.4.2-.9.6-1 4.9-1.1 9.1-.6 12.5 1.4.4.2.6.7.4 1.1z"
            fill="#07150C"
          />
        </svg>
      );

    case 'apple_music':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <defs>
            <linearGradient id="am-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FA5C7C" />
              <stop offset="100%" stopColor="#FA233B" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="8" fill="url(#am-grad)" />
          <path
            d="M22.2 8.2l-9.2 1.9c-.6.1-1 .6-1 1.2v9.4c-.6-.3-1.4-.4-2.1-.1-1.4.5-2.2 1.8-1.8 3 .4 1.1 1.8 1.6 3.2 1.1 1.2-.4 2-1.4 2-2.5V14.3l7.9-1.6v6.2c-.6-.3-1.4-.4-2.1-.1-1.4.5-2.2 1.8-1.8 3 .4 1.1 1.8 1.6 3.2 1.1 1.2-.4 2-1.4 2-2.5V9.1c0-.6-.6-1.1-1.3-.9z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'youtube':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect x="1" y="5" width="30" height="22" rx="6.5" fill="#FF0000" />
          <path d="M13 11.4l8.4 4.6-8.4 4.6v-9.2z" fill="#FFFFFF" />
        </svg>
      );

    case 'youtube_music':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="16" fill="#FF0033" />
          <circle cx="16" cy="16" r="9.6" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
          <path d="M13.6 12l7.2 4-7.2 4v-8z" fill="#FFFFFF" />
        </svg>
      );

    case 'moodm':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#181C24" stroke="rgba(255,255,255,0.18)" />
          <text
            x="16"
            y="21"
            textAnchor="middle"
            fill="#F4F5F7"
            fontSize="14"
            fontWeight="700"
            fontFamily="Georgia, serif"
          >
            m.
          </text>
        </svg>
      );

    case 'tidal':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#0B0D11" stroke="rgba(255,255,255,0.14)" />
          <path
            d="M10 10.5l3 3-3 3-3-3 3-3zm6 0l3 3-3 3-3-3 3-3zm6 0l3 3-3 3-3-3 3-3zm-6 6l3 3-3 3-3-3 3-3z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'soundcloud':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#FF5500" />
          <path
            d="M23.2 15.2c-.3 0-.6.1-.8.2-.4-2.4-2.5-4.2-5-4.2-.6 0-1.2.1-1.7.3-.2.1-.3.2-.3.4v8.2c0 .2.2.4.4.4h7.4c1.5 0 2.8-1.2 2.8-2.7s-1.3-2.6-2.8-2.6zM13.5 12.6c-.4 0-.7.3-.7.7v6.8c0 .4.3.7.7.7s.7-.3.7-.7v-6.8c0-.4-.3-.7-.7-.7zm-2.4 1.6c-.4 0-.7.3-.7.7v5.2c0 .4.3.7.7.7s.7-.3.7-.7v-5.2c0-.4-.3-.7-.7-.7zm-2.4 1.8c-.4 0-.7.3-.7.7v3.4c0 .4.3.7.7.7s.7-.3.7-.7v-3.4c0-.4-.3-.7-.7-.7z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'deezer':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#A238FF" />
          <path
            d="M16 23.6s-6.8-4.2-6.8-9.2c0-2.4 1.8-4.2 4-4.2 1.3 0 2.3.6 2.8 1.6.5-1 1.5-1.6 2.8-1.6 2.2 0 4 1.8 4 4.2 0 5-6.8 9.2-6.8 9.2z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'amazon_music':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#00A8E1" />
          <path
            d="M8.5 19.2c4.4 2.7 10.6 2.7 15 0 .4-.2.9.2.6.6-2.4 2.8-6.4 3.9-10.3 3.4-2.3-.3-4.4-1.2-5.9-2.7-.3-.4 0-1.5.6-1.3z"
            fill="#FFFFFF"
          />
          <path d="M12.5 10.5h7v2.2h-7v-2.2zm-1.5 3.6h10v2.2h-10v-2.2z" fill="#FFFFFF" />
        </svg>
      );

    default:
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#2A2F3A" />
          <path
            d="M16 9a7 7 0 0 0-7 7v5a2 2 0 0 0 2 2h1.5v-6H11v-1a5 5 0 0 1 10 0v1h-1.5v6H21a2 2 0 0 0 2-2v-5a7 7 0 0 0-7-7z"
            fill="#D8DCE6"
          />
        </svg>
      );
  }
}
