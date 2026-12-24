import { useId } from 'react';

export function Logo({ size = 36 }: { size?: number }) {
  const rawId = useId();
  const id = `logo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4d90fe" />
          <stop offset="0.55" stopColor="#1a73e8" />
          <stop offset="1" stopColor="#0b57d0" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="118" fill={`url(#${id})`} />
      <circle cx="110" cy="80" r="170" fill="#ffffff" opacity="0.08" />
      <circle cx="430" cy="470" r="190" fill="#0a3f9e" opacity="0.28" />
      <ellipse cx="206" cy="164" rx="45" ry="30" transform="rotate(-18 206 164)" fill="none" stroke="#ffffff" strokeWidth="24" />
      <ellipse cx="306" cy="164" rx="45" ry="30" transform="rotate(18 306 164)" fill="none" stroke="#ffffff" strokeWidth="24" />
      <circle cx="256" cy="184" r="27" fill="#ffffff" />
      <rect x="142" y="252" width="228" height="150" rx="24" fill="#ffffff" />
      <rect x="116" y="200" width="280" height="66" rx="20" fill="#ffffff" />
      <rect x="232" y="200" width="48" height="202" fill="#0b57d0" />
      <circle cx="398" cy="398" r="64" fill="#34a853" stroke="#ffffff" strokeWidth="14" />
      <path d="M369 399l21 21 39-44" fill="none" stroke="#ffffff" strokeWidth="21" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
