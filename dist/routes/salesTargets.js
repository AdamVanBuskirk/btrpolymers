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
const T = { directory: 'sales_commercial_target_directory', opportunities: 'sales_commercial_opportunity_directory',
    settings: 'sales_commercial_target_settings', outcomes: 'sales_commercial_target_outcomes', events: 'sales_commercial_target_events',
    revisions: 'sales_commercial_target_qualifications', scopes: 'sales_commercial_lead_scope_directory' };
class TargetError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
        Object.setPrototypeOf(this, TargetError.prototype);
    }
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            yield fn(req, res);
        }
        catch (e) {
            if (e instanceof TargetError)
                return res.status(e.status).json({ message: e.message });
            const err = e, code = err === null || err === void 0 ? void 0 : err.code;
            if (code === '42501')
                return res.status(403).json({ message: 'Target action not permitted for this owner.' });
            if (code === 'P0002')
                return res.status(404).json({ message: 'Target record not found.' });
            if (code === '40001' || code === '40P01' || code === '55P03')
                return res.status(409).json({ message: 'The record changed or is busy. Refresh before trying again.' });
            if (code === '23505')
                return res.status(409).json({ message: 'A matching company, contact or active pipeline record already exists.' });
            if (['23503', '23514', '23502', '22P02', '22001'].indexOf(code || '') !== -1)
                return res.status(400).json({ message: 'Invalid target data or ownership, or a qualification exception is required. Check your entries.' });
            console.error('Target API error', code || 'unknown');
            return res.status(500).json({ message: 'Unable to process target request.' });
        }
    });
}
function actor(req) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
        throw new TargetError(403, 'Active sales login required.');
    return req.salesUser.id;
}
function uuid(v, label) {
    if (typeof v !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))
        throw new TargetError(400, 'Invalid ' + label + ' ID.');
    return v.toLowerCase();
}
function optionalId(v, label) { return v === null ? null : uuid(v, label); }
function input(v, keys) {
    if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new TargetError(400, 'A JSON object is required.');
    const b = v;
    if (Object.keys(b).some(k => keys.indexOf(k) === -1))
        throw new TargetError(400, 'Unsupported request field.');
    return b;
}
function str(v, max, label, required = false) {
    if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
        throw new TargetError(400, 'Invalid ' + label + '.');
    return v.trim();
}
function bool(v, label) { if (typeof v !== 'boolean')
    throw new TargetError(400, 'Invalid ' + label + '.'); return v; }
function int(v, min, max, label) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
        throw new TargetError(400, 'Invalid ' + label + '.');
    return v;
}
function choice(v, allowed, label) {
    if (typeof v !== 'string' || allowed.indexOf(v) === -1)
        throw new TargetError(400, 'Invalid ' + label + '.');
    return v;
}
function queryString(v, max) { return v === undefined ? '' : str(v, max, 'query'); }
function queryInt(v, fallback, max) { if (v === undefined)
    return fallback; if (typeof v !== 'string' || !/^\d+$/.test(v))
    throw new TargetError(400, 'Invalid page.'); return int(Number(v), 1, max, 'page'); }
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
            throw new TargetError(404, 'Configuration record not found.');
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
function permit(req) { var _a; actor(req); if (!((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_view_targets))
    throw new TargetError(403, 'AE workspace access required.'); }
function scope(req) { var _a; permit(req); const s = choice(req.query.scope || 'mine', ['mine', 'team'], 'scope'); if (s === 'team' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
    throw new TargetError(403, 'Team access required.'); return s; }
function scoped(req, q) { return scope(req) === 'mine' ? q.eq('owner_user_id', actor(req)) : q; }
function record(req, table, id) {
    return __awaiter(this, void 0, void 0, function* () { const r = yield one(scoped(req, salesAuth_1.salesDb.from(table).select('*').eq('id', id))); if (!r)
        throw new TargetError(404, 'Record not found in this workspace.'); return r; });
}
const num = (v, min, max, label, nullable = true) => {
    if (v === null && nullable)
        return null;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
        throw new TargetError(400, 'Invalid ' + label + '.');
    return v;
};
const date = (v) => { if (v === null)
    return null; if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v)
    throw new TargetError(400, 'Invalid date.'); return v; };
function qualification(v) {
    const b = input(v, ['decision_maker_id', 'opportunity_type', 'probability', 'estimated_close_on', 'credit_terms', 'notes', 'materials']);
    if (!Array.isArray(b.materials) || b.materials.length > 50)
        throw new TargetError(400, 'Up to 50 materials are allowed.');
    const materials = b.materials.map(x => {
        const m = input(x, ['id', 'direction', 'material', 'grade_id', 'grade_name', 'packaging', 'quality', 'load_frequency', 'average_load_lbs', 'monthly_lbs', 'buy_price', 'sell_price', 'freight_per_lb', 'through_warehouse', 'warehouse_per_lb', 'needs_counterparty', 'notes']);
        const through = bool(m.through_warehouse, 'warehouse routing'), warehouse = num(m.warehouse_per_lb, 0, 100, 'warehouse rate', false);
        if (!through && warehouse !== 0)
            throw new TargetError(400, 'Direct shipping cannot have a warehouse charge.');
        return { id: uuid(m.id, 'material'), direction: choice(m.direction, ['supplier', 'customer'], 'direction'), material: str(m.material, 2000, 'material'),
            grade_id: optionalId(m.grade_id, 'grade'), packaging: str(m.packaging, 2000, 'packaging'), quality: str(m.quality, 2000, 'quality'), load_frequency: str(m.load_frequency, 2000, 'frequency'),
            average_load_lbs: num(m.average_load_lbs, 0, 1e9, 'load weight'), monthly_lbs: num(m.monthly_lbs, 0, 1e9, 'monthly pounds'),
            buy_price: num(m.buy_price, -100, 100, 'buy price'), sell_price: num(m.sell_price, -100, 100, 'sell price'), freight_per_lb: num(m.freight_per_lb, 0, 100, 'freight'),
            through_warehouse: through, warehouse_per_lb: warehouse, needs_counterparty: bool(m.needs_counterparty, 'counterparty'), notes: str(m.notes, 2000, 'material notes') };
    });
    if (new Set(materials.map(m => m.id)).size !== materials.length)
        throw new TargetError(400, 'Material rows must have unique IDs.');
    return { decision_maker_id: optionalId(b.decision_maker_id, 'contact'), opportunity_type: b.opportunity_type === null ? null : choice(b.opportunity_type, ['program', 'ongoing_spot', 'spot', 'spot_and_program'], 'opportunity type'),
        probability: num(b.probability, 0, 100, 'probability'), estimated_close_on: date(b.estimated_close_on), credit_terms: str(b.credit_terms, 2000, 'credit terms'), notes: str(b.notes, 10000, 'qualification notes'), materials };
}
function contact(v) { const b = input(v, ['name', 'job_title', 'email', 'direct_phone']); return { name: str(b.name, 200, 'name', true), job_title: str(b.job_title, 200, 'title'), email: str(b.email, 320, 'email'), direct_phone: str(b.direct_phone, 80, 'phone') }; }
function intakeScope(v) {
    const b = input(v, ['company_id', 'facility_id', 'company_name', 'industry', 'main_phone', 'facility_name', 'city', 'state_region']);
    return { company_id: optionalId(b.company_id, 'company'), facility_id: optionalId(b.facility_id, 'facility'), company_name: str(b.company_name, 200, 'company'), industry: b.industry === null ? null : str(b.industry, 150, 'industry'), main_phone: str(b.main_phone, 80, 'phone'), facility_name: str(b.facility_name, 200, 'facility'), city: str(b.city, 150, 'city'), state_region: str(b.state_region, 100, 'state') };
}
function config(active) {
    return __awaiter(this, void 0, void 0, function* () {
        const [settings, outcomes] = yield Promise.all([one(salesAuth_1.salesDb.from(T.settings).select('*').eq('id', true)),
            list(() => { let q = salesAuth_1.salesDb.from(T.outcomes).select('*'); if (active)
                q = q.eq('is_active', true); return q.order('sort_order').order('id'); })]);
        if (!settings)
            throw new TargetError(500, 'Target settings missing. Apply migration 027.');
        return { settings, outcomes };
    });
}
router.get('/config', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield config(false)); })));
router.patch('/config', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = input(req.body, ['initial_days', 'target_spread', 'warehouse_rate']);
    const r = yield one(salesAuth_1.salesDb.from(T.settings).update({ initial_days: int(b.initial_days, 0, 365, 'initial days'), target_spread: num(b.target_spread, 0, 100, 'spread', false), warehouse_rate: num(b.warehouse_rate, 0, 100, 'warehouse charge', false) }).eq('id', true).select('*'));
    return res.json(r);
})));
function outcome(v, create) { const b = input(v, create ? ['kind', 'name', 'delay_days', 'sort_order', 'is_active'] : ['name', 'delay_days', 'sort_order', 'is_active']); return Object.assign(Object.assign({}, (create ? { kind: choice(b.kind, ['activity', 'close'], 'kind') } : {})), { name: str(b.name, 150, 'name', true), delay_days: int(b.delay_days, 0, 365, 'delay'), sort_order: int(b.sort_order, 0, 100000, 'sort order'), is_active: bool(b.is_active, 'active') }); }
router.post('/config/outcomes', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.status(201).json(yield save(T.outcomes, outcome(req.body, true))); })));
router.patch('/config/outcomes/:id', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield save(T.outcomes, outcome(req.body, false), uuid(req.params.id, 'outcome'))); })));
router.get('/options', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    permit(req);
    const [cfg, families, grades, industries, aes] = yield Promise.all([config(true),
        list(() => salesAuth_1.salesDb.from('sales_material_families').select('id,name').order('name').order('id')),
        list(() => salesAuth_1.salesDb.from('sales_material_grades').select('id,family_id,name,is_active').order('name').order('id')),
        list(() => salesAuth_1.salesDb.from('sales_commercial_industries').select('name').eq('is_active', true).order('name')),
        ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs) ? activeAEs() : Promise.resolve([])]);
    return res.json(Object.assign(Object.assign({}, cfg), { grades: grades.map(g => { var _a; return (Object.assign(Object.assign({}, g), { label: [(_a = families.find(f => f.id === g.family_id)) === null || _a === void 0 ? void 0 : _a.name, g.name].filter(Boolean).join(' / ') })); }), industries: industries.map(i => i.name), aes }));
})));
function search(q, value) { const term = queryString(value, 200); return term ? q.ilike('search_text', '%' + term.replace(/[%_\\]/g, '\\$&') + '%') : q; }
router.get('/scopes', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const term = queryString(req.query.q, 200);
    if (term.length < 2)
        return res.json([]);
    const q = search(salesAuth_1.salesDb.from(T.scopes).select('company_id,company_name,facility_id,facility_name,city,state_region,account_id,lead_status,industry').eq('scope_active', true), term).order('company_name').order('scope_key');
    const { data, error } = yield q.range(0, 39);
    if (error)
        throw error;
    return res.json(data || []);
})));
router.post('/direct', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['request_id', 'kind', 'scope', 'data', 'exception', 'contact']);
    return res.status(201).json(yield rpc('sales_commercial_direct_target', { p_request: uuid(b.request_id, 'request'), p_actor: actor(req),
        p_kind: choice(b.kind, ['target', 'opportunity'], 'kind'), p_scope: intakeScope(b.scope), p_data: qualification(b.data), p_exception: str(b.exception, 2000, 'exception'), p_contact: b.contact === null ? null : contact(b.contact) }));
})));
const fields = 'id,account_id,company_id,company_name,facility_id,facility_name,city,state_region,industry,owner_user_id,owner_name,status,created_at,material_count,scope_active';
router.get('/queue', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const p = paging(req), status = choice(req.query.status || 'open', ['all', 'open', 'qualified', 'closed'], 'status'), due = choice(req.query.due || 'all', ['all', 'overdue', 'today', 'upcoming', 'review_due', 'none'], 'due');
    let q = scoped(req, salesAuth_1.salesDb.from(T.directory).select(fields + ',origin,tier_name,next_followup_on,due_bucket,review_on,opportunity_id', { count: 'exact' }));
    if (status !== 'all')
        q = q.eq('status', status);
    if (due !== 'all')
        q = q.eq('due_bucket', due);
    q = search(q, req.query.q);
    return res.json(yield page(q.order('next_followup_on', { ascending: true, nullsFirst: false }).order('created_at').order('id'), p));
})));
router.get('/opportunities/queue', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const p = paging(req), status = choice(req.query.status || 'open', ['all', 'open', 'won', 'ongoing', 'lost'], 'status');
    let q = scoped(req, salesAuth_1.salesDb.from(T.opportunities).select(fields + ',origin,opportunity_type,probability,estimated_close_on,qualification_snapshot,target_id', { count: 'exact' }));
    if (status !== 'all')
        q = q.eq('status', status);
    q = search(q, req.query.q);
    return res.json(yield page(q.order('created_at', { ascending: false }).order('id'), p));
})));
function contactsFor(r) {
    return __awaiter(this, void 0, void 0, function* () {
        let ids = null;
        if (r.facility_id) {
            const links = yield list(() => salesAuth_1.salesDb.from('sales_commercial_contact_facilities').select('contact_id').eq('facility_id', r.facility_id).eq('is_active', true).order('contact_id'));
            ids = links.map(x => x.contact_id);
        }
        const cs = yield list(() => salesAuth_1.salesDb.from('sales_commercial_contacts').select('id,name,job_title,email,direct_phone,mobile_phone,phone_extension').eq('company_id', r.company_id).eq('is_active', true).order('name').order('id'));
        return ids === null ? cs : cs.filter(c => ids.indexOf(c.id) !== -1);
    });
}
router.get('/opportunities/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'opportunity'), r = yield record(req, T.opportunities, id);
    const contacts = (yield contactsFor(r)).filter(c => c.id === r.decision_maker_id);
    yield record(req, T.opportunities, id);
    return res.json({ record: r, contacts });
})));
router.get('/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const id = uuid(req.params.id, 'target'), r = yield record(req, T.directory, id);
    const contacts = yield contactsFor(r);
    const legacy_snapshot = yield one(salesAuth_1.salesDb.from('sales_commercial_legacy_pipeline_snapshots').select('source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_at,reviewed_settings,legacy_values,raw_cells,bdr_evidence,reviewer_note').eq('target_id', id));
    const fresh = yield record(req, T.directory, id);
    return res.json({ record: fresh, contacts, legacy_snapshot, can_edit: fresh.status === 'open' && fresh.scope_active && fresh.owner_user_id === actor(req), can_reassign: fresh.status === 'open' && !!((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs) });
})));
router.get('/:id/history', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'target');
    yield record(req, T.directory, id);
    const p = paging(req);
    const result = yield page(salesAuth_1.salesDb.from(T.events).select('*', { count: 'exact' }).eq('target_id', id).order('version', { ascending: false }), p);
    const ids = Array.from(new Set(result.items.map((x) => x.actor_user_id)));
    if (ids.length) {
        const users = yield list(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name').in('id', ids).order('id'));
        result.items = result.items.map((x) => { const u = users.find(v => v.id === x.actor_user_id); return Object.assign(Object.assign({}, x), { actor_name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : null }); });
    }
    yield record(req, T.directory, id);
    return res.json(result);
})));
router.get('/:id/revisions', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'target');
    yield record(req, T.directory, id);
    const result = yield page(salesAuth_1.salesDb.from(T.revisions).select('*', { count: 'exact' }).eq('target_id', id).order('revision', { ascending: false }), paging(req));
    const ids = Array.from(new Set(result.items.map((x) => x.actor_user_id)));
    if (ids.length) {
        const users = yield list(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name').in('id', ids).order('id'));
        result.items = result.items.map((x) => { const u = users.find(v => v.id === x.actor_user_id); return Object.assign(Object.assign({}, x), { actor_name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : null }); });
    }
    yield record(req, T.directory, id);
    return res.json(result);
})));
router.put('/:id/qualification', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'data']);
    return res.json(yield rpc('sales_commercial_save_target', { p_id: uuid(req.params.id, 'target'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_data: qualification(b.data) }));
})));
router.post('/:id/action', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    permit(req);
    const b = input(req.body, ['version', 'action', 'outcome_id', 'channel', 'note', 'date', 'recipient_id']);
    const action = choice(b.action, ['activity', 'callback', 'close', 'reassign'], 'action');
    if (action === 'reassign' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
        throw new TargetError(403, 'Manager access required.');
    return res.json(yield rpc('sales_commercial_target_action', { p_id: uuid(req.params.id, 'target'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_action: action,
        p_outcome: optionalId(b.outcome_id, 'outcome'), p_channel: b.channel === null ? null : choice(b.channel, ['outbound_call', 'inbound_call', 'email', 'meeting', 'other'], 'channel'),
        p_note: str(b.note, 2000, 'note', true), p_date: date(b.date), p_recipient: optionalId(b.recipient_id, 'AE') }));
})));
router.post('/:id/contact', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'contact']);
    return res.status(201).json(yield rpc('sales_commercial_create_target_contact', { p_id: uuid(req.params.id, 'target'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_contact: contact(b.contact) }));
})));
router.post('/:id/convert', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'request_id', 'exception']);
    return res.status(201).json(yield rpc('sales_commercial_convert_target', { p_id: uuid(req.params.id, 'target'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_request: uuid(b.request_id, 'request'), p_exception: str(b.exception, 2000, 'exception') }));
})));
exports.default = router;
