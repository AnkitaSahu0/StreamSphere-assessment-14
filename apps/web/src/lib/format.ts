export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${s}s`;
}

export function formatTimecode(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatPrice(cents: number): string {
  if (cents === 0) return 'Free';
  return `$${(cents / 100).toFixed(2)}`;
}

export function tierLabel(tierRank: number): string {
  switch (tierRank) {
    case 0:
      return 'Free';
    case 1:
      return 'Essential';
    case 2:
      return 'Plus';
    case 3:
      return 'Ultra';
    default:
      return 'Member';
  }
}

export function roleDisplayName(role: string): string {
  const map: Record<string, string> = {
    viewer: 'Member',
    content_editor: 'Content Editor',
    media_ops_engineer: 'Media Operations',
    subscription_support: 'Subscriber Support',
    administrator: 'Administrator'
  };
  return map[role] ?? 'Member';
}
