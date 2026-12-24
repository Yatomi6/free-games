const COLORS: Record<string, string> = {
  epic: '#202124',
  steam: '#1b4a7a',
  gog: '#6b2d8c',
  itch: '#e5484d',
  indiegala: '#c2185b',
  humble: '#c62828',
  prime: '#0f8fd6',
  ubisoft: '#2b6cd4',
  xbox: '#107c10',
  ea: '#b3261e',
  battlenet: '#1482c9',
  alienware: '#1a73e8',
  stove: '#e8531f',
  fanatical: '#e8710a',
  gmg: '#d84315',
  square: '#8e244d',
  twitch: '#9146ff',
  gamerpower: '#e65100',
  other: '#5f6368',
};

const MARKS: Record<string, string> = { itch: 'i' };

interface ProviderAvatarProps {
  providerKey: string;
  provider: string;
  size?: number;
}

/** Small coloured circle with the provider initial, Google-contact style. */
export function ProviderAvatar({ providerKey, provider, size = 20 }: ProviderAvatarProps) {
  const background = COLORS[providerKey] ?? COLORS.other;
  const mark = MARKS[providerKey] ?? (provider.trim()[0]?.toUpperCase() || '?');
  return (
    <span
      className="pavatar"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.56)), background }}
      aria-hidden="true"
    >
      {mark}
    </span>
  );
}
