interface AvatarProps {
  name: string;
  size?: number;
  hue?: number;
}

/** Initials on a soft tint of the person's hue. Text is dark enough to pass 4.5:1. */
export function Avatar({ name, size = 28, hue }: AvatarProps) {
  const initials = name.trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  const h = hue ?? ([...name].reduce((s, c) => s + c.charCodeAt(0), 0) * 37) % 360;
  return (
    <div
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        background: `oklch(0.94 0.035 ${h})`,
        color: `oklch(0.42 0.11 ${h})`,
      }}
    >
      {initials}
    </div>
  );
}
