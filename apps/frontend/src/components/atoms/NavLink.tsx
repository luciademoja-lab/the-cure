import React from 'react';
import { Link } from 'react-router-dom';

type NavLinkProps = {
  to: string;
  children: React.ReactNode;
  isActive?: boolean;
  className?: string;
};

/**
 * Link del menu. Usa il router dell'app: cambiando pagina non si ricarica tutto
 * (resta la sessione, la fata non si risveglia da capo, niente schermata bianca).
 */
export function NavLink({ to, children, isActive, className = '' }: NavLinkProps) {
  return (
    <Link to={to} className={['nav-link', isActive ? 'active' : '', className].filter(Boolean).join(' ')} aria-current={isActive ? 'page' : undefined}>
      {children}
    </Link>
  );
}
