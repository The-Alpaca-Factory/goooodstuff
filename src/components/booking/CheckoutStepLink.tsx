import type { MouseEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ListingNavState } from '../../../shared/utils/navigation';

interface CheckoutStepLinkProps {
  to: string;
  // Called on the click, because making the state saves the Guest's details
  getState: () => ListingNavState;
  replace?: boolean;
  className?: string;
  children: ReactNode;
}

export function CheckoutStepLink({
  to,
  getState,
  replace,
  className,
  children,
}: CheckoutStepLinkProps) {
  const navigate = useNavigate();
  const handleClick = (e: MouseEvent) => {
    // The browser opens a new tab or window itself
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    navigate(to, { replace, state: getState() });
  };
  return (
    <Link to={to} onClick={handleClick} className={className}>
      {children}
    </Link>
  );
}
