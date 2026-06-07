/**
 * Global CSS keyframes injected once via JSS.
 * Import `injectGlobal` from jss-preset-default or use a useEffect.
 * We export them as plain JS objects so each component can embed
 * them directly in its own JSS sheet via `@keyframes`.
 */

export const fadeInUp = {
  from: { opacity: 0, transform: 'translateY(26px)' },
  to:   { opacity: 1, transform: 'translateY(0)' },
};

export const fadeInDown = {
  from: { opacity: 0, transform: 'translateY(-20px)' },
  to:   { opacity: 1, transform: 'translateY(0)' },
};

export const shimmer = {
  '0%':   { backgroundPosition: '-220% center' },
  '100%': { backgroundPosition:  '220% center' },
};

export const pulseGlow = {
  '0%':   { boxShadow: '0 0 0 0 rgba(255,255,255,0.26)' },
  '60%':  { boxShadow: '0 0 0 13px rgba(255,255,255,0)' },
  '100%': { boxShadow: '0 0 0 0   rgba(255,255,255,0)' },
};

export const bgDrift = {
  '0%':   { transform: 'scale(1.04) translateY(0px)' },
  '50%':  { transform: 'scale(1.07) translateY(-6px)' },
  '100%': { transform: 'scale(1.04) translateY(0px)' },
};
