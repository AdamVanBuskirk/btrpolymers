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
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const salesAuth_1 = require("../middleware/salesAuth");
const salesCommercialAccess_1 = require("../middleware/salesCommercialAccess");
// Mounted by salesCommercial after identity, active user and role checks.
// Never use a user ID from a browser as the actor of an RPC.
const router = (0, express_1.Router)();
const T = {
    queue: 'sales_commercial_prospect_queue',
    dispositions: 'sales_commercial_prospect_dispositions',
    cadence: 'sales_commercial_prospect_cadence',
    settings: 'sales_commercial_prospect_queue_settings',
    activities: 'sales_commercial_prospect_activities',
    effective: 'sales_commercial_prospect_activity_current',
    revisions: 'sales_commercial_prospect_activity_revisions',
    qualification: 'sales_commercial_prospect_qualifications',
    currentQualification: 'sales_commercial_prospect_qualification_current',
    followups: 'sales_commercial_prospect_followups',
    contacts: 'sales_commercial_contacts',
    contactFacilities: 'sales_commercial_contact_facilities',
    users: 'sales_users',
    roles: 'sales_commercial_user_roles',
    grades: 'sales_material_grades',
    families: 'sales_material_families',
};
const channels = ['outbound_call', 'inbound_call', 'email', 'other'];
const modes = ['unanswered', 'standard', 'review', 'manual'];
const sorts = ['date_then_priority', 'priority_then_date'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const contactFields = 'id,company_id,name,job_title,email,direct_phone,phone_extension,mobile_phone';
const userFields = 'id,first_name,last_name';
class ProspectError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
        Object.setPrototypeOf(this, ProspectError.prototype);
    }
}
function fail(res, e) {
    if (e instanceof ProspectError)
        return res.status(e.status).json(Object.assign({ message: e.message }, (e.code ? { code: e.code } : {})));
    const code = e === null || e === void 0 ? void 0 : e.code;
    // Never log names, contact details, SQL, request bodies or database messages.
    if (code === '42501')
        return res.status(403).json({ message: 'Prospecting action not permitted.' });
    if (code === '40001' || code === '55P03' || code === '40P01')
        return res.status(409).json({ message: 'This prospect changed or is busy. Refresh before trying again.', code: 'STALE_VERSION' });
    if (code === '23505')
        return res.status(409).json({ message: 'This prospecting record already exists. Refresh before retrying.', code: 'DUPLICATE' });
    if (['23503', '23514', '22P02', '22007', '22008', '22001', '23502'].indexOf(code || '') !== -1)
        return res.status(400).json({ message: 'Invalid prospecting value or association.' });
    if (code === 'P0002')
        return res.status(404).json({ message: 'Prospecting record not found.' });
    console.error('Prospecting API request failed', code || 'unknown');
    return res.status(500).json({ message: 'Unable to process prospecting request.' });
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () { try {
        yield fn(req, res);
    }
    catch (e) {
        fail(res, e);
    } });
}
function actor(req) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
        throw new ProspectError(403, 'Sales access denied.');
    return req.salesUser.id;
}
function canWork(req) { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_work_prospects) === true; }
function canTeam(req) { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_view_prospect_team) === true; }
function requireViewer(req, res, next) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || (!canWork(req) && !canTeam(req)))
        return res.status(403).json({ message: 'Prospecting access required.' });
    return next();
}
function requireWorker(req, res, next) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || !canWork(req))
        return res.status(403).json({ message: 'Active BDR role required.' });
    return next();
}
function id(value, label) {
    if (typeof value !== 'string' || !uuid.test(value))
        throw new ProspectError(400, 'Invalid ' + label + ' ID.');
    return value.toLowerCase();
}
function input(value, allowed) {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        throw new ProspectError(400, 'A JSON object is required.');
    const data = value;
    if (Object.keys(data).some(k => allowed.indexOf(k) === -1))
        throw new ProspectError(400, 'Unsupported request field.');
    return data;
}
function has(data, k) { return Object.prototype.hasOwnProperty.call(data, k); }
function str(data, k, max, required = false) {
    const value = data[k];
    if (!has(data, k) && !required)
        return '';
    if (typeof value !== 'string')
        throw new ProspectError(400, 'Invalid ' + k + '.');
    const clean = value.trim();
    if (clean.length > max || (required && !clean))
        throw new ProspectError(400, 'Invalid ' + k + ' length.');
    return clean;
}
function optionalId(data, k) { return !has(data, k) || data[k] === null ? null : id(data[k], k); }
function int(value, min, max, label) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
        throw new ProspectError(400, 'Invalid ' + label + '.');
    return value;
}
function bool(value, label) {
    if (typeof value !== 'boolean')
        throw new ProspectError(400, label + ' must be true or false.');
    return value;
}
function oneOf(value, choices, label) {
    if (typeof value !== 'string' || !choices.some(c => c === value))
        throw new ProspectError(400, 'Invalid ' + label + '.');
    return value;
}
function date(value, required = false) {
    if (!required && (value === undefined || value === null))
        return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
        throw new ProspectError(400, 'Enter a valid callback date (YYYY-MM-DD).');
    const d = new Date(value + 'T00:00:00Z');
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value)
        throw new ProspectError(400, 'Enter a valid callback date (YYYY-MM-DD).');
    return value;
}
function queryText(value, max) {
    if (value === undefined)
        return '';
    if (typeof value !== 'string' || value.length > max)
        throw new ProspectError(400, 'Invalid query value.');
    return value.trim();
}
function queryInt(value, fallback, max) {
    if (value === undefined)
        return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value))
        throw new ProspectError(400, 'Invalid pagination.');
    return int(Number(value), 1, max, 'pagination');
}
function paging(req, defaultSize = 50) {
    const page = queryInt(req.query.page, 1, 100000);
    const page_size = queryInt(req.query.page_size, defaultSize, 100);
    return { page, page_size, start: (page - 1) * page_size };
}
function list(make) {
    return __awaiter(this, void 0, void 0, function* () {
        const result = [];
        for (let start = 0; start < 20000; start += 200) {
            const { data, error } = yield make().range(start, start + 199);
            if (error)
                throw error;
            result.push(...(data || []));
            if ((data || []).length < 200)
                return result;
        }
        const { data, error } = yield make().range(20000, 20000);
        if (error)
            throw error;
        if (data === null || data === void 0 ? void 0 : data.length)
            throw new ProspectError(422, 'Too many records. Refine this request.');
        return result;
    });
}
function single(query) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield query.maybeSingle();
        if (error)
            throw error;
        return data || null;
    });
}
function pageRows(query, p) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error, count } = yield query.range(p.start, p.start + p.page_size - 1);
        if (error)
            throw error;
        return { items: (data || []), total: count || 0, page: p.page, page_size: p.page_size };
    });
}
function count(query) {
    return __awaiter(this, void 0, void 0, function* () {
        const { error, count: total } = yield query;
        if (error)
            throw error;
        return total || 0;
    });
}
function scope(req) {
    const mode = oneOf(queryText(req.query.scope, 12) || (canWork(req) ? 'mine' : 'team'), ['mine', 'team'], 'prospect scope');
    if (mode === 'team' && !canTeam(req))
        throw new ProspectError(403, 'Team prospecting access required.');
    if (mode === 'mine' && !canWork(req))
        throw new ProspectError(403, 'Active BDR role required for My Prospects.');
    if (req.query.bdr_id !== undefined && mode !== 'team')
        throw new ProspectError(400, 'BDR filter is only available in team view.');
    return { mode, bdr: mode === 'mine' ? actor(req) : req.query.bdr_id === undefined ? null : id(req.query.bdr_id, 'BDR') };
}
function scoped(q, s) {
    return s.bdr ? q.eq('assigned_bdr_id', s.bdr) : q;
}
function assigned(req_1, lead_1) {
    return __awaiter(this, arguments, void 0, function* (req, lead, s = scope(req)) {
        const row = yield single(scoped(salesAuth_1.salesDb.from(T.queue).select('*').eq('id', lead), s));
        // Return identical responses for unknown IDs and another employee's
        // lead; do not reveal whether a guessed lead identifier exists.
        if (!row)
            throw new ProspectError(404, 'Prospect not found or no longer assigned.');
        return row;
    });
}
function recheck(req_1, lead_1) {
    return __awaiter(this, arguments, void 0, function* (req, lead, s = scope(req)) {
        const current = yield assigned(req, lead.id, s);
        if (current.assignment_id !== lead.assignment_id)
            throw new ProspectError(409, 'Assignment changed. Refresh this prospect.', 'STALE_ASSIGNMENT');
        return current;
    });
}
function ownAssignment(req, leadId, assignmentId) {
    return __awaiter(this, void 0, void 0, function* () {
        // Writes are always mine, even for a leader who also has a BDR role.
        // The DB RPC revalidates this under its lead lock.
        const record = yield assigned(req, leadId, { mode: 'mine', bdr: actor(req) });
        if (record.assignment_id !== assignmentId)
            throw new ProspectError(409, 'Assignment changed. Refresh this prospect.', 'STALE_ASSIGNMENT');
        return record;
    });
}
function writable(req, lead) {
    return canWork(req) && lead.assigned_bdr_id === actor(req);
}
function rpc(name, args) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.rpc(name, args);
        if (error) {
            const message = String(error.message || '');
            // Surface only fixed authored validation messages, never DB details.
            const safe = [
                'Contact must belong to this prospect scope', 'Contact name is required',
                'Matching company contact already exists; select or request access to it',
                'Materials must be an array', 'Too many materials or oversized material details',
                'Each material must be an object', 'Unknown material detail field',
                'Material direction must be supplier or customer', 'Material weights must be numbers in pounds',
                'Material weight out of range', 'Select a valid active material grade',
                'Activity ID and revision are required', 'Original activity channel cannot be changed',
                'Correction reason is required', 'Invalid new activity revision', 'Select an active disposition',
                'Disposition is not available for this activity type', 'Select a callback date',
                'Callback date must be on or after the activity date', 'Callback date and reason are required',
                'Choose a callback date on or after today', 'Select a valid activity type',
            ];
            if (['23514', '23505'].indexOf(error.code) !== -1 && safe.indexOf(message) !== -1)
                throw new ProspectError(error.code === '23505' ? 409 : 400, message, error.code === '23505' ? 'CONTACT_EXISTS' : undefined);
            throw error;
        }
        if (!data || typeof data !== 'object' || Array.isArray(data))
            throw new ProspectError(500, 'Prospecting operation returned no record.');
        return data;
    });
}
function queueSetting() {
    return __awaiter(this, void 0, void 0, function* () {
        const settings = yield single(salesAuth_1.salesDb.from(T.settings).select('*').eq('id', true));
        if (!settings)
            throw new ProspectError(500, 'Prospecting queue configuration is missing.');
        return settings;
    });
}
function activeBDRs() {
    return __awaiter(this, void 0, void 0, function* () {
        const roles = yield list(() => salesAuth_1.salesDb.from(T.roles).select('user_id').eq('role_code', 'bdr').eq('is_active', true).order('user_id'));
        const records = [];
        const ids = roles.map(r => r.user_id);
        for (let i = 0; i < ids.length; i += 100)
            records.push(...yield list(() => salesAuth_1.salesDb.from(T.users).select(userFields).eq('is_active', true).in('id', ids.slice(i, i + 100)).order('id')));
        return records.sort((a, b) => (String(a.first_name || '') + ' ' + String(a.last_name || '')).localeCompare(String(b.first_name || '') + ' ' + String(b.last_name || '')) || String(a.id).localeCompare(String(b.id)));
    });
}
router.use(requireViewer);
router.get('/options', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const [dispositions, cadence, settings, families, grades, bdrs, projectRows] = yield Promise.all([
        list(() => salesAuth_1.salesDb.from(T.dispositions).select('*').eq('is_active', true).order('sort_order').order('id')),
        list(() => salesAuth_1.salesDb.from(T.cadence).select('*').eq('is_active', true).order('attempt_from')),
        queueSetting(),
        list(() => salesAuth_1.salesDb.from(T.families).select('id,name,code,is_active').eq('is_active', true).order('sort_order').order('id')),
        list(() => salesAuth_1.salesDb.from(T.grades).select('id,family_id,name,code,is_active').eq('is_active', true).order('sort_order').order('id')),
        canTeam(req) ? activeBDRs() : Promise.resolve([]),
        canTeam(req) ? list(() => salesAuth_1.salesDb.from('sales_commercial_prospect_projects').select('id,name').order('name').order('id')) :
            list(() => salesAuth_1.salesDb.from(T.queue).select('project_id,project_name').eq('assigned_bdr_id', actor(req)).not('project_id', 'is', null).order('id')),
    ]);
    const byProject = new Map();
    projectRows.forEach(p => { const id = p.id || p.project_id, name = p.name || p.project_name; if (id && name)
        byProject.set(id, name); });
    const projects = Array.from(byProject).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    return res.json({ dispositions, cadence, settings, families, grades, bdrs, projects, channels,
        access: { can_work: canWork(req), can_view_team: canTeam(req), can_configure: ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_configure_prospecting) === true } });
})));
router.get('/queue', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), p = paging(req);
    const search = queryText(req.query.q, 200);
    const project = req.query.project_id === undefined ? null : id(req.query.project_id, 'project');
    const due = oneOf(queryText(req.query.due, 12) || 'all', ['all', 'due', 'overdue', 'today', 'upcoming'], 'due filter');
    const priority = oneOf(queryText(req.query.priority, 12) || 'all', ['all', 'low', 'normal', 'high'], 'priority');
    const direction = oneOf(queryText(req.query.direction, 12) || 'all', ['all', 'supplier', 'customer', 'both'], 'direction');
    const milestone = oneOf(queryText(req.query.milestone, 30) || 'all', ['all', 'new', 'given_contact', 'contact_answered', 'qualifying_info'], 'milestone');
    const review = oneOf(queryText(req.query.review, 8) || 'all', ['all', 'true', 'false'], 'review filter');
    const settings = yield queueSetting();
    const sort = oneOf(queryText(req.query.sort, 30) || settings.sort_mode, sorts, 'queue sort');
    function filter(q, includeDue) {
        q = scoped(q, s);
        if (project)
            q = q.eq('project_id', project);
        // ilike is a single encoded PostgREST filter, not a raw OR expression.
        if (search)
            q = q.ilike('search_text', '%' + search.replace(/[\\%_]/g, '\\$&') + '%');
        if (priority !== 'all')
            q = q.eq('priority', priority);
        if (direction === 'supplier' || direction === 'both')
            q = q.eq('supplier_interest', true);
        if (direction === 'customer' || direction === 'both')
            q = q.eq('customer_interest', true);
        if (milestone !== 'all')
            q = q.eq('milestone', milestone);
        if (review !== 'all')
            q = q.eq('needs_review', review === 'true');
        if (includeDue && due === 'due')
            q = q.in('due_bucket', ['overdue', 'today']);
        if (includeDue && due !== 'all' && due !== 'due')
            q = q.eq('due_bucket', due);
        return q;
    }
    // due_bucket strings sort in the required order: overdue, today,
    // upcoming. The configurable secondary order never puts a future
    // callback before an overdue one.
    let q = filter(salesAuth_1.salesDb.from(T.queue).select('*', { count: 'exact' }), true).order('due_bucket');
    q = sort === 'priority_then_date' ? q.order('priority_rank', { ascending: false }).order('next_call_on') :
        q.order('next_call_on').order('priority_rank', { ascending: false });
    const summary = () => filter(salesAuth_1.salesDb.from(T.queue).select('id', { head: true, count: 'exact' }), false);
    const [result, total, overdue, today, upcoming, needsReview] = yield Promise.all([
        pageRows(q.order('company_name').order('id'), p),
        count(summary()), count(summary().eq('due_bucket', 'overdue')), count(summary().eq('due_bucket', 'today')),
        count(summary().eq('due_bucket', 'upcoming')), count(summary().eq('needs_review', true)),
    ]);
    return res.json(Object.assign(Object.assign({}, result), { stats: { total, overdue, today, upcoming, needs_review: needsReview }, scope: s.mode, sort }));
})));
// Config: only platform administrators may write catalog defaults.
// Immutable codes/thresholds are never editable; archives preserve
// history and changes are not retroactive to prior scheduled dates.
router.get('/config', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [dispositions, cadence, settings] = yield Promise.all([
        list(() => salesAuth_1.salesDb.from(T.dispositions).select('*').order('sort_order').order('id')),
        list(() => salesAuth_1.salesDb.from(T.cadence).select('*').order('attempt_from')), queueSetting(),
    ]);
    return res.json({ dispositions, cadence, settings, channels, followup_modes: modes, sort_modes: sorts });
})));
const dispositionFields = ['name', 'description', 'milestone_rank', 'connected', 'channels', 'followup_mode', 'followup_days', 'sort_order', 'is_active'];
function dispositionValues(b, creating) {
    const values = {};
    if (creating || has(b, 'name'))
        values.name = str(b, 'name', 150, true);
    if (creating || has(b, 'description'))
        values.description = str(b, 'description', 2000);
    if (creating || has(b, 'milestone_rank'))
        values.milestone_rank = int(has(b, 'milestone_rank') ? b.milestone_rank : 0, 0, 3, 'milestone');
    if (creating || has(b, 'connected'))
        values.connected = has(b, 'connected') ? bool(b.connected, 'connected') : false;
    if (creating || has(b, 'channels')) {
        if (!Array.isArray(b.channels) || !b.channels.length || b.channels.length > channels.length)
            throw new ProspectError(400, 'Select at least one valid activity type.');
        const selected = b.channels.map(v => oneOf(v, channels, 'activity type'));
        if (new Set(selected).size !== selected.length)
            throw new ProspectError(400, 'Duplicate activity types.');
        values.channels = selected;
    }
    if (creating || has(b, 'followup_mode'))
        values.followup_mode = oneOf(b.followup_mode, modes, 'follow-up mode');
    if (creating || has(b, 'followup_days'))
        values.followup_days = int(has(b, 'followup_days') ? b.followup_days : 1, 0, 365, 'follow-up days');
    if (creating || has(b, 'sort_order'))
        values.sort_order = int(has(b, 'sort_order') ? b.sort_order : 0, 0, 100000, 'sort order');
    if (creating || has(b, 'is_active'))
        values.is_active = has(b, 'is_active') ? bool(b.is_active, 'is_active') : true;
    if (!Object.keys(values).length)
        throw new ProspectError(400, 'No editable values supplied.');
    return values;
}
function validateDisposition(v) {
    var _a;
    if (v.followup_mode === 'unanswered' && (v.milestone_rank !== 0 || v.connected || ((_a = v.channels) === null || _a === void 0 ? void 0 : _a.length) !== 1 || v.channels[0] !== 'outbound_call'))
        throw new ProspectError(400, 'Unanswered outcomes must be unconnected outbound calls with no milestone.');
}
function saved(q) {
    return __awaiter(this, void 0, void 0, function* () {
        const v = yield single(q.select('*'));
        if (!v)
            throw new ProspectError(404, 'Configuration record not found.');
        return v;
    });
}
router.post('/config/dispositions', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['code', ...dispositionFields]);
    const code = str(b, 'code', 60, true);
    if (!/^[a-z][a-z0-9_]{0,59}$/.test(code))
        throw new ProspectError(400, 'Use a lowercase code with letters, numbers and underscores.');
    const values = dispositionValues(b, true);
    validateDisposition(values);
    return res.status(201).json(yield saved(salesAuth_1.salesDb.from(T.dispositions).insert(Object.assign(Object.assign({}, values), { code }))));
})));
router.patch('/config/dispositions/:dispositionId', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, dispositionFields), v = dispositionValues(b, false);
    const recordId = id(req.params.dispositionId, 'disposition');
    const current = yield single(salesAuth_1.salesDb.from(T.dispositions).select('*').eq('id', recordId));
    if (!current)
        throw new ProspectError(404, 'Disposition not found.');
    validateDisposition(Object.assign(Object.assign({}, current), v));
    return res.json(yield saved(salesAuth_1.salesDb.from(T.dispositions).update(v).eq('id', recordId)));
})));
function cadenceValues(b, creating) {
    const v = {};
    if (creating || has(b, 'delay_days'))
        v.delay_days = int(b.delay_days, 0, 365, 'delay days');
    if (creating || has(b, 'needs_review'))
        v.needs_review = has(b, 'needs_review') ? bool(b.needs_review, 'needs_review') : false;
    if (creating || has(b, 'is_active'))
        v.is_active = has(b, 'is_active') ? bool(b.is_active, 'is_active') : true;
    if (!Object.keys(v).length)
        throw new ProspectError(400, 'No editable values supplied.');
    return v;
}
router.post('/config/cadence', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['attempt_from', 'delay_days', 'needs_review', 'is_active']);
    return res.status(201).json(yield saved(salesAuth_1.salesDb.from(T.cadence).insert(Object.assign({ attempt_from: int(b.attempt_from, 1, 1000, 'attempt threshold') }, cadenceValues(b, true)))));
})));
router.patch('/config/cadence/:attempt', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const attempt = queryInt(req.params.attempt, 0, 1000);
    if (!attempt)
        throw new ProspectError(400, 'Invalid attempt threshold.');
    const b = input(req.body, ['delay_days', 'needs_review', 'is_active']);
    return res.json(yield saved(salesAuth_1.salesDb.from(T.cadence).update(cadenceValues(b, false)).eq('attempt_from', attempt)));
})));
router.patch('/config/queue', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['sort_mode']);
    return res.json(yield saved(salesAuth_1.salesDb.from(T.settings).update({ sort_mode: oneOf(b.sort_mode, sorts, 'queue sort') }).eq('id', true)));
})));
// Contacts are scoped to the actual company AND facility, where
// applicable. We deliberately do not expose unrelated plant contacts.
function prospectContacts(lead) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!lead.facility_id)
            return list(() => salesAuth_1.salesDb.from(T.contacts).select(contactFields)
                .eq('company_id', lead.company_id).eq('is_active', true).order('name').order('id'));
        const associations = yield list(() => salesAuth_1.salesDb.from(T.contactFacilities).select('contact_id')
            .eq('facility_id', lead.facility_id).eq('company_id', lead.company_id).eq('is_active', true).order('contact_id'));
        const ids = associations.map(r => r.contact_id);
        const results = [];
        for (let i = 0; i < ids.length; i += 100) {
            results.push(...yield list(() => salesAuth_1.salesDb.from(T.contacts).select(contactFields).eq('company_id', lead.company_id)
                .eq('is_active', true).in('id', ids.slice(i, i + 100)).order('name').order('id')));
        }
        return results.sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
    });
}
function activityPage(lead, p) {
    return __awaiter(this, void 0, void 0, function* () {
        return pageRows(salesAuth_1.salesDb.from(T.effective).select('*', { count: 'exact' }).eq('lead_id', lead)
            .order('occurred_at', { ascending: false }).order('id', { ascending: false }), p);
    });
}
function followupPage(lead, p) {
    return __awaiter(this, void 0, void 0, function* () {
        return pageRows(salesAuth_1.salesDb.from(T.followups).select('*', { count: 'exact' }).eq('lead_id', lead)
            .order('created_at', { ascending: false }).order('id', { ascending: false }), p);
    });
}
function employees(ids) {
    return __awaiter(this, void 0, void 0, function* () {
        const unique = Array.from(new Set(ids.filter((v) => typeof v === 'string' && uuid.test(v))));
        const users = [];
        for (let i = 0; i < unique.length; i += 100)
            users.push(...yield list(() => salesAuth_1.salesDb.from(T.users).select(userFields).in('id', unique.slice(i, i + 100)).order('id')));
        return users;
    });
}
router.get('/:leadId/activities', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), lead = yield assigned(req, id(req.params.leadId, 'lead'), s);
    const result = yield activityPage(lead.id, paging(req, 30));
    const users = yield employees(result.items.reduce((ids, r) => ids.concat(r.bdr_user_id, r.last_edited_by), []));
    yield recheck(req, lead, s);
    return res.json(Object.assign(Object.assign({}, result), { users }));
})));
router.get('/:leadId/activities/:activityId/revisions', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), lead = yield assigned(req, id(req.params.leadId, 'lead'), s);
    const activityId = id(req.params.activityId, 'activity');
    const activity = yield single(salesAuth_1.salesDb.from(T.activities).select('*').eq('lead_id', lead.id).eq('id', activityId));
    if (!activity)
        throw new ProspectError(404, 'Activity not found.');
    const result = yield pageRows(salesAuth_1.salesDb.from(T.revisions).select('*', { count: 'exact' })
        .eq('activity_id', activityId).order('revision', { ascending: false }), paging(req, 30));
    const users = yield employees(result.items.map(r => r.actor_user_id).concat(activity.bdr_user_id));
    yield recheck(req, lead, s);
    return res.json(Object.assign(Object.assign({}, result), { activity, users }));
})));
router.get('/:leadId/followups', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), lead = yield assigned(req, id(req.params.leadId, 'lead'), s);
    const result = yield followupPage(lead.id, paging(req, 30));
    const users = yield employees(result.items.map(r => r.actor_user_id));
    yield recheck(req, lead, s);
    return res.json(Object.assign(Object.assign({}, result), { users }));
})));
router.get('/:leadId/qualification/history', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), lead = yield assigned(req, id(req.params.leadId, 'lead'), s);
    const result = yield pageRows(salesAuth_1.salesDb.from(T.qualification).select('*', { count: 'exact' })
        .eq('lead_id', lead.id).order('revision', { ascending: false }), paging(req, 30));
    const users = yield employees(result.items.map(r => r.actor_user_id));
    yield recheck(req, lead, s);
    return res.json(Object.assign(Object.assign({}, result), { users }));
})));
router.get('/:leadId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), lead = yield assigned(req, id(req.params.leadId, 'lead'), s);
    const [contacts, qualification, activities, followups, legacy_snapshot] = yield Promise.all([
        prospectContacts(lead),
        single(salesAuth_1.salesDb.from(T.currentQualification).select('*').eq('lead_id', lead.id)),
        activityPage(lead.id, { page: 1, page_size: 30, start: 0 }),
        followupPage(lead.id, { page: 1, page_size: 30, start: 0 }),
        single(salesAuth_1.salesDb.from('sales_commercial_legacy_prospect_snapshots').select('source_worksheet,source_filename,source_record,snapshot_on,imported_at,milestone_rank,imported_status,contact_action,callback_on,review_on,legacy_values,raw_cells,reviewer_note').eq('lead_id', lead.id)),
    ]);
    const users = yield employees([lead.assigned_bdr_id, qualification === null || qualification === void 0 ? void 0 : qualification.actor_user_id, ...activities.items.reduce((ids, r) => ids.concat(r.bdr_user_id, r.last_edited_by), []), ...followups.items.map(r => r.actor_user_id)]);
    const current = yield recheck(req, lead, s);
    return res.json({ prospect: current, contacts, qualification, activities, followups, users, legacy_snapshot, can_edit: writable(req, current) });
})));
// RPCs accept the authenticated employee, current assignment, and strict
// payloads. Manager read access never implies permission to write for a BDR.
const activityFields = ['assignment_id', 'expected_revision', 'channel', 'disposition_id', 'contact_id', 'notes', 'next_call_on'];
function activityWrite(req, correction) {
    return __awaiter(this, void 0, void 0, function* () {
        const b = input(req.body, correction ? [...activityFields, 'change_reason'] : [...activityFields, 'activity_id']);
        const lead = id(req.params.leadId, 'lead'), assignment = id(b.assignment_id, 'assignment');
        const activity = correction ? id(req.params.activityId, 'activity') : id(b.activity_id, 'activity');
        const revision = int(b.expected_revision, correction ? 1 : 0, correction ? 2147483646 : 0, 'activity revision');
        const args = { p_lead: lead, p_actor: actor(req), p_assignment: assignment, p_activity: activity,
            p_expected_revision: revision, p_channel: oneOf(b.channel, channels, 'activity type'),
            p_disposition: id(b.disposition_id, 'disposition'), p_contact: optionalId(b, 'contact_id'),
            p_notes: str(b, 'notes', 10000), p_next_call_on: date(b.next_call_on),
            p_change_reason: correction ? str(b, 'change_reason', 2000, true) : '' };
        yield ownAssignment(req, lead, assignment);
        return rpc('sales_commercial_log_prospect_activity', args);
    });
}
router.post('/:leadId/activities', requireWorker, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.status(201).json(yield activityWrite(req, false)); })));
router.patch('/:leadId/activities/:activityId', requireWorker, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield activityWrite(req, true)); })));
router.post('/:leadId/contacts', requireWorker, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['assignment_id', 'name', 'job_title', 'email', 'direct_phone', 'phone_extension', 'mobile_phone']);
    const lead = id(req.params.leadId, 'lead'), assignment = id(b.assignment_id, 'assignment');
    const email = str(b, 'email', 320);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        throw new ProspectError(400, 'Enter a valid email address.');
    const args = { p_lead: lead, p_actor: actor(req), p_assignment: assignment, p_name: str(b, 'name', 200, true),
        p_title: str(b, 'job_title', 200), p_email: email, p_phone: str(b, 'direct_phone', 80),
        p_extension: str(b, 'phone_extension', 30), p_mobile: str(b, 'mobile_phone', 80) };
    yield ownAssignment(req, lead, assignment);
    return res.status(201).json(yield rpc('sales_commercial_create_prospect_contact', args));
})));
function materials(value) {
    if (!Array.isArray(value) || value.length > 50)
        throw new ProspectError(400, 'Provide up to 50 material rows.');
    return value.map(raw => {
        const b = input(raw, ['direction', 'material', 'grade_id', 'load_frequency', 'average_load_lbs', 'monthly_lbs', 'notes']);
        const v = { direction: oneOf(b.direction, ['supplier', 'customer'], 'material direction') };
        for (const k of ['material', 'load_frequency', 'notes'])
            if (has(b, k))
                v[k] = b[k] === null ? null : str(b, k, 2000);
        if (has(b, 'grade_id'))
            v.grade_id = optionalId(b, 'grade_id');
        for (const k of ['average_load_lbs', 'monthly_lbs'])
            if (has(b, k)) {
                const n = b[k];
                if (n !== null && (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1000000000))
                    throw new ProspectError(400, 'Material weights must be valid nonnegative pounds.');
                v[k] = n;
            }
        return v;
    });
}
router.put('/:leadId/qualification', requireWorker, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['assignment_id', 'expected_revision', 'decision_maker_id', 'materials', 'notes']);
    const lead = id(req.params.leadId, 'lead'), assignment = id(b.assignment_id, 'assignment');
    const rows = materials(b.materials);
    if (Buffer.byteLength(JSON.stringify(rows), 'utf8') > 95000)
        throw new ProspectError(400, 'Material details are too long.');
    const args = { p_lead: lead, p_actor: actor(req), p_assignment: assignment,
        p_expected_revision: int(b.expected_revision, 0, 2147483646, 'qualification revision'),
        p_decision_maker: optionalId(b, 'decision_maker_id'), p_materials: rows, p_notes: str(b, 'notes', 10000) };
    yield ownAssignment(req, lead, assignment);
    return res.json(yield rpc('sales_commercial_save_prospect_qualification', args));
})));
router.post('/:leadId/followups', requireWorker, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['assignment_id', 'request_id', 'next_call_on', 'reason']);
    const lead = id(req.params.leadId, 'lead'), assignment = id(b.assignment_id, 'assignment');
    const args = { p_lead: lead, p_actor: actor(req), p_assignment: assignment, p_request: id(b.request_id, 'request'),
        p_next_call_on: date(b.next_call_on, true), p_reason: str(b, 'reason', 2000, true) };
    yield ownAssignment(req, lead, assignment);
    return res.status(201).json(yield rpc('sales_commercial_schedule_prospect', args));
})));
router.use((_req, res) => res.status(404).json({ message: 'Prospecting API route not found.' }));
exports.default = router;
