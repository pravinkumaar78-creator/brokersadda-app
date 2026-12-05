import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier 1 Google Maps Platform Quota & Auth Diagnostics (Maps JS API)
const MAPS_ERROR_PATTERNS: Array<{ pattern: RegExp; code: string; message: string; isQuota?: boolean }> = [
  {
    pattern: /OverQuotaMapError|QuotaExceededError|OVER_QUERY_LIMIT/i,
    code: 'OVER_QUOTA',
    message: 'Google Maps Platform quota reached for this API key.',
    isQuota: true,
  },
  {
    pattern: /RefererNotAllowedMapError/i,
    code: 'REFERER_NOT_ALLOWED',
    message:
      'Google Maps API key HTTP referrer restriction blocked this domain. Add both the preview URL and https://brokersadda.in/* in Google Cloud Console.',
  },
  {
    pattern: /BillingNotEnabledMapError/i,
    code: 'BILLING_NOT_ENABLED',
    message: 'Google Cloud billing is not enabled for the configured Google Maps Platform project.',
  },
  {
    pattern: /ApiNotActivatedMapError/i,
    code: 'API_NOT_ACTIVATED',
    message: 'Maps JavaScript API or Places API (New) is not enabled for the configured Google Cloud project.',
  },
  {
    pattern: /InvalidKeyMapError/i,
    code: 'INVALID_KEY',
    message: 'The configured Google Maps API key is invalid or revoked.',
  },
  {
    pattern: /RequestDeniedMapError/i,
    code: 'REQUEST_DENIED',
    message: 'Google Maps Platform denied this request. Verify API key restrictions and enabled APIs.',
  },
];

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(
    new CustomEvent('gmp-maps-error', {
      detail: {
        code: 'AUTH_FAILURE',
        message:
          'Google Maps JavaScript API authentication failed. Verify API key restrictions, allowed HTTP referrers, and billing status.',
      },
    })
  );
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  for (const entry of MAPS_ERROR_PATTERNS) {
    if (entry.pattern.test(msg)) {
      window.dispatchEvent(
        new CustomEvent('gmp-maps-error', {
          detail: { code: entry.code, message: entry.message },
        })
      );
      if (entry.isQuota) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      break;
    }
  }
};

createRoot(document.getElementById('root')!).render(<App />);
