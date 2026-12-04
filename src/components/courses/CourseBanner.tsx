import React, { useState } from 'react';
import { BookOpen, Clock, Layers, Star, Users } from 'lucide-react';
import { getDifficultyBadgeMeta, normalizeDifficultyTier } from '../../utils/lms';
import './CourseBanner.css';

interface CourseBannerProps {
  title: string;
  category?: string;
  difficulty?: string;
  bannerUrl?: string | null;
  thumbnailUrl?: string | null;
  bannerTheme?: string | null;
  durationHours?: number;
  modulesCount?: number;
  topicsCount?: number;
  enrolledCount?: number;
  rating?: number | null;
  ratingCount?: number;
  instructor?: string;
  variant?: 'card' | 'hero' | 'compact';
  showOverlayMeta?: boolean;
  className?: string;
}

function getFallbackGradient(bannerTheme?: string | null, difficulty?: string | null): string {
  if (bannerTheme === 'ocean-slate') {
    return 'linear-gradient(135deg, #18181b 0%, #312e81 52%, #0e7490 100%)';
  }
  if (bannerTheme === 'sunset-amber') {
    return 'linear-gradient(135deg, #1c1917 0%, #92400e 52%, #6d28d9 100%)';
  }
  const tier = normalizeDifficultyTier(difficulty);
  if (tier === 'easy') {
    return 'linear-gradient(135deg, #09261f 0%, #065f46 52%, #0891b2 100%)';
  }
  if (tier === 'advanced') {
    return 'linear-gradient(135deg, #1a1033 0%, #5b21b6 54%, #0e7490 100%)';
  }
  return 'linear-gradient(135deg, #17152e 0%, #4338ca 52%, #7c3aed 100%)';
}

export function CourseBanner({
  title,
  category,
  difficulty,
  bannerUrl,
  thumbnailUrl,
  bannerTheme,
  durationHours,
  modulesCount,
  topicsCount,
  enrolledCount,
  rating,
  ratingCount,
  instructor,
  variant = 'card',
  showOverlayMeta = true,
  className = '',
}: CourseBannerProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = variant === 'compact' ? thumbnailUrl || bannerUrl : bannerUrl || thumbnailUrl;
  const hasImage = Boolean(resolvedSrc && resolvedSrc.trim()) && !imgFailed;
  const diffMeta = getDifficultyBadgeMeta(difficulty);
  const fallbackBg = getFallbackGradient(bannerTheme, difficulty);

  return (
    <div
      className={`course-banner aspect-video w-full ${
        variant === 'hero' ? 'rounded-2xl' : variant === 'compact' ? 'rounded-xl' : ''
      } ${className}`}
      style={{ background: fallbackBg }}
    >
      {hasImage ? (
        <img
          src={resolvedSrc!}
          alt={`${title} course banner`}
          onError={() => setImgFailed(true)}
          className="course-banner__img"
          loading="lazy"
        />
      ) : (
        <svg
          className="course-banner__svg"
          viewBox="0 0 640 360"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern id="cb-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" stroke="white" strokeOpacity="0.35" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="640" height="360" fill="url(#cb-grid)" />
          <circle cx="530" cy="74" r="92" stroke="white" strokeOpacity="0.35" strokeWidth="1.5" />
          <circle cx="530" cy="74" r="56" stroke="white" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="6 6" />
          <path
            d="M420 265 L485 205 L535 235 L605 160"
            stroke="white"
            strokeOpacity="0.6"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="44" y="210" width="120" height="84" rx="12" stroke="white" strokeOpacity="0.4" strokeWidth="1.5" />
          <path d="M68 242 H138 M68 260 H118" stroke="white" strokeOpacity="0.5" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}

      <div className="course-banner__scrim" />

      <div
        className={`relative z-10 h-full flex flex-col justify-between text-white ${
          variant === 'compact' ? 'p-2.5' : variant === 'hero' ? 'p-5 sm:p-7' : 'p-4'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 font-bold uppercase tracking-wider rounded-full backdrop-blur-md ${
              variant === 'compact' ? 'text-[10px] px-2 py-0.5' : 'text-[11px] px-2.5 py-0.5'
            } ${diffMeta.badgeClass}`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: diffMeta.dotColor }}
            />
            {diffMeta.label}
          </span>

          <div className="flex items-center gap-1.5">
            {typeof rating === 'number' && typeof ratingCount === 'number' && ratingCount > 0 && variant !== 'compact' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-md text-amber-300">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                <span>{rating.toFixed(1)}</span>
                <span className="text-white/70">({ratingCount})</span>
              </span>
            )}
            {typeof durationHours === 'number' && durationHours > 0 && variant !== 'compact' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-md text-white/95">
                <Clock className="w-3 h-3" />
                <span>{durationHours}h</span>
              </span>
            )}
          </div>
        </div>

        {showOverlayMeta && variant !== 'compact' && (
          <div className="space-y-1.5">
            {category && (
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-200/95 truncate">
                {category}
              </div>
            )}
            <div
              className={`font-display font-bold leading-snug text-white drop-shadow-sm ${
                variant === 'hero' ? 'text-xl sm:text-3xl max-w-3xl' : 'text-base line-clamp-2'
              }`}
            >
              {title}
            </div>
            {variant === 'hero' && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-200/95 pt-1">
                {instructor && <span>Instructor: {instructor}</span>}
                {typeof modulesCount === 'number' && (
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Layers className="w-3.5 h-3.5 text-cyan-300" />
                    {modulesCount} modules
                  </span>
                )}
                {typeof topicsCount === 'number' && (
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <BookOpen className="w-3.5 h-3.5 text-violet-300" />
                    {topicsCount} topics
                  </span>
                )}
                {typeof enrolledCount === 'number' && (
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Users className="w-3.5 h-3.5 text-emerald-300" />
                    {enrolledCount} enrolled
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
