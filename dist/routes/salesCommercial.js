"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const salesProspecting_1 = __importDefault(require("./salesProspecting"));
const salesHandoffs_1 = __importDefault(require("./salesHandoffs"));
const salesTargets_1 = __importDefault(require("./salesTargets"));
const salesOpportunities_1 = __importDefault(require("./salesOpportunities"));
const salesMatching_1 = __importDefault(require("./salesMatching"));
const salesAnalytics_1 = __importDefault(require("./salesAnalytics"));
const salesPerformance_1 = __importDefault(require("./salesPerformance"));
const salesLegacyMigration_1 = __importDefault(require("./salesLegacyMigration"));
const commercialLeadImport_1 = require("./commercialLeadImport");
const salesAuth_1 = require("../middleware/salesAuth");
const salesCommercialAccess_1 = require("../middleware/salesCommercialAccess");
// Commercial master data and the Phase 2 lead pool. BDR/AE/AM work
// queues and account-scoped permissions are introduced later.
// Never use a browser-supplied creator, owner actor, role or company
// ID to bypass the authenticated user or relationship scope.
const router = (0, express_1.Router)();
const T = {
    companies: 'sales_commercial_companies',
    leads: 'sales_commercial_leads',
    leadScopes: 'sales_commercial_lead_scope_directory',
    leadDirectory: 'sales_commercial_lead_directory',
    leadSources: 'sales_commercial_lead_sources',
    leadReasons: 'sales_commercial_lead_reasons',
    leadOrigins: 'sales_commercial_lead_origins',
    leadAssignments: 'sales_commercial_lead_assignments',
    leadEvents: 'sales_commercial_lead_events',
    industries: 'sales_commercial_industries',
    facilities: 'sales_commercial_facilities',
    accounts: 'sales_commercial_accounts',
    relationships: 'sales_commercial_relationships',
    contacts: 'sales_commercial_contacts',
    contactFacilities: 'sales_commercial_contact_facilities',
    relationshipContacts: 'sales_commercial_relationship_contacts',
    roles: 'sales_commercial_user_roles',
    ownership: 'sales_commercial_account_ownership',
    processes: 'sales_commercial_account_processes',
    supplierLinks: 'sales_commercial_library_supplier_links',
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class CommercialError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
        // Keep instanceof working when compiled to an older JS target.
        Object.setPrototypeOf(this, CommercialError.prototype);
    }
}
function fail(res, error) {
    if (error instanceof CommercialError) {
        return res.status(error.status).json(Object.assign(Object.assign({}, (error.details || {})), { message: error.message }));
    }
    const code = error === null || error === void 0 ? void 0 : error.code;
    if (code === '40001')
        return res.status(409).json({ message: 'This record changed. Refresh before saving again.', code: 'STALE_VERSION' });
    if (code === '23505')
        return res.status(409).json({
            message: 'This commercial record or association already exists.',
        });
    if (code === '23503' || code === '23514' || code === '22P02') {
        return res.status(400).json({ message: 'Invalid commercial record or association.' });
    }
    if (code === 'P0002')
        return res.status(404).json({ message: 'Commercial record not found.' });
    if (code === '42501')
        return res.status(403).json({ message: 'Commercial action not permitted.' });
    // Log only a safe error code, never contact names, phone numbers,
    // request bodies, Supabase details, SQL, or raw error messages.
    console.error('Commercial API request failed', code || 'unknown');
    return res.status(500).json({ message: 'Unable to process commercial request.' });
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            yield fn(req, res);
        }
        catch (error) {
            fail(res, error);
        }
    });
}
function actor(req) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
        throw new CommercialError(403, 'Sales access denied.');
    return req.salesUser.id;
}
function id(value, label = 'record') {
    if (typeof value !== 'string' || !uuidPattern.test(value)) {
        throw new CommercialError(400, 'Invalid ' + label + ' ID.');
    }
    return value.toLowerCase();
}
function body(value, allowed) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new CommercialError(400, 'A JSON object is required.');
    }
    const result = value;
    for (const key of Object.keys(result)) {
        if (allowed.indexOf(key) === -1) {
            throw new CommercialError(400, 'Unsupported request field.');
        }
    }
    return result;
}
function has(input, key) {
    return Object.prototype.hasOwnProperty.call(input, key);
}
function bool(input, key, fallback) {
    if (!has(input, key) && fallback !== undefined)
        return fallback;
    const value = input[key];
    if (typeof value !== 'boolean')
        throw new CommercialError(400, key + ' must be a boolean.');
    return value;
}
function str(input, key, max, required = false) {
    const value = input[key];
    if (typeof value !== 'string')
        throw new CommercialError(400, 'Invalid ' + key + '.');
    const clean = value.trim();
    if (clean.length > max || (required && !clean)) {
        throw new CommercialError(400, 'Invalid ' + key + ' length.');
    }
    return clean;
}
function direction(value) {
    if (value !== 'supplier' && value !== 'customer') {
        throw new CommercialError(400, 'Select supplier or customer.');
    }
    return value;
}
function phone(value) {
    // Canonicalize common punctuation for exact duplicate warnings, but
    // preserve less conventional international or extension formats.
    return /^[+]?\d[\d\s().-]*$/.test(value) || /^\(\d[\d\s().-]*$/.test(value)
        ? value.replace(/[\s().-]/g, '') : value;
}
function website(value) {
    if (!value)
        return '';
    try {
        const parsed = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : 'https://' + value);
        if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
            !parsed.hostname || parsed.username || parsed.password || parsed.href.length > 2048) {
            throw new Error('Invalid URL');
        }
        return parsed.href;
    }
    catch (_a) {
        throw new CommercialError(400, 'Enter a valid HTTP or HTTPS website.');
    }
}
const companyFields = {
    name: 200, legal_name: 250, website: 2048, main_phone: 80,
    industry: 150, notes: 10000,
};
const facilityFields = {
    name: 200, address_line_1: 250, address_line_2: 250,
    city: 150, state_region: 100, postal_code: 40, country_code: 2,
    main_phone: 80, website: 2048, notes: 10000,
};
const contactFields = {
    name: 200, job_title: 200, email: 320, direct_phone: 80,
    phone_extension: 30, mobile_phone: 80, notes: 10000,
};
const notesFields = { notes: 10000 };
function fields(value, spec, creating = false, permitDuplicate = false) {
    const allowed = Object.keys(spec).concat('is_active');
    if (permitDuplicate)
        allowed.push('allow_duplicate');
    const input = body(value, allowed);
    const values = {};
    for (const key of Object.keys(spec)) {
        if (!has(input, key) && !(creating && key === 'name'))
            continue;
        let clean = str(input, key, spec[key], key === 'name');
        if (key === 'email' && clean) {
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
                throw new CommercialError(400, 'Invalid contact email address.');
            }
            clean = clean.toLowerCase();
        }
        if (key === 'country_code') {
            clean = clean.toUpperCase();
            if (!/^[A-Z]{2}$/.test(clean))
                throw new CommercialError(400, 'Use a two-letter country code.');
        }
        if (key === 'website')
            clean = website(clean);
        if (key === 'main_phone' || key === 'direct_phone' || key === 'mobile_phone')
            clean = phone(clean);
        values[key] = clean;
    }
    if (has(input, 'is_active'))
        values.is_active = bool(input, 'is_active');
    const allowDuplicate = permitDuplicate && bool(input, 'allow_duplicate', false);
    if (Object.keys(values).length === 0)
        throw new CommercialError(400, 'No editable fields supplied.');
    return { values, allowDuplicate };
}
// Company phone numbers use the ten-digit North American number as
// their canonical key. Formatting is a presentation concern.
function companyPhone(value) {
    if (!/^\+?[0-9\s().-]+$/.test(value))
        return null;
    const digits = value.replace(/\D/g, '');
    if (digits.length === 11 && digits.charAt(0) === '1')
        return digits.slice(1);
    if (digits.length === 10 && value.charAt(0) !== '+')
        return digits;
    return null;
}
function validateCompanyFields(values, existing, raw) {
    return __awaiter(this, void 0, void 0, function* () {
        if (has(values, 'main_phone')) {
            const original = existing === null || existing === void 0 ? void 0 : existing.main_phone;
            const unchanged = existing && typeof (raw === null || raw === void 0 ? void 0 : raw.main_phone) === 'string' && raw.main_phone.trim() === original;
            if (unchanged) {
                values.main_phone = original;
            }
            else if (values.main_phone) {
                const normalized = companyPhone(typeof (raw === null || raw === void 0 ? void 0 : raw.main_phone) === 'string' ? raw.main_phone.trim() : values.main_phone);
                if (!normalized)
                    throw new CommercialError(400, 'Enter a 10-digit main phone number.');
                values.main_phone = normalized;
            }
        }
        if (has(values, 'industry')) {
            if (!values.industry)
                values.industry = null;
            else if (existing && values.industry === existing.industry) {
                // Keep the existing classification, including archived values.
                // Omit unchanged values to avoid overwriting a concurrent rename.
                delete values.industry;
            }
            else {
                const { data, error } = yield salesAuth_1.salesDb.from(T.industries)
                    .select('name').eq('name', values.industry).eq('is_active', true).maybeSingle();
                if (error)
                    throw error;
                if (!data)
                    throw new CommercialError(400, 'Select an active industry.');
            }
        }
    });
}
function row(table_1, rowId_1) {
    return __awaiter(this, arguments, void 0, function* (table, rowId, label = 'Record') {
        const { data, error } = yield salesAuth_1.salesDb.from(table).select('*').eq('id', rowId).maybeSingle();
        if (error)
            throw error;
        if (!data)
            throw new CommercialError(404, label + ' not found.');
        return data;
    });
}
function insert(table, values, actorId) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.from(table).insert(Object.assign(Object.assign({}, values), { created_by: actorId, updated_by: actorId })).select('*').single();
        if (error)
            throw error;
        return data;
    });
}
function update(table, rowId, values, actorId) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.from(table).update(Object.assign(Object.assign({}, values), { updated_by: actorId })).eq('id', rowId).select('*').maybeSingle();
        if (error)
            throw error;
        if (!data)
            throw new CommercialError(404, 'Commercial record not found.');
        return data;
    });
}
// Stable, bounded batched reads avoid silently dropping rows at the
// PostgREST default row limit. Each caller specifies a stable order.
function allRows(make) {
    return __awaiter(this, void 0, void 0, function* () {
        const result = [];
        const chunk = 200;
        const max = 20000;
        for (let start = 0; start < max; start += chunk) {
            const { data, error } = yield make().range(start, start + chunk - 1);
            if (error)
                throw error;
            const rows = data || [];
            result.push(...rows);
            if (rows.length < chunk)
                return result;
        }
        const { data, error } = yield make().range(max, max);
        if (error)
            throw error;
        if (data === null || data === void 0 ? void 0 : data.length)
            throw new CommercialError(422, 'Too many records for this detail view. Refine the request.');
        return result;
    });
}
function byIds(table, column, ids, order, second) {
    return __awaiter(this, void 0, void 0, function* () {
        const results = [];
        for (let start = 0; start < ids.length; start += 100) {
            const subset = ids.slice(start, start + 100);
            const records = yield allRows(() => {
                let query = salesAuth_1.salesDb.from(table).select('*').in(column, subset).order(order);
                if (second)
                    query = query.order(second);
                return query;
            });
            results.push(...records);
        }
        return results;
    });
}
function activeCompany(companyId) {
    return __awaiter(this, void 0, void 0, function* () {
        const company = yield row(T.companies, companyId, 'Company');
        if (!company.is_active)
            throw new CommercialError(409, 'Reactivate the company first.');
        return company;
    });
}
function activeFacility(facility) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!facility.is_active)
            throw new CommercialError(409, 'Reactivate the facility first.');
        yield activeCompany(facility.company_id);
    });
}
function activeAccount(account) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!account.is_active)
            throw new CommercialError(409, 'Reactivate the account first.');
        if (account.facility_id) {
            yield activeFacility(yield row(T.facilities, account.facility_id, 'Facility'));
        }
        else {
            yield activeCompany(account.company_id);
        }
    });
}
function activeRelationship(relationship) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!relationship.is_active)
            throw new CommercialError(409, 'Reactivate the relationship first.');
        yield activeAccount(yield row(T.accounts, relationship.account_id, 'Account'));
    });
}
// Search via individual PostgREST filters rather than raw interpolated
// OR expressions; user-supplied searches are not SQL.
function escapeLike(value) {
    return value.replace(/[\\%_]/g, '\\$&');
}
function queryText(value, max) {
    if (value === undefined)
        return '';
    if (typeof value !== 'string' || value.length > max) {
        throw new CommercialError(400, 'Invalid search value.');
    }
    return value.trim();
}
function positiveInteger(value, fallback, max) {
    if (value === undefined)
        return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value))
        throw new CommercialError(400, 'Invalid page.');
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1 || n > max)
        throw new CommercialError(400, 'Invalid page.');
    return n;
}
// Duplicate warnings identify exact normalized identity matches. They
// deliberately do not prohibit companies with legitimately identical names.
function companyDuplicates(values, excluding) {
    return __awaiter(this, void 0, void 0, function* () {
        const found = new Map();
        const cols = 'id,name,legal_name,website,main_phone,is_active';
        const keys = ['name', 'legal_name', 'website', 'main_phone'];
        for (const key of keys) {
            const value = values[key];
            if (!value)
                continue;
            const matchKeys = (key === 'name' || key === 'legal_name') ? ['name', 'legal_name'] : [key];
            for (const matchKey of matchKeys) {
                let q = salesAuth_1.salesDb.from(T.companies).select(cols);
                q = matchKey === 'main_phone' ? q.eq(matchKey, value) : q.ilike(matchKey, escapeLike(value));
                if (excluding)
                    q = q.neq('id', excluding);
                const { data, error } = yield q.order('name').order('id').limit(20);
                if (error)
                    throw error;
                for (const match of (data || [])) {
                    // '*' is treated as a LIKE wildcard by PostgREST. Confirm exact
                    // textual identity again before showing a duplicate warning.
                    if (String(match[matchKey] || '').toLowerCase() === String(value).toLowerCase()) {
                        found.set(match.id, match);
                    }
                }
            }
        }
        return Array.from(found.values()).slice(0, 20);
    });
}
function facilityDuplicates(companyId, values, excluding) {
    return __awaiter(this, void 0, void 0, function* () {
        const found = new Map();
        const cols = 'id,name,address_line_1,city,state_region,postal_code,country_code,is_active';
        const scans = [];
        if (values.name)
            scans.push(salesAuth_1.salesDb.from(T.facilities).select(cols)
                .eq('company_id', companyId).ilike('name', escapeLike(values.name)));
        if (values.address_line_1 && values.city) {
            scans.push(salesAuth_1.salesDb.from(T.facilities).select(cols)
                .eq('company_id', companyId)
                .ilike('address_line_1', escapeLike(values.address_line_1))
                .ilike('city', escapeLike(values.city))
                .ilike('state_region', escapeLike(values.state_region || ''))
                .eq('country_code', values.country_code || 'US'));
        }
        for (let q of scans) {
            if (excluding)
                q = q.neq('id', excluding);
            const { data, error } = yield q.order('name').order('id').limit(20);
            if (error)
                throw error;
            for (const match of data || [])
                found.set(match.id, match);
        }
        return Array.from(found.values()).slice(0, 20);
    });
}
function warnDuplicates(matches) {
    if (matches.length)
        throw new CommercialError(409, 'Possible duplicate found. Review existing records before continuing.', { possible_duplicates: matches, code: 'POSSIBLE_DUPLICATE' });
}
function ensureAccount(companyId, facilityId, actorId) {
    return __awaiter(this, void 0, void 0, function* () {
        const lookup = () => {
            const q = salesAuth_1.salesDb.from(T.accounts).select('*').eq('company_id', companyId);
            return (facilityId === null ? q.is('facility_id', null) : q.eq('facility_id', facilityId)).maybeSingle();
        };
        const existing = yield lookup();
        if (existing.error)
            throw existing.error;
        if (existing.data)
            return { account: existing.data, created: false };
        yield activeCompany(companyId);
        if (facilityId !== null) {
            const facility = yield row(T.facilities, facilityId, 'Facility');
            if (facility.company_id !== companyId)
                throw new CommercialError(400, 'Facility belongs to another company.');
            yield activeFacility(facility);
        }
        try {
            const account = yield insert(T.accounts, { company_id: companyId, facility_id: facilityId }, actorId);
            return { account, created: true };
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) !== '23505')
                throw error;
            // Concurrent creation: database partial unique indexes are canonical.
            const retry = yield lookup();
            if (retry.error)
                throw retry.error;
            if (!retry.data)
                throw error;
            return { account: retry.data, created: false };
        }
    });
}
function ensureRelationship(account, side, actorId) {
    return __awaiter(this, void 0, void 0, function* () {
        const lookup = () => salesAuth_1.salesDb.from(T.relationships).select('*')
            .eq('account_id', account.id).eq('direction', side).maybeSingle();
        const existing = yield lookup();
        if (existing.error)
            throw existing.error;
        if (existing.data)
            return { relationship: existing.data, created: false };
        yield activeAccount(account);
        try {
            const relationship = yield insert(T.relationships, {
                account_id: account.id, company_id: account.company_id, direction: side,
            }, actorId);
            return { relationship, created: true };
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) !== '23505')
                throw error;
            const retry = yield lookup();
            if (retry.error)
                throw retry.error;
            if (!retry.data)
                throw error;
            return { relationship: retry.data, created: false };
        }
    });
}
// Shared idempotent association save. Never accepts relation keys
// from an untrusted body; callers derive them from validated records.
function saveAssociation(table, keys, values, actorId) {
    return __awaiter(this, void 0, void 0, function* () {
        const lookup = () => {
            let q = salesAuth_1.salesDb.from(table).select('*');
            for (const key of Object.keys(keys))
                q = q.eq(key, keys[key]);
            return q.maybeSingle();
        };
        const updateExisting = () => __awaiter(this, void 0, void 0, function* () {
            let q = salesAuth_1.salesDb.from(table).update(Object.assign(Object.assign({}, values), { updated_by: actorId }));
            for (const key of Object.keys(keys))
                q = q.eq(key, keys[key]);
            const { data, error } = yield q.select('*').maybeSingle();
            if (error)
                throw error;
            if (!data)
                throw new CommercialError(409, 'Association changed. Refresh and try again.');
            return data;
        });
        const existing = yield lookup();
        if (existing.error)
            throw existing.error;
        if (existing.data)
            return updateExisting();
        try {
            return yield insert(table, Object.assign(Object.assign({}, keys), values), actorId);
        }
        catch (error) {
            if ((error === null || error === void 0 ? void 0 : error.code) !== '23505')
                throw error;
            const retry = yield lookup();
            if (retry.error)
                throw retry.error;
            if (!retry.data)
                throw error;
            return updateExisting();
        }
    });
}
router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    return next();
});
router.use(salesAuth_1.requireIdentity, salesAuth_1.requireSalesUser, salesCommercialAccess_1.loadCommercialAccess);
// Any authenticated active user may discover only their OWN
// commercial permissions. No customer data is returned here.
router.get('/access', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    return res.json(req.commercialAccess);
})));
// The prospecting sub-router inherits authentication above, but owns
// its assignment-scoped authorization and never enters the account
// management gate below.
router.use('/prospecting', salesProspecting_1.default);
router.use('/handoffs', salesHandoffs_1.default);
router.use('/targets', salesTargets_1.default);
router.use('/opportunities', salesOpportunities_1.default);
router.use('/matching', salesMatching_1.default);
router.use('/analytics', salesAnalytics_1.default);
router.use('/performance', salesPerformance_1.default);
router.use('/legacy-migration', salesLegacyMigration_1.default);
// ------------------------------------------------------------------
// Phase 2B: lead management. Every route in this block explicitly
// requires lead management, not unrestricted commercial account access.
// The main commercial management gate remains below this block.
// ------------------------------------------------------------------
const leadStatuses = ['available', 'assigned', 'on_hold', 'disqualified', 'handed_off', 'ae_owned'];
const leadPriorities = ['low', 'normal', 'high'];
function oneOf(value, allowed, label) {
    if (typeof value !== 'string' || allowed.indexOf(value) === -1) {
        throw new CommercialError(400, 'Invalid ' + label + '.');
    }
    return value;
}
function version(input) {
    const v = input.version;
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1 || v > 2147483647)
        throw new CommercialError(400, 'Provide the current lead version.');
    return v;
}
function optionalId(input, key) {
    return !has(input, key) || input[key] === null ? null : id(input[key], key);
}
function optionalString(input, key, max, fallback = '') {
    return has(input, key) ? str(input, key, max) : fallback;
}
function reviewDate(value) {
    if (value === null)
        return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === '0000')
        throw new CommercialError(400, 'Use a valid review date (YYYY-MM-DD).');
    const date = new Date(value + 'T00:00:00Z');
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
        throw new CommercialError(400, 'Use a valid review date (YYYY-MM-DD).');
    return value;
}
function defaultReviewDate(days) {
    // Business dates are Eastern, matching BTR's operating timezone.
    const local = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const [month, day, year] = local.split('/').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function metadata(input, existing) {
    const supplier = bool(input, 'supplier_interest', existing ? existing.supplier_interest : true);
    const customer = bool(input, 'customer_interest', existing ? existing.customer_interest : false);
    if (!supplier && !customer)
        throw new CommercialError(400, 'Select supplier, customer, or both.');
    return {
        supplier_interest: supplier, customer_interest: customer,
        priority: has(input, 'priority') ? oneOf(input.priority, leadPriorities, 'priority') : (existing === null || existing === void 0 ? void 0 : existing.priority) || 'normal',
        notes: optionalString(input, 'notes', 10000, (existing === null || existing === void 0 ? void 0 : existing.notes) || ''),
    };
}
function leadRpc(name, args) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.rpc(name, args);
        if (error) {
            if (error.code === '40001')
                throw new CommercialError(409, 'This lead changed. Refresh before saving again.', { code: 'STALE_VERSION' });
            // Only surface known, deliberately authored validation messages.
            const safeMessages = [
                'Lead not found', 'Select an active lead source',
                'An active company and commercial account scope are required',
                'Reactivate the facility first',
                'Select an active employee with the BDR responsibility',
                'Select a valid disposition reason',
                'Reopen the disqualified lead before assignment or hold',
                'Explain why the disqualified lead is being reopened',
                'Current BDR assignment history is inconsistent'
            ];
            if (safeMessages.indexOf(error.message) !== -1 &&
                ['23514', 'P0002'].indexOf(error.code) !== -1)
                throw new CommercialError(error.code === 'P0002' ? 404 : 400, error.message);
            throw error;
        }
        if (!data || typeof data !== 'object' || Array.isArray(data))
            throw new CommercialError(500, 'Lead operation did not return a record.');
        return data;
    });
}
function existingLead(accountId) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.from(T.leads).select('id,status,version').eq('account_id', accountId).maybeSingle();
        if (error)
            throw error;
        return data;
    });
}
function duplicateLead(record) {
    throw new CommercialError(409, 'A lead already exists for this account scope.', { code: 'LEAD_EXISTS', existing_lead_id: record.id });
}
function originDuplicate(sourceId, key) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!key)
            return null;
        const { data, error } = yield salesAuth_1.salesDb.from(T.leadOrigins).select('lead_id').eq('source_id', sourceId).eq('external_key', key).maybeSingle();
        if (error)
            throw error;
        return data;
    });
}
function duplicateOrigin(origin) {
    throw new CommercialError(409, 'This source record is already linked to a lead.', { code: 'SOURCE_RECORD_EXISTS', existing_lead_id: origin.lead_id });
}
function bdrOptions() {
    return __awaiter(this, void 0, void 0, function* () {
        const [users, roles] = yield Promise.all([
            allRows(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name,email,is_active').eq('is_active', true).order('first_name').order('last_name').order('id')),
            allRows(() => salesAuth_1.salesDb.from(T.roles).select('user_id').eq('role_code', 'bdr').eq('is_active', true).order('user_id')),
        ]);
        const eligible = new Set(roles.map(r => r.user_id));
        return users.filter(u => eligible.has(u.id));
    });
}
function validateBDR(userId) {
    return __awaiter(this, void 0, void 0, function* () {
        const [user, role] = yield Promise.all([
            salesAuth_1.salesDb.from('sales_users').select('id').eq('id', userId).eq('is_active', true).maybeSingle(),
            salesAuth_1.salesDb.from(T.roles).select('user_id').eq('user_id', userId).eq('role_code', 'bdr').eq('is_active', true).maybeSingle()
        ]);
        if (user.error)
            throw user.error;
        if (role.error)
            throw role.error;
        if (!user.data || !role.data)
            throw new CommercialError(400, 'Select an active user with the BDR responsibility.');
    });
}
router.get('/leads/options', salesCommercialAccess_1.requireLeadManager, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [sources, reasons, industries, bdrs, processes] = yield Promise.all([
        allRows(() => salesAuth_1.salesDb.from(T.leadSources).select('*').order('name').order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.leadReasons).select('*').order('name').order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.industries).select('id,name,is_active').order('name').order('id')),
        bdrOptions(),
        allRows(() => salesAuth_1.salesDb.from('sales_manufacturing_processes').select('id,name,code,is_active').order('name').order('id')),
    ]);
    return res.json({ sources, reasons, industries, bdrs, processes });
})));
// All filtering and pagination are applied by the database. No contact
// or account notes are exposed when searching for potential lead scopes.
router.get('/leads/scopes', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const q = queryText(req.query.q, 200);
    const page = positiveInteger(req.query.page, 1, 100000);
    const size = positiveInteger(req.query.page_size, 50, 100);
    let query = salesAuth_1.salesDb.from(T.leadScopes).select('*', { count: 'exact' }).eq('scope_active', true);
    if (q)
        query = query.ilike('search_text', '%' + escapeLike(q) + '%');
    if (req.query.company_id !== undefined)
        query = query.eq('company_id', id(req.query.company_id, 'company'));
    const withoutLead = queryText(req.query.without_lead, 10);
    if (withoutLead) {
        if (oneOf(withoutLead, ['true', 'false'], 'without_lead') === 'true')
            query = query.is('lead_id', null);
    }
    const start = (page - 1) * size;
    const { data, error, count } = yield query.order('company_name').order('scope_key').range(start, start + size - 1);
    if (error)
        throw error;
    return res.json({ items: data || [], total: count || 0, page, page_size: size });
})));
router.get('/leads/stats', salesCommercialAccess_1.requireLeadManager, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const counts = yield Promise.all(leadStatuses.map((status) => __awaiter(void 0, void 0, void 0, function* () {
        const { count, error } = yield salesAuth_1.salesDb.from(T.leadDirectory).select('id', { count: 'exact', head: true })
            .eq('scope_active', true).eq('status', status);
        if (error)
            throw error;
        return count || 0;
    })));
    const [due, archived, needsReassignment] = yield Promise.all([
        salesAuth_1.salesDb.from(T.leadDirectory).select('id', { count: 'exact', head: true }).eq('scope_active', true).eq('review_due', true),
        salesAuth_1.salesDb.from(T.leadDirectory).select('id', { count: 'exact', head: true }).eq('scope_active', false),
        salesAuth_1.salesDb.from(T.leadDirectory).select('id', { count: 'exact', head: true }).eq('scope_active', true).eq('status', 'assigned').eq('assigned_bdr_eligible', false),
    ]);
    if (due.error)
        throw due.error;
    if (archived.error)
        throw archived.error;
    if (needsReassignment.error)
        throw needsReassignment.error;
    return res.json({ available: counts[0], assigned: counts[1], on_hold: counts[2], disqualified: counts[3], handed_off: counts[4], ae_owned: counts[5],
        total: counts.reduce((a, b) => a + b, 0), due_for_review: due.count || 0, archived_scope: archived.count || 0, needs_reassignment: needsReassignment.count || 0 });
})));
router.get('/leads', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const q = queryText(req.query.q, 200);
    const page = positiveInteger(req.query.page, 1, 100000);
    const size = positiveInteger(req.query.page_size, 50, 100);
    const status = oneOf(queryText(req.query.status, 20) || 'all', ['all', ...leadStatuses], 'lead status');
    const priority = oneOf(queryText(req.query.priority, 10) || 'all', ['all', ...leadPriorities], 'priority');
    const side = oneOf(queryText(req.query.direction, 10) || 'all', ['all', 'supplier', 'customer', 'both'], 'direction');
    const scope = oneOf(queryText(req.query.scope, 12) || 'active', ['all', 'active', 'archived'], 'scope');
    const sort = oneOf(queryText(req.query.sort, 15) || 'priority', ['priority', 'newest', 'oldest', 'company', 'review'], 'sort');
    let query = salesAuth_1.salesDb.from(T.leadDirectory).select('*', { count: 'exact' });
    if (q)
        query = query.ilike('search_text', '%' + escapeLike(q) + '%');
    if (status !== 'all')
        query = query.eq('status', status);
    if (priority !== 'all')
        query = query.eq('priority', priority);
    if (scope !== 'all')
        query = query.eq('scope_active', scope === 'active');
    if (side === 'supplier' || side === 'both')
        query = query.eq('supplier_interest', true);
    if (side === 'customer' || side === 'both')
        query = query.eq('customer_interest', true);
    const industry = queryText(req.query.industry, 150);
    const state = queryText(req.query.state_region, 100);
    if (industry)
        query = query.eq('industry', industry);
    if (state)
        query = query.ilike('state_region', escapeLike(state));
    if (req.query.source_id !== undefined)
        query = query.contains('source_ids', [id(req.query.source_id, 'source')]);
    if (req.query.process_id !== undefined)
        query = query.contains('process_ids', [id(req.query.process_id, 'process')]);
    if (req.query.assigned_bdr_id !== undefined) {
        query = req.query.assigned_bdr_id === 'unassigned' ? query.is('assigned_bdr_id', null) : query.eq('assigned_bdr_id', id(req.query.assigned_bdr_id, 'BDR'));
    }
    const due = queryText(req.query.review_due, 10);
    if (due)
        query = query.eq('review_due', oneOf(due, ['true', 'false'], 'review_due') === 'true');
    if (sort === 'priority')
        query = query.order('priority_rank', { ascending: false }).order('created_at');
    else if (sort === 'newest' || sort === 'oldest')
        query = query.order('created_at', { ascending: sort === 'oldest' });
    else if (sort === 'company')
        query = query.order('company_name').order('facility_name');
    else
        query = query.order('review_on', { ascending: true, nullsFirst: false }).order('priority_rank', { ascending: false });
    const start = (page - 1) * size;
    const { data, error, count } = yield query.order('id').range(start, start + size - 1);
    if (error)
        throw error;
    return res.json({ items: data || [], total: count || 0, page, page_size: size });
})));
// Intake-specific master creation uses the existing duplicate check
// and phone/industry validation. It does not grant management of any
// existing company or facility, contacts or commercial relationships.
router.post('/leads/companies', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { values, allowDuplicate } = fields(req.body, { name: 200, industry: 150, website: 2048, main_phone: 80 }, true, true);
    // Newly created intake master records must be active.
    if (values.is_active === false)
        throw new CommercialError(400, 'New lead companies must be active.');
    yield validateCompanyFields(values, undefined, req.body);
    if (!allowDuplicate)
        warnDuplicates((yield companyDuplicates(values)).map((_a) => {
            var { legal_name } = _a, safe = __rest(_a, ["legal_name"]);
            return safe;
        }));
    const c = yield insert(T.companies, values, actor(req));
    return res.status(201).json({ id: c.id, name: c.name, industry: c.industry, website: c.website, main_phone: c.main_phone, is_active: c.is_active });
})));
router.post('/leads/companies/:companyId/facilities', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    yield activeCompany(companyId);
    const { values, allowDuplicate } = fields(req.body, { name: 200, address_line_1: 250, address_line_2: 250, city: 150, state_region: 100, postal_code: 40, country_code: 2, main_phone: 80, website: 2048 }, true, true);
    if (values.is_active === false)
        throw new CommercialError(400, 'New lead facilities must be active.');
    if (!allowDuplicate)
        warnDuplicates(yield facilityDuplicates(companyId, values));
    const f = yield insert(T.facilities, Object.assign(Object.assign({}, values), { company_id: companyId }), actor(req));
    return res.status(201).json(f);
})));
// A selected company/facility can be given an account scope on demand.
// If lead creation fails, the master account remains available for retry.
router.post('/leads', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['account_id', 'company_id', 'facility_id', 'source_id', 'supplier_interest', 'customer_interest', 'priority', 'notes', 'external_key', 'source_reference']);
    if (has(input, 'account_id') && (has(input, 'company_id') || has(input, 'facility_id')))
        throw new CommercialError(400, 'Provide either an account or company/facility scope.');
    if (!has(input, 'account_id') && !has(input, 'company_id'))
        throw new CommercialError(400, 'Select a company or account scope.');
    const meta = metadata(input);
    const source = id(input.source_id, 'source');
    const key = optionalString(input, 'external_key', 200);
    const reference = optionalString(input, 'source_reference', 2000);
    const sourceRecord = yield row(T.leadSources, source, 'Lead source');
    if (!sourceRecord.is_active)
        throw new CommercialError(400, 'Select an active lead source.');
    const previousOrigin = yield originDuplicate(source, key);
    if (previousOrigin)
        duplicateOrigin(previousOrigin);
    const account = has(input, 'account_id') ? yield row(T.accounts, id(input.account_id, 'account'), 'Account')
        : (yield ensureAccount(id(input.company_id, 'company'), optionalId(input, 'facility_id'), actor(req))).account;
    yield activeAccount(account);
    const existing = yield existingLead(account.id);
    if (existing)
        duplicateLead(existing);
    try {
        const created = yield leadRpc('sales_commercial_create_lead', {
            p_account_id: account.id, p_source_id: source, p_actor_user_id: actor(req),
            p_supplier_interest: meta.supplier_interest, p_customer_interest: meta.customer_interest,
            p_priority: meta.priority, p_notes: meta.notes, p_external_key: key, p_source_reference: reference,
        });
        return res.status(201).json(created);
    }
    catch (e) {
        if ((e === null || e === void 0 ? void 0 : e.code) === '23505') {
            const conflict = yield existingLead(account.id);
            if (conflict)
                duplicateLead(conflict);
            const origin = yield originDuplicate(source, key);
            if (origin)
                duplicateOrigin(origin);
        }
        throw e;
    }
})));
function transitionLead(leadId, expected, userId, input) {
    return __awaiter(this, void 0, void 0, function* () {
        const status = oneOf(input.status, leadStatuses.filter(s => s !== 'handed_off' && s !== 'ae_owned'), 'lead status');
        const bdr = optionalId(input, 'assigned_bdr_id');
        const reason = optionalId(input, 'reason_id');
        const note = optionalString(input, 'note', 2000);
        let reviewOn = has(input, 'review_on') ? reviewDate(input.review_on) : null;
        if ((status === 'assigned') !== !!bdr)
            throw new CommercialError(400, 'Select a BDR only for assignment.');
        if ((status === 'on_hold' || status === 'disqualified') !== !!reason)
            throw new CommercialError(400, 'Select a reason for hold or disqualification.');
        if (reviewOn !== null && status !== 'on_hold')
            throw new CommercialError(400, 'A review date is only allowed for held leads.');
        if (bdr)
            yield validateBDR(bdr);
        if (reason) {
            const reasonRow = yield row(T.leadReasons, reason, 'Disposition reason');
            if (reasonRow.disposition !== status)
                throw new CommercialError(400, 'Select a reason for the selected disposition.');
            // DB validates active or previously assigned archived reason under lock.
            if (status === 'on_hold' && !has(input, 'review_on') && Number.isInteger(reasonRow.default_review_days))
                reviewOn = defaultReviewDate(reasonRow.default_review_days);
        }
        return leadRpc('sales_commercial_transition_lead', {
            p_lead_id: leadId, p_actor_user_id: userId, p_expected_version: expected,
            p_status: status, p_bdr_user_id: bdr, p_reason_id: reason, p_note: note, p_review_on: reviewOn,
        });
    });
}
// Batch assignment is available-pool only. Explicit reassignment or
// reopening remains a separate action. Each item's transaction is
// independent and the caller receives a result per item.
router.post('/leads/bulk-assign', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['items', 'assigned_bdr_id', 'note']);
    const assignee = id(input.assigned_bdr_id, 'BDR');
    const note = optionalString(input, 'note', 2000);
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 100)
        throw new CommercialError(400, 'Select between 1 and 100 leads.');
    const items = input.items.map(item => {
        const v = body(item, ['id', 'version']);
        return { id: id(v.id, 'lead'), version: version(v) };
    });
    if (new Set(items.map(item => item.id)).size !== items.length)
        throw new CommercialError(400, 'Duplicate lead IDs in the selection.');
    yield validateBDR(assignee);
    const userId = actor(req);
    const results = [];
    for (let start = 0; start < items.length; start += 8) {
        const batch = yield Promise.all(items.slice(start, start + 8).map((item) => __awaiter(void 0, void 0, void 0, function* () {
            var _a;
            try {
                const known = yield row(T.leads, item.id, 'Lead');
                if (known.status !== 'available')
                    throw new CommercialError(409, 'Lead is no longer available.', { code: 'NOT_AVAILABLE' });
                if (known.version !== item.version)
                    throw new CommercialError(409, 'Lead changed. Refresh and try again.', { code: 'STALE_VERSION' });
                const result = yield leadRpc('sales_commercial_transition_lead', {
                    p_lead_id: item.id, p_actor_user_id: userId, p_expected_version: item.version,
                    p_status: 'assigned', p_bdr_user_id: assignee, p_reason_id: null, p_note: note, p_review_on: null,
                });
                return { id: item.id, ok: true, lead: result };
            }
            catch (e) {
                const ce = e instanceof CommercialError ? e : null;
                const ec = e === null || e === void 0 ? void 0 : e.code;
                if (!ce)
                    console.error('Lead bulk assignment failed', ec || 'unknown');
                return { id: item.id, ok: false, status: (ce === null || ce === void 0 ? void 0 : ce.status) || 500,
                    code: ((_a = ce === null || ce === void 0 ? void 0 : ce.details) === null || _a === void 0 ? void 0 : _a.code) || 'ASSIGNMENT_FAILED', message: (ce === null || ce === void 0 ? void 0 : ce.message) || 'Unable to assign lead.' };
            }
        })));
        results.push(...batch);
    }
    const assigned = results.filter(item => item.ok).length;
    return res.json({ assigned, failed: results.length - assigned, results });
})));
// CSV import. Preview all raw rows together so duplicate/assignment
// rules use the whole file. Commit accepts only a small selected batch
// and revalidates both data and database matches.
function importRows(value, max) {
    if (!Array.isArray(value) || !value.length || value.length > max)
        throw new CommercialError(400, 'Import row limit exceeded. Use a smaller CSV.');
    const seen = new Set();
    return value.map(raw => {
        const input = body(raw, ['row_number', 'cells']);
        if (typeof input.row_number !== 'number' || !Number.isInteger(input.row_number) || input.row_number < 2 || input.row_number > 100000 || seen.has(input.row_number)
            || !Array.isArray(input.cells) || input.cells.length !== commercialLeadImport_1.importHeaders.length || input.cells.some(c => typeof c !== 'string' || c.length > 10000))
            throw new CommercialError(400, 'Invalid import row or column count.');
        seen.add(input.row_number);
        return { row_number: input.row_number, cells: input.cells };
    });
}
function runImportRPC(userId, rows, apply) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.rpc('sales_commercial_import_facilities', { p_actor: userId, p_rows: rows, p_apply: apply });
        if (error) {
            if (error.code === '55P03')
                throw new CommercialError(409, 'Commercial records are busy. Retry this import batch after other work finishes.');
            throw error;
        }
        if (!Array.isArray(data) || data.length !== rows.length)
            throw new CommercialError(500, 'Unexpected import result. Preview again before retrying.');
        return data;
    });
}
router.post('/leads/import/preview', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['rows']);
    const normalized = (0, commercialLeadImport_1.normalizeImportRows)(importRows(input.rows, 5000));
    const candidates = normalized.filter(r => r.status === 'candidate' && r.data);
    const dbResults = [];
    for (let i = 0; i < candidates.length; i += 150) {
        dbResults.push(...yield runImportRPC(actor(req), candidates.slice(i, i + 150).map(r => r.data), false));
    }
    const byRow = new Map(dbResults.map(r => [r.row_number, r]));
    return res.json({ results: normalized.map(r => {
            var _a;
            if (r.status === 'review')
                return { row_number: r.row_number, status: 'review', message: r.message };
            const match = byRow.get(r.row_number);
            if (!match)
                throw new CommercialError(500, 'Import preview is incomplete.');
            return Object.assign(Object.assign({}, match), { priority: r.data.priority, industry: ((_a = match.plan) === null || _a === void 0 ? void 0 : _a.industry) || null, country: r.data.country });
        }) });
})));
router.post('/leads/import/apply', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['rows', 'plans']);
    const rows = importRows(input.rows, 25);
    if (!Array.isArray(input.plans) || input.plans.length !== rows.length)
        throw new CommercialError(400, 'Preview is required for each selected row.');
    const plans = new Map();
    input.plans.forEach(raw => {
        const p = body(raw, ['row_number', 'company_id', 'facility_id', 'account_id', 'industry', 'source_id']);
        if (typeof p.row_number !== 'number' || !Number.isInteger(p.row_number) || plans.has(p.row_number))
            throw new CommercialError(400, 'Invalid preview plan.');
        const plan = { source_id: id(p.source_id, 'source'), industry: p.industry === null ? null : str(p, 'industry', 150) };
        for (const field of ['company_id', 'facility_id', 'account_id'])
            plan[field] = p[field] === null ? null : id(p[field], field);
        plans.set(p.row_number, plan);
    });
    const normalized = (0, commercialLeadImport_1.normalizeImportRows)(rows);
    const ready = normalized.filter(r => r.status === 'candidate' && r.data);
    if (ready.some(r => !plans.has(r.row_number)))
        throw new CommercialError(400, 'Preview each selected row first.');
    const dbResults = ready.length ? yield runImportRPC(actor(req), ready.map(r => (Object.assign(Object.assign({}, r.data), { expected: plans.get(r.row_number) }))), true) : [];
    const byRow = new Map(dbResults.map(r => [r.row_number, r]));
    return res.json({ results: normalized.map(r => {
            if (r.status === 'review')
                return { row_number: r.row_number, status: 'review', message: r.message };
            return byRow.get(r.row_number) || { row_number: r.row_number, status: 'review', message: 'Result unavailable. Preview again before retrying.' };
        }) });
})));
router.get('/leads/:leadId', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const leadId = id(req.params.leadId, 'lead');
    const lead = yield row(T.leadDirectory, leadId, 'Lead');
    const [origins, assignments, events, legacy] = yield Promise.all([
        allRows(() => salesAuth_1.salesDb.from(T.leadOrigins).select('*').eq('lead_id', leadId).order('created_at', { ascending: false }).order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.leadAssignments).select('*').eq('lead_id', leadId).order('assigned_at', { ascending: false }).order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.leadEvents).select('*').eq('lead_id', leadId).order('lead_version', { ascending: false }).order('id')),
        salesAuth_1.salesDb.from('sales_commercial_legacy_prospect_snapshots').select('source_worksheet,source_filename,source_record,snapshot_on,imported_at,milestone_rank,imported_status,contact_action,callback_on,review_on,legacy_values,raw_cells,reviewer_note').eq('lead_id', leadId).maybeSingle(),
    ]);
    const references = [];
    const addUser = (value) => { if (typeof value === 'string' && value)
        references.push(value); };
    assignments.forEach(a => [a.bdr_user_id, a.assigned_by, a.ended_by].forEach(addUser));
    events.forEach(e => [e.actor_user_id, e.previous_bdr_id, e.new_bdr_id].forEach(addUser));
    origins.forEach(o => addUser(o.created_by));
    addUser(lead.created_by);
    addUser(lead.updated_by);
    const userIds = Array.from(new Set(references));
    const users = [];
    for (let start = 0; start < userIds.length; start += 100) {
        const ids = userIds.slice(start, start + 100);
        users.push(...yield allRows(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name,email,is_active').in('id', ids).order('id')));
    }
    if (legacy.error)
        throw legacy.error;
    return res.json({ lead, origins, assignments, events, users, legacy_snapshot: legacy.data || null });
})));
router.patch('/leads/:leadId', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const leadId = id(req.params.leadId, 'lead');
    const input = body(req.body, ['version', 'supplier_interest', 'customer_interest', 'priority', 'notes']);
    const expected = version(input);
    if (Object.keys(input).length < 2)
        throw new CommercialError(400, 'No editable lead fields supplied.');
    const lead = yield row(T.leads, leadId, 'Lead');
    const meta = metadata(input, lead);
    return res.json(yield leadRpc('sales_commercial_edit_lead', {
        p_lead_id: leadId, p_actor_user_id: actor(req), p_expected_version: expected,
        p_supplier_interest: meta.supplier_interest, p_customer_interest: meta.customer_interest, p_priority: meta.priority, p_notes: meta.notes,
    }));
})));
router.put('/leads/:leadId/status', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['version', 'status', 'assigned_bdr_id', 'reason_id', 'note', 'review_on']);
    return res.json(yield transitionLead(id(req.params.leadId, 'lead'), version(input), actor(req), input));
})));
router.post('/leads/:leadId/origins', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const leadId = id(req.params.leadId, 'lead');
    const input = body(req.body, ['source_id', 'external_key', 'source_reference']);
    const source = id(input.source_id, 'source');
    const key = optionalString(input, 'external_key', 200);
    const reference = optionalString(input, 'source_reference', 2000);
    const previous = yield originDuplicate(source, key);
    if (previous && previous.lead_id !== leadId)
        duplicateOrigin(previous);
    try {
        return res.json(yield leadRpc('sales_commercial_add_lead_origin', {
            p_lead_id: leadId, p_source_id: source, p_actor_user_id: actor(req), p_external_key: key, p_source_reference: reference,
        }));
    }
    catch (e) {
        if ((e === null || e === void 0 ? void 0 : e.code) === '23505') {
            const existing = yield originDuplicate(source, key);
            if (existing)
                duplicateOrigin(existing);
        }
        throw e;
    }
})));
// Administrator-only configurable source/disposition catalogs. Codes
// and disposition types are immutable; archive instead of deleting.
function catalogCode(input) {
    const code = str(input, 'code', 60, true);
    if (!/^[a-z][a-z0-9_]{0,59}$/.test(code))
        throw new CommercialError(400, 'Use a lowercase code containing letters, numbers and underscores.');
    return code;
}
function reviewDays(input) {
    if (input.default_review_days === null)
        return null;
    const days = input.default_review_days;
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 3650)
        throw new CommercialError(400, 'Default review days must be between 1 and 3650, or blank.');
    return days;
}
function saveCatalog(table, values, recordId) {
    return __awaiter(this, void 0, void 0, function* () {
        const query = recordId ? salesAuth_1.salesDb.from(table).update(values).eq('id', recordId) : salesAuth_1.salesDb.from(table).insert(values);
        const { data, error } = yield query.select('*').maybeSingle();
        if (error)
            throw error;
        if (!data)
            throw new CommercialError(404, 'Lead configuration record not found.');
        return data;
    });
}
router.post('/leads/sources', salesCommercialAccess_1.requireLeadManager, salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['code', 'name', 'description', 'is_active']);
    return res.status(201).json(yield saveCatalog(T.leadSources, {
        code: catalogCode(input), name: str(input, 'name', 150, true),
        description: optionalString(input, 'description', 2000), is_active: bool(input, 'is_active', true)
    }));
})));
router.patch('/leads/sources/:sourceId', salesCommercialAccess_1.requireLeadManager, salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { values } = fields(req.body, { name: 150, description: 2000 });
    return res.json(yield saveCatalog(T.leadSources, values, id(req.params.sourceId, 'source')));
})));
router.post('/leads/reasons', salesCommercialAccess_1.requireLeadManager, salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = body(req.body, ['code', 'name', 'disposition', 'default_review_days', 'is_active']);
    const disposition = oneOf(input.disposition, ['on_hold', 'disqualified'], 'disposition');
    const days = has(input, 'default_review_days') ? reviewDays(input) : null;
    if (disposition === 'disqualified' && days !== null)
        throw new CommercialError(400, 'Only hold reasons may have review defaults.');
    return res.status(201).json(yield saveCatalog(T.leadReasons, {
        code: catalogCode(input), name: str(input, 'name', 150, true), disposition,
        default_review_days: days, is_active: bool(input, 'is_active', true),
    }));
})));
router.patch('/leads/reasons/:reasonId', salesCommercialAccess_1.requireLeadManager, salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const reasonId = id(req.params.reasonId, 'reason');
    const input = body(req.body, ['name', 'is_active', 'default_review_days']);
    const existing = yield row(T.leadReasons, reasonId, 'Disposition reason');
    const values = {};
    if (has(input, 'name'))
        values.name = str(input, 'name', 150, true);
    if (has(input, 'is_active'))
        values.is_active = bool(input, 'is_active');
    if (has(input, 'default_review_days')) {
        values.default_review_days = reviewDays(input);
        if (existing.disposition === 'disqualified' && values.default_review_days !== null)
            throw new CommercialError(400, 'Only hold reasons may have review defaults.');
    }
    if (!Object.keys(values).length)
        throw new CommercialError(400, 'No editable fields supplied.');
    return res.json(yield saveCatalog(T.leadReasons, values, reasonId));
})));
// Only leadership/administrators may access the broader account directory.
router.use(salesCommercialAccess_1.requireCommercialManager);
// Industry catalog: management may read; only platform administrators
// may add, rename, archive or restore the selectable values.
router.get('/industries', handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    return res.json(yield allRows(() => salesAuth_1.salesDb.from(T.industries)
        .select('*').order('name').order('id')));
})));
router.post('/industries', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { values } = fields(req.body, { name: 150 }, true);
    return res.status(201).json(yield insert(T.industries, values, actor(req)));
})));
router.patch('/industries/:industryId', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const industryId = id(req.params.industryId, 'industry');
    const { values } = fields(req.body, { name: 150 });
    return res.json(yield update(T.industries, industryId, values, actor(req)));
})));
// Companies and associated data
router.get('/companies', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const q = queryText(req.query.q, 200);
    const status = queryText(req.query.status, 15) || 'active';
    if (['active', 'inactive', 'all'].indexOf(status) === -1) {
        throw new CommercialError(400, 'Invalid status filter.');
    }
    const page = positiveInteger(req.query.page, 1, 100000);
    const pageSize = positiveInteger(req.query.page_size, 50, 100);
    let query = salesAuth_1.salesDb.from(T.companies).select('*', { count: 'exact' });
    if (q)
        query = query.ilike('name', '%' + escapeLike(q) + '%');
    if (status !== 'all')
        query = query.eq('is_active', status === 'active');
    const start = (page - 1) * pageSize;
    const { data, error, count } = yield query.order('name').order('id').range(start, start + pageSize - 1);
    if (error)
        throw error;
    const items = data || [];
    const ids = items.map((company) => company.id);
    // All summary data is loaded in bounded page batches.
    const counts = {};
    for (const companyId of ids)
        counts[companyId] = { facilities: 0, contacts: 0, supplier: false, customer: false };
    if (ids.length) {
        const [facilities, contacts, relationships] = yield Promise.all([
            allRows(() => salesAuth_1.salesDb.from(T.facilities).select('id,company_id').in('company_id', ids)
                .eq('is_active', true).order('id')),
            allRows(() => salesAuth_1.salesDb.from(T.contacts).select('id,company_id').in('company_id', ids)
                .eq('is_active', true).order('id')),
            allRows(() => salesAuth_1.salesDb.from(T.relationships)
                .select('id,company_id,direction,account_id').in('company_id', ids)
                .eq('is_active', true).order('id')),
        ]);
        const accounts = yield allRows(() => salesAuth_1.salesDb.from(T.accounts).select('id,company_id,facility_id')
            .in('company_id', ids).eq('is_active', true).order('id'));
        const activeFacilityIds = new Set(facilities.map(f => f.id));
        const activeAccountIds = new Set(accounts.filter(a => !a.facility_id || activeFacilityIds.has(a.facility_id)).map(a => a.id));
        for (const f of facilities)
            counts[f.company_id].facilities++;
        for (const c of contacts)
            counts[c.company_id].contacts++;
        for (const r of relationships) {
            if (activeAccountIds.has(r.account_id) && (r.direction === 'supplier' || r.direction === 'customer')) {
                const summary = counts[r.company_id];
                if (r.direction === 'supplier')
                    summary.supplier = true;
                else
                    summary.customer = true;
            }
        }
    }
    return res.json({
        items: items.map((company) => (Object.assign(Object.assign({}, company), { summary: counts[company.id] }))),
        total: count || 0, page, page_size: pageSize,
    });
})));
router.post('/companies', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { values, allowDuplicate } = fields(req.body, companyFields, true, true);
    yield validateCompanyFields(values, undefined, req.body);
    if (!allowDuplicate)
        warnDuplicates(yield companyDuplicates(values));
    return res.status(201).json(yield insert(T.companies, values, actor(req)));
})));
router.patch('/companies/:companyId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    const { values, allowDuplicate } = fields(req.body, companyFields, false, true);
    const existing = yield row(T.companies, companyId, 'Company');
    yield validateCompanyFields(values, existing, req.body);
    if (!Object.keys(values).length)
        return res.json(existing);
    const identity = {};
    for (const key of ['name', 'legal_name', 'website', 'main_phone']) {
        if (has(values, key) && values[key] !== existing[key])
            identity[key] = values[key];
    }
    if (!allowDuplicate && Object.keys(identity).length) {
        warnDuplicates(yield companyDuplicates(identity, companyId));
    }
    return res.json(yield update(T.companies, companyId, values, actor(req)));
})));
router.get('/companies/:companyId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    const company = yield row(T.companies, companyId, 'Company');
    const [facilities, contacts, accounts, relationships, contactFacilities, relationshipContacts] = yield Promise.all([
        allRows(() => salesAuth_1.salesDb.from(T.facilities).select('*').eq('company_id', companyId).order('name').order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.contacts).select('*').eq('company_id', companyId).order('name').order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.accounts).select('*').eq('company_id', companyId).order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.relationships).select('*').eq('company_id', companyId).order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.contactFacilities).select('*').eq('company_id', companyId).order('contact_id').order('facility_id')),
        allRows(() => salesAuth_1.salesDb.from(T.relationshipContacts).select('*').eq('company_id', companyId).order('relationship_id').order('contact_id')),
    ]);
    const accountIds = accounts.map(a => a.id);
    const relationshipIds = relationships.map(r => r.id);
    const ownership = [];
    for (let start = 0; start < accountIds.length; start += 100) {
        const batch = accountIds.slice(start, start + 100);
        ownership.push(...yield allRows(() => salesAuth_1.salesDb.from(T.ownership).select('*')
            .in('account_id', batch).is('ended_at', null).order('id')));
    }
    const [accountProcesses, supplierLinks] = yield Promise.all([
        byIds(T.processes, 'account_id', accountIds, 'account_id', 'process_id'),
        byIds(T.supplierLinks, 'relationship_id', relationshipIds, 'supplier_id'),
    ]);
    return res.json({
        company, facilities, contacts, accounts, relationships,
        contact_facilities: contactFacilities, relationship_contacts: relationshipContacts,
        current_ownership: ownership, account_processes: accountProcesses,
        library_supplier_links: supplierLinks,
    });
})));
// Facilities and contacts are master records; the account scope itself
// can be created idempotently when commercial work begins.
router.post('/companies/:companyId/facilities', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    const { values, allowDuplicate } = fields(req.body, facilityFields, true, true);
    yield activeCompany(companyId);
    if (!allowDuplicate)
        warnDuplicates(yield facilityDuplicates(companyId, values));
    return res.status(201).json(yield insert(T.facilities, Object.assign(Object.assign({}, values), { company_id: companyId }), actor(req)));
})));
router.patch('/facilities/:facilityId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const facilityId = id(req.params.facilityId, 'facility');
    const { values, allowDuplicate } = fields(req.body, facilityFields, false, true);
    const facility = yield row(T.facilities, facilityId, 'Facility');
    if (values.is_active === true)
        yield activeCompany(facility.company_id);
    const identityKeys = ['name', 'address_line_1', 'city', 'state_region', 'country_code'];
    if (!allowDuplicate && identityKeys.some(key => has(values, key) && values[key] !== facility[key])) {
        const changed = {};
        if (has(values, 'name') && values.name !== facility.name)
            changed.name = values.name;
        if (identityKeys.slice(1).some(key => has(values, key) && values[key] !== facility[key])) {
            const merged = Object.assign(Object.assign({}, facility), values);
            for (const key of identityKeys.slice(1))
                changed[key] = merged[key];
        }
        warnDuplicates(yield facilityDuplicates(facility.company_id, changed, facilityId));
    }
    return res.json(yield update(T.facilities, facilityId, values, actor(req)));
})));
router.post('/companies/:companyId/contacts', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    const { values } = fields(req.body, contactFields, true);
    yield activeCompany(companyId);
    return res.status(201).json(yield insert(T.contacts, Object.assign(Object.assign({}, values), { company_id: companyId }), actor(req)));
})));
router.patch('/contacts/:contactId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const contactId = id(req.params.contactId, 'contact');
    const { values } = fields(req.body, contactFields);
    const contact = yield row(T.contacts, contactId, 'Contact');
    if (values.is_active === true)
        yield activeCompany(contact.company_id);
    return res.json(yield update(T.contacts, contactId, values, actor(req)));
})));
router.put('/contacts/:contactId/facilities/:facilityId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const contactId = id(req.params.contactId, 'contact');
    const facilityId = id(req.params.facilityId, 'facility');
    const input = body(req.body, ['is_active']);
    const active = bool(input, 'is_active', true);
    const [contact, facility] = yield Promise.all([
        row(T.contacts, contactId, 'Contact'), row(T.facilities, facilityId, 'Facility'),
    ]);
    if (contact.company_id !== facility.company_id)
        throw new CommercialError(400, 'Contact and facility must belong to the same company.');
    if (active) {
        if (!contact.is_active)
            throw new CommercialError(409, 'Reactivate the contact first.');
        yield activeFacility(facility);
    }
    return res.json(yield saveAssociation(T.contactFacilities, { contact_id: contactId, facility_id: facilityId }, { company_id: contact.company_id, is_active: active }, actor(req)));
})));
// One corporate account or one facility account per scope. Repeating
// a PUT returns the same account, even when the record is archived;
// explicit PATCH is required to reactivate it.
router.put('/companies/:companyId/account', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const companyId = id(req.params.companyId, 'company');
    const input = body(req.body, ['facility_id']);
    if (!has(input, 'facility_id'))
        throw new CommercialError(400, 'Provide facility_id or null for a corporate account.');
    const facilityId = input.facility_id === null ? null : id(input.facility_id, 'facility');
    const result = yield ensureAccount(companyId, facilityId, actor(req));
    return res.status(result.created ? 201 : 200).json(result.account);
})));
router.patch('/accounts/:accountId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const accountId = id(req.params.accountId, 'account');
    const { values } = fields(req.body, notesFields);
    const account = yield row(T.accounts, accountId, 'Account');
    if (values.is_active === true) {
        if (account.facility_id)
            yield activeFacility(yield row(T.facilities, account.facility_id, 'Facility'));
        else
            yield activeCompany(account.company_id);
    }
    return res.json(yield update(T.accounts, accountId, values, actor(req)));
})));
router.put('/accounts/:accountId/relationships/:direction', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const account = yield row(T.accounts, id(req.params.accountId, 'account'), 'Account');
    body(req.body || {}, []);
    const result = yield ensureRelationship(account, direction(req.params.direction), actor(req));
    return res.status(result.created ? 201 : 200).json(result.relationship);
})));
router.patch('/relationships/:relationshipId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const relationshipId = id(req.params.relationshipId, 'relationship');
    const { values } = fields(req.body, notesFields);
    const relationship = yield row(T.relationships, relationshipId, 'Relationship');
    if (values.is_active === true)
        yield activeAccount(yield row(T.accounts, relationship.account_id, 'Account'));
    return res.json(yield update(T.relationships, relationshipId, values, actor(req)));
})));
// Multiple contacts may be attached; the DB uniquely enforces one
// active primary contact. An existing primary must be explicitly
// demoted before another is made primary (no silent overwrite).
router.put('/relationships/:relationshipId/contacts/:contactId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const relationshipId = id(req.params.relationshipId, 'relationship');
    const contactId = id(req.params.contactId, 'contact');
    const input = body(req.body, ['is_active', 'is_decision_maker', 'is_primary']);
    const active = bool(input, 'is_active', true);
    const decisionMaker = bool(input, 'is_decision_maker', false);
    const primary = bool(input, 'is_primary', false);
    const [relationship, contact] = yield Promise.all([
        row(T.relationships, relationshipId, 'Relationship'), row(T.contacts, contactId, 'Contact'),
    ]);
    if (relationship.company_id !== contact.company_id)
        throw new CommercialError(400, 'Contact must belong to the same company.');
    if (active) {
        if (!contact.is_active)
            throw new CommercialError(409, 'Reactivate the contact first.');
        yield activeRelationship(relationship);
    }
    if (active && primary) {
        const { data, error } = yield salesAuth_1.salesDb.from(T.relationshipContacts)
            .select('contact_id').eq('relationship_id', relationshipId)
            .eq('is_active', true).eq('is_primary', true).neq('contact_id', contactId).maybeSingle();
        if (error)
            throw error;
        if (data)
            throw new CommercialError(409, 'Remove the primary designation from the existing contact first.');
    }
    return res.json(yield saveAssociation(T.relationshipContacts, { relationship_id: relationshipId, contact_id: contactId }, { company_id: relationship.company_id, is_decision_maker: decisionMaker, is_primary: active && primary, is_active: active }, actor(req)));
})));
// Ownership and user responsibilities
function eligibleOwners() {
    return __awaiter(this, void 0, void 0, function* () {
        const [users, roleRows] = yield Promise.all([
            allRows(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name,role,is_active').eq('is_active', true).order('first_name').order('last_name').order('id')),
            allRows(() => salesAuth_1.salesDb.from(T.roles).select('user_id,role_code').eq('is_active', true).order('user_id').order('role_code')),
        ]);
        const eligible = new Set(roleRows.filter(r => r.role_code === 'ae' || r.role_code === 'leadership').map(r => r.user_id));
        return users.filter(u => u.role === 'admin' || eligible.has(u.id))
            .map(({ id: userId, first_name, last_name }) => ({ id: userId, first_name, last_name }));
    });
}
router.get('/owners', handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield eligibleOwners()); })));
router.get('/accounts/:accountId/ownership', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const accountId = id(req.params.accountId, 'account');
    yield row(T.accounts, accountId, 'Account');
    const history = yield allRows(() => salesAuth_1.salesDb.from(T.ownership).select('*')
        .eq('account_id', accountId).order('assigned_at', { ascending: false }).order('id'));
    return res.json({ current: history.find(h => h.ended_at === null) || null, history });
})));
router.put('/accounts/:accountId/owner', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const accountId = id(req.params.accountId, 'account');
    const input = body(req.body, ['owner_user_id', 'reason']);
    if (!has(input, 'owner_user_id'))
        throw new CommercialError(400, 'Provide an owner or null to unassign.');
    const owner = input.owner_user_id === null ? null : id(input.owner_user_id, 'owner');
    const reason = has(input, 'reason') ? str(input, 'reason', 2000) : '';
    const account = yield row(T.accounts, accountId, 'Account');
    if (owner !== null) {
        yield activeAccount(account);
        const eligible = yield eligibleOwners();
        if (!eligible.some(user => user.id === owner)) {
            throw new CommercialError(400, 'Select an active AE, leadership user or platform administrator.');
        }
    }
    const { data, error } = yield salesAuth_1.salesDb.rpc('sales_commercial_set_account_owner', {
        p_account_id: accountId, p_owner_user_id: owner,
        p_actor_user_id: actor(req), p_reason: reason,
    });
    if (error)
        throw error;
    return res.json({ current: data || null });
})));
router.get('/roles', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [users, assignments] = yield Promise.all([
        allRows(() => salesAuth_1.salesDb.from('sales_users')
            .select('id,email,first_name,last_name,role,is_active').order('first_name').order('last_name').order('id')),
        allRows(() => salesAuth_1.salesDb.from(T.roles).select('*').order('user_id').order('role_code')),
    ]);
    return res.json({ role_codes: salesCommercialAccess_1.commercialRoleCodes, users, assignments });
})));
router.put('/roles/:userId/:roleCode', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const userId = id(req.params.userId, 'user');
    if (!(0, salesCommercialAccess_1.isCommercialRole)(req.params.roleCode))
        throw new CommercialError(400, 'Invalid commercial responsibility.');
    const role = req.params.roleCode;
    const input = body(req.body, ['is_active']);
    const active = bool(input, 'is_active');
    const { data: user, error } = yield salesAuth_1.salesDb.from('sales_users').select('id,is_active').eq('id', userId).maybeSingle();
    if (error)
        throw error;
    if (!user)
        throw new CommercialError(404, 'Registered sales user not found.');
    if (active && !user.is_active)
        throw new CommercialError(409, 'Reactivate the sales user first.');
    return res.json(yield saveAssociation(T.roles, { user_id: userId, role_code: role }, { is_active: active }, actor(req)));
})));
// Optional knowledge library associations. All existing knowledge
// tables are read-only here. No customer or supplier is inferred
// automatically from a knowledge record.
router.get('/options', handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [processes, suppliers] = yield Promise.all([
        allRows(() => salesAuth_1.salesDb.from('sales_manufacturing_processes').select('id,name,code,is_active').order('name').order('id')),
        allRows(() => salesAuth_1.salesDb.from('sales_suppliers').select('id,name,city,state,is_active').order('name').order('id')),
    ]);
    return res.json({ processes, library_suppliers: suppliers });
})));
router.put('/accounts/:accountId/processes/:processId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const accountId = id(req.params.accountId, 'account');
    const processId = id(req.params.processId, 'process');
    const input = body(req.body, ['is_active', 'notes']);
    const active = bool(input, 'is_active', true);
    const notes = has(input, 'notes') ? str(input, 'notes', 10000) : '';
    const [account, process] = yield Promise.all([
        row(T.accounts, accountId, 'Account'), row('sales_manufacturing_processes', processId, 'Manufacturing process'),
    ]);
    if (active) {
        yield activeAccount(account);
        if (!process.is_active)
            throw new CommercialError(409, 'Select an active manufacturing process.');
    }
    return res.json(yield saveAssociation(T.processes, { account_id: accountId, process_id: processId }, { is_active: active, notes }, actor(req)));
})));
router.put('/relationships/:relationshipId/library-suppliers/:supplierId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const relationshipId = id(req.params.relationshipId, 'relationship');
    const supplierId = id(req.params.supplierId, 'library supplier');
    const input = body(req.body, ['is_active']);
    const active = bool(input, 'is_active', true);
    const [relationship, supplier] = yield Promise.all([
        row(T.relationships, relationshipId, 'Relationship'), row('sales_suppliers', supplierId, 'Library supplier'),
    ]);
    if (relationship.direction !== 'supplier')
        throw new CommercialError(400, 'A library supplier must link to a supplier relationship.');
    if (active) {
        yield activeRelationship(relationship);
        if (!supplier.is_active)
            throw new CommercialError(409, 'Select an active library supplier.');
    }
    const { data: existing, error } = yield salesAuth_1.salesDb.from(T.supplierLinks).select('*')
        .eq('supplier_id', supplierId).maybeSingle();
    if (error)
        throw error;
    if (!existing) {
        if (!active)
            throw new CommercialError(404, 'Supplier link not found.');
        return res.status(201).json(yield insert(T.supplierLinks, { supplier_id: supplierId, relationship_id: relationshipId, direction: 'supplier', is_active: true }, actor(req)));
    }
    if (existing.relationship_id !== relationshipId && (existing.is_active || !active)) {
        throw new CommercialError(409, 'Library supplier belongs to a different relationship. Deactivate that link first.');
    }
    // Compare the known old mapping in the update so two managers cannot
    // silently reassign the same inactive link concurrently.
    const { data, error: updateError } = yield salesAuth_1.salesDb.from(T.supplierLinks)
        .update({ relationship_id: relationshipId, is_active: active, updated_by: actor(req) })
        .eq('supplier_id', supplierId).eq('relationship_id', existing.relationship_id)
        .eq('is_active', existing.is_active).select('*').maybeSingle();
    if (updateError)
        throw updateError;
    if (!data)
        throw new CommercialError(409, 'Supplier link changed. Refresh and try again.');
    return res.json(data);
})));
// Unknown commercial routes must never fall into the SPA HTML fallback.
router.use((_req, res) => res.status(404).json({ message: 'Commercial API route not found.' }));
exports.default = router;
