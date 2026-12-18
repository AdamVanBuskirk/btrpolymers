import SalesSearch from './SalesSearch';
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ChevronDown,
  LogOut,
  Menu,
} from 'lucide-react';

import { useSalesAuth } from '../auth/SalesAuthProvider';
import SalesAvatar from '../components/SalesAvatar';

interface Props {
  onMenuClick: () => void;
}

export default function SalesHeader({
  onMenuClick,
}: Props) {
  const { profile, signOut } = useSalesAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState('');

  const menuRef = useRef<HTMLDivElement>(null);

  const fullName = [
    profile?.first_name,
    profile?.last_name,
  ].filter(Boolean).join(' ') || 'Team Member';

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener(
      'mousedown',
      handleOutsideClick
    );

    document.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        'mousedown',
        handleOutsideClick
      );

      document.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, []);

  async function handleSignOut() {
    setError('');

    try {
      await signOut();
    } catch {
      setError('Unable to sign out. Please try again.');
    }
  }

  return (
    <header className="sales-header">

      <div className="sales-header-left">

        <button
          type="button"
          className="sales-mobile-menu"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu size={24} />
        </button>

        <span className="sales-header-brand">
          BTR POLYMERS
        </span>

      </div>

      <div className="sales-header-right">
        <SalesSearch />

        <div
          className="sales-profile-wrapper"
          ref={menuRef}
        >

          <button
            type="button"
            className="sales-profile-button"
            onClick={() => setMenuOpen(previous => !previous)}
            aria-expanded={menuOpen}
            aria-label="Account menu"
          >

            <SalesAvatar
              firstName={profile?.first_name}
              lastName={profile?.last_name}
              avatarUrl={profile?.avatar_url}
              size={42}
            />

            <div className="sales-profile-details">

              <strong>{fullName}</strong>

              <span>
                {profile?.role === 'admin'
                  ? 'Administrator'
                  : 'Employee'}
              </span>

            </div>

            <ChevronDown size={16} />

          </button>

          {menuOpen && (
            <div className="sales-profile-dropdown">

              <div className="sales-dropdown-account">

                <strong>{fullName}</strong>

                <span>{profile?.email}</span>

              </div>

              {error && (
                <p className="sales-error">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleSignOut}
              >
                <LogOut size={17} />
                Sign out
              </button>

            </div>
          )}

        </div>

      </div>

    </header>
  );
}