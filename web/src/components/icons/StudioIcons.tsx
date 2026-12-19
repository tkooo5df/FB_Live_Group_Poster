import type { SVGProps } from 'react';

export type StudioIconName =
  | 'publish'
  | 'schedule'
  | 'groups'
  | 'friends'
  | 'comments'
  | 'messages'
  | 'analytics'
  | 'growth'
  | 'marketplace'
  | 'integrations'
  | 'android'
  | 'ios'
  | 'workspace'
  | 'ai-flow'
  | 'queue'
  | 'success'
  | 'error'
  | 'warning';

export type StudioIconVariant = 'outline' | 'filled';

export interface StudioIconProps extends SVGProps<SVGSVGElement> {
  name: StudioIconName;
  variant?: StudioIconVariant;
  size?: number;
}

export function StudioIcon({
  name,
  variant = 'outline',
  size = 24,
  className = '',
  ...rest
}: StudioIconProps) {
  const isFilled = variant === 'filled';
  const fillMode = isFilled ? 'currentColor' : 'none';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {name === 'publish' && (
        <>
          <path
            d="M21 3 10 14"
          />
          <path
            d="M21 3 14.5 21l-3.8-7.2L3.5 10 21 3Z"
            fill={fillMode}
            fillOpacity={isFilled ? 0.18 : 0}
          />
        </>
      )}

      {name === 'schedule' && (
        <>
          <rect
            x="3"
            y="4.5"
            width="18"
            height="16.5"
            rx="3"
            fill={fillMode}
            fillOpacity={isFilled ? 0.15 : 0}
          />
          <path d="M8 2.5v3M16 2.5v3M3 9.5h18" />
          <path d="M12 13v3l2 1.5" />
        </>
      )}

      {name === 'groups' && (
        <>
          <circle cx="9" cy="8.5" r="3" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
          <circle cx="16.5" cy="9.5" r="2.25" fill={fillMode} fillOpacity={isFilled ? 0.15 : 0} />
          <path
            d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5"
            fill={fillMode}
            fillOpacity={isFilled ? 0.18 : 0}
          />
          <path d="M15.5 15c2.5.3 4.5 1.9 4.5 4.5" />
        </>
      )}

      {name === 'friends' && (
        <>
          <circle cx="9.5" cy="8" r="3.5" fill={fillMode} fillOpacity={isFilled ? 0.2 : 0} />
          <path
            d="M3 19.5c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5"
            fill={fillMode}
            fillOpacity={isFilled ? 0.15 : 0}
          />
          <path d="M18.5 8v5M16 10.5h5" />
        </>
      )}

      {name === 'comments' && (
        <>
          <path
            d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H9.5L5 20.5V17A2.5 2.5 0 0 1 4 14.5v-8Z"
            fill={fillMode}
            fillOpacity={isFilled ? 0.18 : 0}
          />
          <path d="M8.5 9.5h7M8.5 13h4.5" />
        </>
      )}

      {name === 'messages' && (
        <>
          <rect
            x="3"
            y="5"
            width="18"
            height="14"
            rx="3"
            fill={fillMode}
            fillOpacity={isFilled ? 0.16 : 0}
          />
          <path d="m4.5 7 7.5 5.5L19.5 7" />
        </>
      )}

      {name === 'analytics' && (
        <>
          <path d="M3.5 20.5h17" />
          <rect
            x="5.5"
            y="12"
            width="3"
            height="6.5"
            rx="1"
            fill={fillMode}
            fillOpacity={isFilled ? 0.25 : 0}
          />
          <rect
            x="10.5"
            y="7.5"
            width="3"
            height="11"
            rx="1"
            fill={fillMode}
            fillOpacity={isFilled ? 0.25 : 0}
          />
          <rect
            x="15.5"
            y="4"
            width="3"
            height="14.5"
            rx="1"
            fill={fillMode}
            fillOpacity={isFilled ? 0.25 : 0}
          />
        </>
      )}

      {name === 'growth' && (
        <>
          <path
            d="M3.5 17.5 9.5 11.5l4 4 7-8"
          />
          <path d="M15.5 7.5h5v5" />
          {isFilled && (
            <path
              d="M3.5 17.5 9.5 11.5l4 4 7-8V20H3.5v-2.5Z"
              stroke="none"
              fill="currentColor"
              fillOpacity={0.14}
            />
          )}
        </>
      )}

      {name === 'marketplace' && (
        <>
          <path
            d="M4 9.5 5.5 4.5h13L20 9.5a2.5 2.5 0 0 1-4 2 2.5 2.5 0 0 1-4 0 2.5 2.5 0 0 1-4 0 2.5 2.5 0 0 1-4-2Z"
            fill={fillMode}
            fillOpacity={isFilled ? 0.18 : 0}
          />
          <path d="M5.5 12v7.5h13V12M10 19.5V15h4v4.5" />
        </>
      )}

      {name === 'integrations' && (
        <>
          <path
            d="M9.5 14.5 6 18a2.8 2.8 0 0 1-4-4l3.5-3.5M14.5 9.5 18 6a2.8 2.8 0 0 1 4 4l-3.5 3.5"
            fill={fillMode}
            fillOpacity={isFilled ? 0.14 : 0}
          />
          <path d="m8.5 15.5 7-7" />
        </>
      )}

      {name === 'android' && (
        <>
          <rect
            x="6"
            y="3"
            width="12"
            height="18"
            rx="2.5"
            fill={fillMode}
            fillOpacity={isFilled ? 0.16 : 0}
          />
          <path d="M10 17.5h4M9.5 6h5" />
        </>
      )}

      {name === 'ios' && (
        <>
          <rect
            x="6.5"
            y="2.5"
            width="11"
            height="19"
            rx="3"
            fill={fillMode}
            fillOpacity={isFilled ? 0.16 : 0}
          />
          <path d="M10.5 5.5h3M11 18.5h2" />
        </>
      )}

      {name === 'workspace' && (
        <>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
        </>
      )}

      {name === 'ai-flow' && (
        <>
          <path
            d="m12 3 2.1 5.4L19.5 10.5l-5.4 2.1L12 18l-2.1-5.4L4.5 10.5l5.4-2.1L12 3Z"
            fill={fillMode}
            fillOpacity={isFilled ? 0.22 : 0}
          />
          <path d="M18.5 16.5v3M17 18h3" />
        </>
      )}

      {name === 'queue' && (
        <>
          <rect x="4" y="5" width="16" height="3.5" rx="1.2" fill={fillMode} fillOpacity={isFilled ? 0.22 : 0} />
          <rect x="4" y="10.25" width="16" height="3.5" rx="1.2" fill={fillMode} fillOpacity={isFilled ? 0.16 : 0} />
          <rect x="4" y="15.5" width="11" height="3.5" rx="1.2" fill={fillMode} fillOpacity={isFilled ? 0.12 : 0} />
        </>
      )}

      {name === 'success' && (
        <>
          <circle cx="12" cy="12" r="9" fill={fillMode} fillOpacity={isFilled ? 0.18 : 0} />
          <path d="m8.5 12.2 2.4 2.4 4.8-5.1" />
        </>
      )}

      {name === 'error' && (
        <>
          <circle cx="12" cy="12" r="9" fill={fillMode} fillOpacity={isFilled ? 0.18 : 0} />
          <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
        </>
      )}

      {name === 'warning' && (
        <>
          <path
            d="M10.4 4.6 3.3 17a1.8 1.8 0 0 0 1.6 2.7h14.2a1.8 1.8 0 0 0 1.6-2.7L13.6 4.6a1.8 1.8 0 0 0-3.2 0Z"
            fill={fillMode}
            fillOpacity={isFilled ? 0.18 : 0}
          />
          <path d="M12 9.5v4M12 16.5h.01" />
        </>
      )}
    </svg>
  );
}

export type PlatformBadgeName =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'linkedin'
  | 'snapchat'
  | 'whatsapp';

const PLATFORM_META: Record<PlatformBadgeName, { bg: string; fg: string; label: string }> = {
  facebook: { bg: '#1877F2', fg: '#FFFFFF', label: 'f' },
  instagram: { bg: '#E1306C', fg: '#FFFFFF', label: 'IG' },
  tiktok: { bg: '#111827', fg: '#FFFFFF', label: 'TT' },
  linkedin: { bg: '#0A66C2', fg: '#FFFFFF', label: 'in' },
  snapchat: { bg: '#FACC15', fg: '#111827', label: 'SC' },
  whatsapp: { bg: '#25D366', fg: '#FFFFFF', label: 'WA' }
};

export function PlatformBadge({
  platform,
  size = 16
}: {
  platform: PlatformBadgeName;
  size?: number;
}) {
  const meta = PLATFORM_META[platform];
  return (
    <span
      title={platform}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: 9999,
        backgroundColor: meta.bg,
        color: meta.fg,
        fontSize: Math.max(8, Math.round(size * 0.52)),
        fontWeight: 700,
        lineHeight: 1,
        flexShrink: 0
      }}
    >
      {meta.label}
    </span>
  );
}
