import type { Response, NextFunction } from 'express';
import { salesDb } from './salesAuth';
import type { SalesRequest } from './salesAuth';

export const commercialRoleCodes = [
  'leadership', 'demand_generation', 'bdr', 'ae', 'am',
] as const;

export type CommercialRole = typeof commercialRoleCodes[number];

export interface CommercialAccess {
  roles: CommercialRole[];
  can_manage_accounts: boolean;
  can_manage_leads: boolean;
  can_manage_roles: boolean;
  can_work_prospects: boolean;
  can_view_prospect_team: boolean;
  can_configure_prospecting: boolean;
  can_view_targets: boolean;
  can_manage_handoffs: boolean;
}

export interface CommercialRequest extends SalesRequest {
  commercialAccess?: CommercialAccess;
}

export function isCommercialRole(value: unknown): value is CommercialRole {
  return typeof value === 'string' &&
    commercialRoleCodes.some(role => role === value);
}

// The existing sales_users role continues to govern platform
// administration. Commercial responsibilities are additive, may be
// combined, and never grant platform administrator access.
export async function loadCommercialAccess(
  req: CommercialRequest, res: Response, next: NextFunction
) {
  if (!req.salesUser?.is_active) {
    return res.status(403).json({ message: 'Sales platform access denied.' });
  }

  try {
    const { data, error } = await salesDb
      .from('sales_commercial_user_roles')
      .select('role_code')
      .eq('user_id', req.salesUser.id)
      .eq('is_active', true);

    if (error) throw error;
    const roles: CommercialRole[] = [];
    for (const row of data || []) {
      if (isCommercialRole(row.role_code)) roles.push(row.role_code);
    }

    const admin = req.salesUser.role === 'admin';
    req.commercialAccess = {
      roles,
      can_manage_accounts: admin || roles.indexOf('leadership') !== -1,
      can_manage_leads: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('demand_generation') !== -1,
      can_manage_roles: admin,
      can_work_prospects: roles.indexOf('bdr') !== -1,
      can_view_prospect_team: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('demand_generation') !== -1,
      can_configure_prospecting: admin,
      can_view_targets: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('ae') !== -1,
      can_manage_handoffs: admin || roles.indexOf('leadership') !== -1,
    };
    return next();
  } catch {
    // Do not expose database errors, queries, account or contact data.
    return res.status(500).json({ message: 'Unable to verify commercial access.' });
  }
}

export function requireCommercialManager(
  req: CommercialRequest, res: Response, next: NextFunction
) {
  if (!req.salesUser?.is_active || !req.commercialAccess?.can_manage_accounts) {
    return res.status(403).json({ message: 'Commercial management access required.' });
  }
  return next();
}

export function requireCommercialRoleAdmin(
  req: CommercialRequest, res: Response, next: NextFunction
) {
  if (!req.salesUser?.is_active || req.salesUser.role !== 'admin' ||
      !req.commercialAccess?.can_manage_roles) {
    return res.status(403).json({ message: 'Administrator access required.' });
  }
  return next();
}

// Demand Generation can build and distribute lead records without
// gaining unrestricted access to existing commercial account details.
export function requireLeadManager(
  req: CommercialRequest, res: Response, next: NextFunction
) {
  if (!req.salesUser?.is_active || !req.commercialAccess?.can_manage_leads) {
    return res.status(403).json({ message: 'Lead management access required.' });
  }
  return next();
}
