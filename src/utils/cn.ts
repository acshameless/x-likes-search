import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getTweetUrl(postId: string, username?: string): string {
  const cleanUser = username?.replace(/^@/, '').trim();
  if (cleanUser && cleanUser !== 'unknown') {
    return `https://x.com/${cleanUser}/status/${postId}`;
  }
  return `https://x.com/i/status/${postId}`;
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}
