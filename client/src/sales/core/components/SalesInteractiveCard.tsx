import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import './sales-interactive-card.scss';

interface Props {
  to: string;
  className?: string;
  children: React.ReactNode;
  media?: React.ReactNode;
  'aria-label'?: string;
}

// Navigation cards must not contain nested links or buttons.
export default function SalesInteractiveCard({to, className = '', children, media, 'aria-label': label}: Props) {
  const explore = <span className="sales-card-explore" aria-hidden="true"><ArrowUpRight size={18}/></span>;
  return <Link to={to} className={`sales-interactive-card ${className}${media ? ' sales-card-has-media' : ''}`} aria-label={label}>
    {media ? <div className="sales-card-media">{media}{explore}</div> : explore}
    {children}
  </Link>;
}
