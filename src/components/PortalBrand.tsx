import React from 'react';
import { Link } from 'react-router-dom';
import './PortalBrand.css';

interface PortalBrandProps {
  to?: string;
  inverted?: boolean;
}

export function PortalBrand({ to = '/', inverted = false }: PortalBrandProps) {
  return (
    <Link
      to={to}
      className={`portal-brand font-display text-base font-bold whitespace-nowrap shrink-0 flex items-center gap-2.5 ${
        inverted ? 'portal-brand--inverted' : ''
      }`}
    >
      <span
        className="portal-brand__mark w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
        aria-hidden="true"
      >
        CP
      </span>
      <span>CognifyPath</span>
    </Link>
  );
}
