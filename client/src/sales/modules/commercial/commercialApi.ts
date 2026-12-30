import { salesRequest } from '../../core/api/salesApi';
import type { CommercialRole } from '../../core/auth/CommercialAccessProvider';

export type Direction = 'supplier' | 'customer';
export type RecordStatus = 'active' | 'inactive' | 'all';
export type Values = Record<string, string | boolean | null>;
export interface BaseRecord { id: string; is_active: boolean; created_at: string; updated_at: string; }
export interface Company extends BaseRecord {
  name: string; legal_name: string; website: string; main_phone: string; industry: string | null; notes: string;
}
export interface Industry extends BaseRecord { name: string; }
export interface CompanyListItem extends Company {
  summary: { facilities: number; contacts: number; supplier: boolean; customer: boolean };
}
export interface CompanyPage { items: CompanyListItem[]; total: number; page: number; page_size: number; }
export interface Facility extends BaseRecord {
  company_id: string; name: string; address_line_1: string; address_line_2: string;
  city: string; state_region: string; postal_code: string; country_code: string;
  main_phone: string; website: string; notes: string;
}
export interface Contact extends BaseRecord {
  company_id: string; name: string; job_title: string; email: string;
  direct_phone: string; phone_extension: string; mobile_phone: string; notes: string;
}
export interface Account extends BaseRecord { company_id: string; facility_id: string | null; notes: string; }
export interface Relationship extends BaseRecord {
  account_id: string; company_id: string; direction: Direction; notes: string;
}
export interface FacilityContact { contact_id: string; facility_id: string; company_id: string; is_active: boolean; }
export interface RelationshipContact {
  relationship_id: string; contact_id: string; company_id: string;
  is_primary: boolean; is_decision_maker: boolean; is_active: boolean;
}
export interface Ownership {
  id: string; account_id: string; owner_user_id: string; assigned_by: string;
  assigned_at: string; assignment_reason: string; ended_at: string | null;
  ended_by: string | null; end_reason: string;
}
export interface AccountProcess { account_id: string; process_id: string; notes: string; is_active: boolean; }
export interface SupplierLink { supplier_id: string; relationship_id: string; is_active: boolean; }
export interface Owner { id: string; first_name: string | null; last_name: string | null; }
export interface Process { id: string; code: string; name: string; is_active: boolean; }
export interface LibrarySupplier { id: string; name: string; city: string; state: string; is_active: boolean; }
export interface CommercialOptions { processes: Process[]; library_suppliers: LibrarySupplier[]; }
export interface CompanyDetail {
  company: Company; facilities: Facility[]; contacts: Contact[]; accounts: Account[];
  relationships: Relationship[]; contact_facilities: FacilityContact[];
  relationship_contacts: RelationshipContact[]; current_ownership: Ownership[];
  account_processes: AccountProcess[]; library_supplier_links: SupplierLink[];
}
export interface CommercialUser extends Owner {
  email: string; role: 'admin' | 'employee'; is_active: boolean;
}
export interface RoleAssignment { user_id: string; role_code: CommercialRole; is_active: boolean; }
export interface RolesResponse { role_codes: CommercialRole[]; users: CommercialUser[]; assignments: RoleAssignment[]; }

const root = '/commercial';
const get = <T,>(path: string, signal?: AbortSignal) => salesRequest<T>(root + path, { signal });
const mutate = <T,>(path: string, method: 'POST' | 'PATCH' | 'PUT', values: Values = {}) =>
  salesRequest<T>(root + path, { method, body: JSON.stringify(values) });

export const commercialApi = {
  industries: (signal?: AbortSignal) => get<Industry[]>('/industries',signal),
  createIndustry: (values: Values) => mutate<Industry>('/industries','POST',values),
  editIndustry: (id: string, values: Values) => mutate<Industry>('/industries/'+id,'PATCH',values),
  list: (q: string, status: RecordStatus, page: number, pageSize: number, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q, status, page: String(page), page_size: String(pageSize) });
    return get<CompanyPage>('/companies?' + params.toString(), signal);
  },
  company: (id: string, signal?: AbortSignal) => get<CompanyDetail>('/companies/' + id, signal),
  createCompany: (values: Values) => mutate<Company>('/companies', 'POST', values),
  editCompany: (id: string, values: Values) => mutate<Company>('/companies/' + id, 'PATCH', values),
  createFacility: (companyId: string, values: Values) =>
    mutate<Facility>('/companies/' + companyId + '/facilities', 'POST', values),
  editFacility: (id: string, values: Values) => mutate<Facility>('/facilities/' + id, 'PATCH', values),
  createContact: (companyId: string, values: Values) =>
    mutate<Contact>('/companies/' + companyId + '/contacts', 'POST', values),
  editContact: (id: string, values: Values) => mutate<Contact>('/contacts/' + id, 'PATCH', values),
  ensureAccount: (companyId: string, facilityId: string | null) =>
    mutate<Account>('/companies/' + companyId + '/account', 'PUT', { facility_id: facilityId }),
  editAccount: (id: string, values: Values) => mutate<Account>('/accounts/' + id, 'PATCH', values),
  ensureRelationship: (id: string, direction: Direction) =>
    mutate<Relationship>('/accounts/' + id + '/relationships/' + direction, 'PUT'),
  editRelationship: (id: string, values: Values) => mutate<Relationship>('/relationships/' + id, 'PATCH', values),
  linkFacility: (contactId: string, facilityId: string, active: boolean) =>
    mutate<FacilityContact>('/contacts/' + contactId + '/facilities/' + facilityId, 'PUT', { is_active: active }),
  linkContact: (relationshipId: string, contactId: string, values: Values) =>
    mutate<RelationshipContact>('/relationships/' + relationshipId + '/contacts/' + contactId, 'PUT', values),
  owners: (signal?: AbortSignal) => get<Owner[]>('/owners', signal),
  ownership: (id: string, signal?: AbortSignal) =>
    get<{ current: Ownership | null; history: Ownership[] }>('/accounts/' + id + '/ownership', signal),
  setOwner: (id: string, ownerId: string | null, reason: string) =>
    mutate<{ current: Ownership | null }>('/accounts/' + id + '/owner', 'PUT', { owner_user_id: ownerId, reason }),
  options: (signal?: AbortSignal) => get<CommercialOptions>('/options', signal),
  linkProcess: (id: string, processId: string, active: boolean, notes = '') =>
    mutate<AccountProcess>('/accounts/' + id + '/processes/' + processId, 'PUT', { is_active: active, notes }),
  linkLibrarySupplier: (id: string, supplierId: string, active: boolean) =>
    mutate<SupplierLink>('/relationships/' + id + '/library-suppliers/' + supplierId, 'PUT', { is_active: active }),
  roles: (signal?: AbortSignal) => get<RolesResponse>('/roles', signal),
  setRole: (userId: string, role: CommercialRole, active: boolean) =>
    mutate<RoleAssignment>('/roles/' + userId + '/' + role, 'PUT', { is_active: active }),
};

export function ownerName(owners: Owner[], ownerId?: string | null) {
  if (!ownerId) return 'Unassigned';
  const user = owners.find(o => o.id === ownerId);
  return user ? [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Sales user'
    : 'Owner unavailable';
}
export const roleLabels: Record<CommercialRole, string> = {
  leadership: 'Leadership', demand_generation: 'Demand Generation', bdr: 'BDR', ae: 'Account Executive', am: 'Account Manager',
};
