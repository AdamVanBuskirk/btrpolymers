import React from 'react';
import { NavLink } from 'react-router-dom';
import { HelpCircle, X } from 'lucide-react';

import { useSalesAuth } from '../auth/SalesAuthProvider';
import { useCommercialAccess } from '../auth/CommercialAccessProvider';

import {
  salesNavigation,
  salesNavigationGroups,
} from '../navigation/salesNavigation';

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function SalesSidebar({
  open,
  onClose,
}: Props) {
  const { isAdmin } = useSalesAuth();
  const { access } = useCommercialAccess();

  return (
    <aside
      className={`sales-sidebar ${open ? 'is-open' : ''}`}
    >
      <div className="sales-sidebar-brand">

        <NavLink to="/sales" onClick={onClose}>
          <img
            src="/images/btr-green-arrow.gif"
            alt="BTR Polymers"
          />
        </NavLink>

        <div className="sales-sidebar-subtitle">
          SALES PLATFORM
        </div>

        <button
          className="sales-mobile-close"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <X size={22} />
        </button>

      </div>

      <nav
        className="sales-sidebar-nav"
        aria-label="Sales navigation"
      >

        {salesNavigationGroups.map(group => {
          const items = salesNavigation.filter(
            item =>
              item.group === group.id &&
              (!item.adminOnly || isAdmin) &&
              (!item.commercialOnly || isAdmin || !!access?.can_manage_accounts) &&
              (!item.leadOnly || isAdmin || !!access?.can_manage_leads) &&
              (!item.prospectOnly || !!access?.can_work_prospects || !!access?.can_view_prospect_team) &&
              (!item.targetOnly || !!access?.can_view_targets) &&
              (!item.analyticsOnly || !!access?.can_view_targets || !!access?.can_work_prospects || !!access?.can_view_prospect_team)
          );

          if (items.length === 0) return null;

          return (
            <div
              key={group.id}
              className="sales-nav-group"
            >

              {group.label && (
                <div className="sales-nav-group-heading">
                  {group.label}
                </div>
              )}

              {items.map(item => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.end}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `sales-nav-link ${
                        isActive ? 'active' : ''
                      }`
                    }
                  >
                    <Icon
                      size={20}
                      strokeWidth={1.8}
                    />

                    <span>{item.label}</span>

                  </NavLink>
                );
              })}

            </div>
          );
        })}

      </nav>

      <div className="sales-sidebar-bottom">

        <div className="sales-help-card">

          <div className="sales-help-title">
            <HelpCircle size={19} />
            Need help?
          </div>

          <p>
            Reach out to your manager for support
            with training or sales tools.
          </p>

        </div>

        <div className="sales-sidebar-copyright">
          © {new Date().getFullYear()} BTR Polymers
        </div>

      </div>

    </aside>
  );
}