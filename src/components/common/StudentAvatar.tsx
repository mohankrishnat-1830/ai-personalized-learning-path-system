import React, { useState } from 'react';
import './StudentAvatar.css';

interface StudentAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function getInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'S';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function StudentAvatar({ name, avatarUrl, size = 'sm', className = '' }: StudentAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const validUrl = typeof avatarUrl === 'string' && avatarUrl.trim().length > 0 && !imgError;

  return (
    <span
      className={`student-avatar student-avatar--${size} ${className}`.trim()}
      aria-label={name ? `${name} avatar` : 'User avatar'}
    >
      {validUrl ? (
        <img
          src={avatarUrl!}
          alt={name || 'User avatar'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="student-avatar__img"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </span>
  );
}
