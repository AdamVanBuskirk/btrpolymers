"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.usState = exports.normalized = void 0;
exports.interpretLocation = interpretLocation;
exports.reconcile = reconcile;
const normalized = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
exports.normalized = normalized;
const stateNames = ['Alabama:AL', 'Alaska:AK', 'Arizona:AZ', 'Arkansas:AR', 'California:CA', 'Colorado:CO', 'Connecticut:CT', 'Delaware:DE', 'Florida:FL', 'Georgia:GA', 'Hawaii:HI', 'Idaho:ID', 'Illinois:IL', 'Indiana:IN', 'Iowa:IA', 'Kansas:KS', 'Kentucky:KY', 'Louisiana:LA', 'Maine:ME', 'Maryland:MD', 'Massachusetts:MA', 'Michigan:MI', 'Minnesota:MN', 'Mississippi:MS', 'Missouri:MO', 'Montana:MT', 'Nebraska:NE', 'Nevada:NV', 'New Hampshire:NH', 'New Jersey:NJ', 'New Mexico:NM', 'New York:NY', 'North Carolina:NC', 'North Dakota:ND', 'Ohio:OH', 'Oklahoma:OK', 'Oregon:OR', 'Pennsylvania:PA', 'Rhode Island:RI', 'South Carolina:SC', 'South Dakota:SD', 'Tennessee:TN', 'Texas:TX', 'Utah:UT', 'Vermont:VT', 'Virginia:VA', 'Washington:WA', 'West Virginia:WV', 'Wisconsin:WI', 'Wyoming:WY', 'District of Columbia:DC'];
const states = new Map();
for (const item of stateNames) {
    const [n, c] = item.split(':');
    states.set((0, exports.normalized)(n), c);
    states.set((0, exports.normalized)(c), c);
}
const usState = (s) => states.get((0, exports.normalized)(s)) || '';
exports.usState = usState;
function interpretLocation(r) {
    if (r.city || r.state)
        return { city: (0, exports.normalized)(r.city), state: (0, exports.usState)(r.state), corporate: false };
    const loc = (0, exports.normalized)(r.location);
    // Explicit corporate designation only. "HQ" can be a physical plant.
    if (loc === 'corporate' || loc === 'corporate account' || loc === 'company-wide')
        return { city: '', state: '', corporate: true };
    const last = r.location.lastIndexOf(',');
    if (last >= 0)
        return { city: (0, exports.normalized)(r.location.slice(0, last)), state: (0, exports.usState)(r.location.slice(last + 1)), corporate: false };
    // Space-separated city and 2-letter state, only if recognized.
    const m = r.location.trim().match(/^(.+)\s+([A-Za-z]{2})$/);
    return m ? { city: (0, exports.normalized)(m[1]), state: (0, exports.usState)(m[2]), corporate: false } : { city: '', state: '', corporate: false };
}
function index(items, key) { const m = new Map(); for (const i of items) {
    const k = key(i), a = m.get(k);
    if (a)
        a.push(i);
    else
        m.set(k, [i]);
} return m; }
function reconcile(rows, d) {
    const alias = (s) => (0, exports.normalized)(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').replace(/\s+(?:llc|inc|incorporated|corp|corporation|ltd|limited|co|company)$/, '').trim();
    const aliases = index(d.companies, c => alias(c.name));
    const firms = index(d.companies, c => (0, exports.normalized)(c.name)), plants = index(d.facilities, f => f.company_id), accounts = index(d.accounts, a => a.company_id), owners = index(d.owners, o => o.account_id), leads = index(d.leads, l => l.account_id);
    const pipelineRows = d.handoffs.map(x => (Object.assign(Object.assign({}, x), { kind: 'handoff' })));
    const active = index([
        ...pipelineRows, ...d.targets.map(x => (Object.assign(Object.assign({}, x), { kind: 'target' }))), ...d.opportunities.map(x => (Object.assign(Object.assign({}, x), { kind: 'opportunity' })))
    ], x => x.account_id);
    return rows.map(r => {
        var _a, _b;
        const result = { key: r.key, comparison_key: '', kind: 'new_company', company_id: null, facility_id: null, account_id: null, matched_company: '', matched_facility: '', match_count: 0, archived: false, account_owner_id: null, corporate_owner_id: null, lead: null, pipeline: [], notes: [] };
        const loc = interpretLocation(r), matches = firms.get((0, exports.normalized)(r.company)) || [];
        result.comparison_key = (0, exports.normalized)(r.company) + '|' + (loc.corporate ? 'corporate' : loc.city && loc.state ? loc.city + ',' + loc.state.toLowerCase() : (0, exports.normalized)([r.city, r.state].filter(Boolean).join(', ') || r.location));
        if (!r.company) {
            result.kind = 'unresolved_location';
            result.notes.push('Missing company name.');
            return result;
        }
        if (matches.length > 1) {
            result.kind = 'company_ambiguous';
            result.match_count = matches.length;
            result.notes.push('Multiple companies share this exact name. Resolve manually.');
            return result;
        }
        if (!matches.length) {
            if (!loc.corporate && !(loc.city && loc.state)) {
                result.kind = 'unresolved_location';
                result.notes.push('No exact company match and no unambiguous US city/state or explicit corporate scope.');
            }
            else
                result.notes.push('No exact company-name match. Check spelling, aliases and possible duplicates before creating.');
            const similar = alias(r.company) ? aliases.get(alias(r.company)) || [] : [];
            if (similar.length)
                result.notes.push('Possible name variants (not matched): ' + similar.slice(0, 5).map(c => c.name).join('; ') + (similar.length > 5 ? ' and others.' : '.'));
            return result;
        }
        const company = matches[0];
        result.company_id = company.id;
        result.matched_company = company.name;
        result.archived = !company.is_active;
        const scopes = accounts.get(company.id) || [];
        const corp = scopes.find(a => a.facility_id === null);
        result.corporate_owner_id = corp ? ((_a = (owners.get(corp.id) || [])[0]) === null || _a === void 0 ? void 0 : _a.owner_user_id) || null : null;
        let account;
        if (loc.corporate) {
            result.kind = 'corporate_match';
            result.matched_facility = 'Corporate';
            account = corp;
        }
        else {
            const fmatches = (plants.get(company.id) || []).filter(f => loc.city && loc.state ? (0, exports.normalized)(f.city) === loc.city && (0, exports.usState)(f.state_region) === loc.state && f.country_code === 'US' :
                !r.city && !r.state && !!r.location.trim() && (0, exports.normalized)(f.name) === (0, exports.normalized)(r.location));
            result.match_count = fmatches.length;
            if (fmatches.length > 1) {
                result.kind = 'facility_ambiguous';
                result.notes.push('More than one facility matches the location.');
                return result;
            }
            if (!fmatches.length) {
                result.kind = loc.city && loc.state ? 'new_facility' : 'unresolved_location';
                result.notes.push(result.kind === 'new_facility' ? 'Company matched; no exact US facility location. Verify before creating.' : 'Company matched, but facility scope is unresolved. Confirm corporate or choose a plant manually.');
                return result;
            }
            const f = fmatches[0];
            result.kind = 'facility_match';
            result.facility_id = f.id;
            result.matched_facility = [f.name, [f.city, f.state_region].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
            result.archived = result.archived || !f.is_active;
            account = scopes.find(a => a.facility_id === f.id);
        }
        if (!account) {
            result.notes.push('No commercial account exists for this matched scope.');
            return result;
        }
        result.account_id = account.id;
        result.archived = result.archived || !account.is_active;
        result.account_owner_id = ((_b = (owners.get(account.id) || [])[0]) === null || _b === void 0 ? void 0 : _b.owner_user_id) || null;
        const l = (leads.get(account.id) || [])[0];
        if (l)
            result.lead = { id: l.id, status: l.status, assigned_bdr_id: l.assigned_bdr_id };
        const history = active.get(account.id) || [];
        result.pipeline = history.map(x => ({ id: x.id, kind: x.kind, status: x.status, owner_user_id: x.owner_user_id }));
        if (result.archived)
            result.notes.push('Existing company, facility or account is archived.');
        if (result.lead)
            result.notes.push('Existing lead: ' + result.lead.status.replace(/_/g, ' ') + '. Reconcile rather than duplicate.');
        if (history.length)
            result.notes.push('Existing handoff, target or opportunity history. Reconcile rather than duplicate.');
        return result;
    });
}
