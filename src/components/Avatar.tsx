'use client';

interface AvatarProps {
  name: string;
  size?: number;
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function Avatar({ name, size = 40 }: AvatarProps) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundColor: 'var(--color-roles-primary-container)',
        color: 'var(--color-roles-on-primary-container)',
        border: '2px solid var(--color-roles-on-primary)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 'var(--typography-title-medium-fontweight)',
        fontSize: `${Math.max(12, Math.round(size * 0.4))}px`,
        lineHeight: 1,
        flexShrink: 0,
        userSelect: 'none',
        cursor: 'pointer',
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

export default Avatar;
