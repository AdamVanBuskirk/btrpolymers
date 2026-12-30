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
const router = (0, express_1.Router)();
const T = { tiers: 'sales_commercial_handoff_tiers', projects: 'sales_commercial_prospect_projects',
    links: 'sales_commercial_lead_projects', queue: 'sales_commercial_prospect_queue',
    directory: 'sales_commercial_handoff_directory', leads: 'sales_commercial_leads',
    events: 'sales_commercial_handoff_events', activities: 'sales_commercial_prospect_activity_current' };
class HandoffError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
        Object.setPrototypeOf(this, HandoffError.prototype);
    }
}
const routingMessages = ['Existing account owner is unavailable', 'Assigned project is archived', 'Project AE is unavailable', 'No active AE is available'];
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            yield fn(req, res);
        }
        catch (e) {
            if (e instanceof HandoffError)
                return res.status(e.status).json({ message: e.message });
            const err = e, code = err === null || err === void 0 ? void 0 : err.code;
            if (code === 'P0001' && routingMessages.indexOf((err === null || err === void 0 ? void 0 : err.message) || '') !== -1)
                return res.status(409).json({ message: err.message + '. Contact leadership to resolve routing; the lead remains assigned to its BDR.' });
            if (code === '42501')
                return res.status(403).json({ message: 'Handoff action not permitted.' });
            if (code === 'P0002')
                return res.status(404).json({ message: 'Handoff record not found.' });
            if (code === '40001' || code === '40P01' || code === '55P03')
                return res.status(409).json({ message: 'The record changed or is busy. Refresh before trying again.' });
            if (code === '23505')
                return res.status(409).json({ message: 'This handoff or configuration already exists.' });
            if (['23503', '23514', '23502', '22P02', '22001'].indexOf(code || '') !== -1)
                return res.status(400).json({ message: 'Invalid handoff data, missing exception reason or unavailable assignment. Refresh and check your entries.' });
            console.error('Handoff API error', code || 'unknown');
            return res.status(500).json({ message: 'Unable to process handoff request.' });
        }
    });
}
function actor(req) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
        throw new HandoffError(403, 'Active sales login required.');
    return req.salesUser.id;
}
function uuid(v, label) {
    if (typeof v !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))
        throw new HandoffError(400, 'Invalid ' + label + ' ID.');
    return v.toLowerCase();
}
function optionalId(v, label) { return v === null ? null : uuid(v, label); }
function input(v, keys) {
    if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new HandoffError(400, 'A JSON object is required.');
    const b = v;
    if (Object.keys(b).some(k => keys.indexOf(k) === -1))
        throw new HandoffError(400, 'Unsupported request field.');
    return b;
}
function str(v, max, label, required = false) {
    if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
        throw new HandoffError(400, 'Invalid ' + label + '.');
    return v.trim();
}
function bool(v, label) { if (typeof v !== 'boolean')
    throw new HandoffError(400, 'Invalid ' + label + '.'); return v; }
function int(v, min, max, label) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
        throw new HandoffError(400, 'Invalid ' + label + '.');
    return v;
}
function choice(v, allowed, label) {
    if (typeof v !== 'string' || allowed.indexOf(v) === -1)
        throw new HandoffError(400, 'Invalid ' + label + '.');
    return v;
}
function queryString(v, max) { return v === undefined ? '' : str(v, max, 'query'); }
function queryInt(v, fallback, max) { if (v === undefined)
    return fallback; if (typeof v !== 'string' || !/^\d+$/.test(v))
    throw new HandoffError(400, 'Invalid page.'); return int(Number(v), 1, max, 'page'); }
function paging(req) { const page = queryInt(req.query.page, 1, 100000), page_size = queryInt(req.query.page_size, 30, 100); return { page, page_size, start: (page - 1) * page_size }; }
function list(factory) {
    return __awaiter(this, void 0, void 0, function* () {
        const out = [];
        for (let start = 0;; start += 500) {
            const { data, error } = yield factory().range(start, start + 499);
            if (error)
                throw error;
            out.push(...(data || []));
            if ((data || []).length < 500)
                return out;
        }
    });
}
function one(q) {
    return __awaiter(this, void 0, void 0, function* () { const { data, error } = yield q.maybeSingle(); if (error)
        throw error; return data || null; });
}
function page(q, p) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error, count } = yield q.range(p.start, p.start + p.page_size - 1);
        if (error)
            throw error;
        return { items: data || [], total: count || 0, page: p.page, page_size: p.page_size };
    });
}
function rpc(name, args) {
    return __awaiter(this, void 0, void 0, function* () { const { data, error } = yield salesAuth_1.salesDb.rpc(name, args); if (error)
        throw error; return data; });
}
function save(table, values, id) {
    return __awaiter(this, void 0, void 0, function* () {
        const row = yield one((id ? salesAuth_1.salesDb.from(table).update(values).eq('id', id) : salesAuth_1.salesDb.from(table).insert(values)).select('*'));
        if (!row)
            throw new HandoffError(404, 'Configuration record not found.');
        return row;
    });
}
function activeAEs() {
    return __awaiter(this, void 0, void 0, function* () {
        const [users, roles] = yield Promise.all([
            list(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name').eq('is_active', true).order('id')),
            list(() => salesAuth_1.salesDb.from('sales_commercial_user_roles').select('user_id').eq('role_code', 'ae').eq('is_active', true).order('user_id'))
        ]);
        const ids = new Set(roles.map(r => r.user_id));
        return users.filter(u => ids.has(u.id));
    });
}
function requireAE(user) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!(yield activeAEs()).some(u => u.id === user))
            throw new HandoffError(400, 'Select an active AE.');
    });
}
const canManage = (req) => { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs) === true; };
const canBDR = (req) => { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_work_prospects) === true; };
const canTargets = (req) => { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_view_targets) === true; };
const canTeam = (req) => { var _a; return ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_view_prospect_team) === true; };
function scope(req) {
    actor(req);
    const s = choice(req.query.scope || (canTargets(req) ? (canManage(req) ? 'team' : 'inbox') : 'sent'), ['sent', 'inbox', 'team'], 'scope');
    if ((s === 'sent' && !canBDR(req)) || (s === 'inbox' && !canTargets(req)) || (s === 'team' && !canTeam(req)))
        throw new HandoffError(403, 'Handoff workspace access required.');
    return s;
}
function scoped(req, q, s) {
    return s === 'sent' ? q.eq('bdr_user_id', actor(req)) : s === 'inbox' ? q.eq('owner_user_id', actor(req)) : q;
}
function getScoped(req, id, s) {
    return __awaiter(this, void 0, void 0, function* () {
        const row = yield one(scoped(req, salesAuth_1.salesDb.from(T.directory).select('*').eq('id', id), s));
        if (!row)
            throw new HandoffError(404, 'Handoff not found in this workspace.');
        return row;
    });
}
function projectFor(lead) {
    return __awaiter(this, void 0, void 0, function* () {
        const link = yield one(salesAuth_1.salesDb.from(T.links).select('project_id').eq('lead_id', lead));
        return link ? one(salesAuth_1.salesDb.from(T.projects).select('id,name,description,route_mode,requesting_ae_id,is_active').eq('id', link.project_id)) : null;
    });
}
function tiers(active) {
    return __awaiter(this, void 0, void 0, function* () {
        return list(() => { let q = salesAuth_1.salesDb.from(T.tiers).select('*'); if (active)
            q = q.eq('is_active', true); return q.order('sort_order').order('id'); });
    });
}
const safeList = 'id,lead_id,company_name,facility_name,city,state_region,bdr_name,owner_name,owner_user_id,bdr_user_id,tier_name,project_name,route_reason,qualification_complete,warm_transfer,appointment_set,status,created_at,target_id,owner_eligible';
// Admin quality tier catalog.
router.get('/config/tiers', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield tiers(false)); })));
function tierValues(v) {
    const b = input(v, ['name', 'description', 'sort_order', 'is_active']);
    return { name: str(b.name, 100, 'tier name', true), description: str(b.description, 2000, 'description'),
        sort_order: int(b.sort_order, 0, 100000, 'sort order'), is_active: bool(b.is_active, 'active') };
}
router.post('/config/tiers', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.status(201).json(yield save(T.tiers, tierValues(req.body))); })));
router.patch('/config/tiers/:id', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield save(T.tiers, tierValues(req.body), uuid(req.params.id, 'tier'))); })));
// Leadership / Demand Generation project administration. Routing
// projects must specify an active AE or use the independent tier rotation.
router.get('/projects', salesCommercialAccess_1.requireLeadManager, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [projects, aes] = yield Promise.all([list(() => salesAuth_1.salesDb.from(T.projects).select('*').order('name').order('id')), activeAEs()]);
    return res.json({ projects, aes });
})));
function projectValues(v) {
    return __awaiter(this, void 0, void 0, function* () {
        const b = input(v, ['name', 'description', 'route_mode', 'requesting_ae_id', 'is_active']);
        const route_mode = choice(b.route_mode, ['requesting_ae', 'round_robin'], 'routing mode');
        const requesting_ae_id = optionalId(b.requesting_ae_id, 'AE'), is_active = bool(b.is_active, 'active');
        if ((route_mode === 'requesting_ae') !== !!requesting_ae_id)
            throw new HandoffError(400, 'Select an AE only for requester routing.');
        if (requesting_ae_id && is_active)
            yield requireAE(requesting_ae_id);
        return { name: str(b.name, 150, 'project name', true), description: str(b.description, 2000, 'description'), route_mode, requesting_ae_id, is_active };
    });
}
router.post('/projects', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.status(201).json(yield save(T.projects, Object.assign(Object.assign({}, yield projectValues(req.body)), { created_by: actor(req) }))); })));
router.patch('/projects/:id', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield save(T.projects, yield projectValues(req.body), uuid(req.params.id, 'project'))); })));
router.get('/lead-project/:leadId', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const leadId = uuid(req.params.leadId, 'lead');
    const lead = yield one(salesAuth_1.salesDb.from(T.leads).select('id,status,version').eq('id', leadId));
    if (!lead)
        throw new HandoffError(404, 'Lead not found.');
    const [project, projects] = yield Promise.all([projectFor(leadId), list(() => salesAuth_1.salesDb.from(T.projects).select('id,name,description,route_mode,is_active').eq('is_active', true).order('name').order('id'))]);
    return res.json({ project, projects });
})));
router.put('/lead-project/:leadId', salesCommercialAccess_1.requireLeadManager, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['version', 'project_id']);
    return res.json(yield rpc('sales_commercial_set_lead_project', { p_lead: uuid(req.params.leadId, 'lead'), p_actor: actor(req),
        p_version: int(b.version, 1, 2147483646, 'version'), p_project: optionalId(b.project_id, 'project') }));
})));
// The BDR cannot select an AE or project on the submission form.
router.get('/intake/:leadId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    if (!canBDR(req))
        throw new HandoffError(403, 'BDR access required.');
    const id = uuid(req.params.leadId, 'lead'), user = actor(req);
    const load = () => one(salesAuth_1.salesDb.from(T.queue).select('id,assignment_id,version,qualification_revision').eq('id', id).eq('assigned_bdr_id', user));
    const row = yield load();
    if (!row)
        throw new HandoffError(404, 'Prospect not assigned to you.');
    const [quality, project] = yield Promise.all([tiers(true), projectFor(id)]);
    const current = yield load();
    if (!current || current.assignment_id !== row.assignment_id || current.version !== row.version || current.qualification_revision !== row.qualification_revision)
        throw new HandoffError(409, 'Prospect changed. Refresh before transferring.');
    return res.json({ tiers: quality, project });
})));
router.post('/submit/:leadId', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    if (!canBDR(req))
        throw new HandoffError(403, 'BDR access required.');
    const b = input(req.body, ['request_id', 'assignment_id', 'lead_version', 'qualification_revision', 'tier_id', 'warm_transfer', 'appointment_set', 'appointment_details', 'notes', 'exception_reason']);
    const appointment = bool(b.appointment_set, 'appointment'), details = str(b.appointment_details, 1000, 'appointment details', appointment);
    if (!appointment && details)
        throw new HandoffError(400, 'Appointment details require an appointment.');
    const warm = bool(b.warm_transfer, 'warm transfer');
    const exception = str(b.exception_reason, 2000, 'exception reason', !appointment && !warm);
    const result = yield rpc('sales_commercial_submit_handoff', {
        p_request: uuid(b.request_id, 'request'), p_lead: uuid(req.params.leadId, 'lead'), p_actor: actor(req), p_assignment: uuid(b.assignment_id, 'assignment'),
        p_lead_version: int(b.lead_version, 1, 2147483646, 'lead version'), p_qualification_revision: int(b.qualification_revision, 0, 2147483646, 'qualification revision'),
        p_tier: uuid(b.tier_id, 'quality tier'), p_warm: warm, p_appointment: appointment, p_appointment_details: details, p_notes: str(b.notes, 10000, 'notes'), p_exception: exception
    });
    return res.status(201).json({ id: result.id, route_reason: result.route_reason, owner_user_id: result.owner_user_id });
})));
router.get('/queue', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), p = paging(req), status = choice(req.query.status || 'all', ['all', 'pending', 'target', 'closed'], 'status');
    const q = queryString(req.query.q, 200);
    let query = scoped(req, salesAuth_1.salesDb.from(T.directory).select(safeList, { count: 'exact' }), s);
    if (status !== 'all')
        query = query.eq('status', status);
    if (q)
        query = query.ilike('search_text', '%' + q.replace(/[\\%_]/g, '\\$&') + '%');
    return res.json(yield page(query.order('created_at', { ascending: false }).order('id'), p));
})));
router.get('/:id/activities', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), id = uuid(req.params.id, 'handoff'), record = yield getScoped(req, id, s);
    const result = yield page(salesAuth_1.salesDb.from(T.activities).select('id,channel,occurred_at,disposition_name,notes,revision,next_call_on').eq('lead_id', record.lead_id)
        .order('occurred_at', { ascending: false }).order('id'), paging(req));
    yield getScoped(req, id, s);
    return res.json(result);
})));
router.get('/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const s = scope(req), id = uuid(req.params.id, 'handoff'), record = yield getScoped(req, id, s);
    const [events, aes] = yield Promise.all([
        list(() => salesAuth_1.salesDb.from(T.events).select('*').eq('handoff_id', id).order('version', { ascending: false })),
        canManage(req) && s !== 'sent' && record.status === 'pending' ? activeAEs() : Promise.resolve([])
    ]);
    const current = yield getScoped(req, id, s);
    if (current.version !== record.version)
        throw new HandoffError(409, 'Handoff changed. Refresh.');
    // BDR sees their submitted details and status, not private AE notes.
    if (s === 'sent') {
        delete current.resolution_note;
    }
    return res.json({ handoff: current, events: s === 'sent' ? events.filter(e => e.event_type === 'routed') : events, aes,
        can_resolve: s !== 'sent' && canTargets(req) && current.status === 'pending' && current.owner_user_id === actor(req) && current.owner_eligible,
        can_reassign: s !== 'sent' && canManage(req) && current.status === 'pending' });
})));
router.post('/:id/action', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['version', 'action', 'note', 'recipient_id']);
    const action = choice(b.action, ['create_target', 'close', 'reassign'], 'action');
    if (action === 'reassign' ? !canManage(req) : !canTargets(req))
        throw new HandoffError(403, 'Action not permitted.');
    const recipient = optionalId(b.recipient_id, 'recipient');
    if ((action === 'reassign') !== !!recipient)
        throw new HandoffError(400, 'Select an AE only for reassignment.');
    const id = uuid(req.params.id, 'handoff');
    // Resolve permissions again transactionally in the database.
    const s = action === 'reassign' ? 'team' : 'inbox';
    yield getScoped(req, id, s);
    return res.json(yield rpc('sales_commercial_resolve_handoff', {
        p_id: id, p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_action: action,
        p_note: str(b.note, 2000, 'reason', action !== 'create_target'), p_recipient: recipient
    }));
})));
router.use((_req, res) => res.status(404).json({ message: 'Handoff API route not found.' }));
exports.default = router;
