import type { UpiAppId } from '../utils/upiQr';

interface UpiAppLogoProps {
  appId: UpiAppId;
  className?: string;
}

/**
 * Clean, high-contrast brand emblems for PhonePe, Google Pay (GPay), Paytm,
 * and Other UPI Apps — rendered inline as crisp SVGs with zero external dependencies.
 */
export function UpiAppLogo({ appId, className = 'w-11 h-11' }: UpiAppLogoProps) {
  if (appId === 'phonepe') {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="48" height="48" rx="14" fill="#5F259F" />
        <path
          d="M14 16.5H34"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M27.8 16.5V33.5"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M19.2 16.5V23.2C19.2 26.2 21.3 28.2 24.4 28.2C26.1 28.2 27.1 27.6 27.8 26.9"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20.5 11.4L27.5 16.2"
          stroke="#D8B4FE"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (appId === 'gpay') {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect
          x="0.75"
          y="0.75"
          width="46.5"
          height="46.5"
          rx="13.25"
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="1.5"
        />
        {/* Crisp 4-color Google G emblem */}
        <path
          d="M35.5 24.25C35.5 23.38 35.42 22.55 35.28 21.75H24V26.48H30.45C30.17 27.98 29.32 29.25 28.04 30.11V33.15H31.92C34.19 31.06 35.5 27.95 35.5 24.25Z"
          fill="#4285F4"
        />
        <path
          d="M24 36C27.24 36 29.96 34.92 31.92 33.15L28.04 30.11C26.97 30.83 25.6 31.26 24 31.26C20.89 31.26 18.25 29.16 17.31 26.34H13.31V29.46C15.27 33.35 19.32 36 24 36Z"
          fill="#34A853"
        />
        <path
          d="M17.31 26.34C17.07 25.62 16.93 24.83 16.93 24C16.93 23.17 17.07 22.38 17.31 21.66V18.54H13.31C12.48 20.19 12 22.04 12 24C12 25.96 12.48 27.81 13.31 29.46L17.31 26.34Z"
          fill="#FBBC05"
        />
        <path
          d="M24 16.74C25.76 16.74 27.34 17.35 28.58 18.54L32.01 15.11C29.95 13.19 27.23 12 24 12C19.32 12 15.27 14.65 13.31 18.54L17.31 21.66C18.25 18.84 20.89 16.74 24 16.74Z"
          fill="#EA4335"
        />
      </svg>
    );
  }

  if (appId === 'paytm') {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect
          x="0.75"
          y="0.75"
          width="46.5"
          height="46.5"
          rx="13.25"
          fill="#F0F9FF"
          stroke="#BAE6FD"
          strokeWidth="1.5"
        />
        <rect x="6" y="16" width="36" height="16" rx="5" fill="#002970" />
        <rect x="25.5" y="16" width="16.5" height="16" rx="5" fill="#00BAF2" />
        <rect x="24" y="16" width="5" height="16" fill="#00BAF2" />
        <text
          x="15.5"
          y="27"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="9.2"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="-0.3"
        >
          Pay
        </text>
        <text
          x="33.5"
          y="27"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="9.2"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="-0.3"
        >
          tm
        </text>
      </svg>
    );
  }

  // Other UPI Apps — NPCI-inspired tricolor arrow mark
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="0.75"
        y="0.75"
        width="46.5"
        height="46.5"
        rx="13.25"
        fill="#FFF7ED"
        stroke="#FED7AA"
        strokeWidth="1.5"
      />
      <path d="M16 14L26.5 24L16 34H21.2L31.7 24L21.2 14H16Z" fill="#F37021" />
      <path d="M23.5 14L34 24L23.5 34H28.7L39.2 24L28.7 14H23.5Z" fill="#097939" />
    </svg>
  );
}
