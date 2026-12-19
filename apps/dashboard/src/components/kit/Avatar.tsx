const LANES = 8;

export function laneForName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return (hash % LANES) + 1;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

export function Avatar({ name, lane }: { name: string; lane?: number }) {
  const n = lane ?? laneForName(name);
  return (
    <span className="kit-avatar" style={{ borderColor: `var(--lane-${n})`, color: `var(--lane-${n})` }} aria-label={name} role="img">
      {initials(name)}
    </span>
  );
}
