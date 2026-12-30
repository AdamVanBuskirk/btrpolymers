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
const T = { directory: 'sales_commercial_opportunity_work_directory', options: 'sales_commercial_opportunity_options', cadences: 'sales_commercial_opportunity_cadences',
    events: 'sales_commercial_opportunity_events', requirements: 'sales_commercial_opportunity_requirements', revisions: 'sales_commercial_opportunity_revisions' };
class OpportunityError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
        Object.setPrototypeOf(this, OpportunityError.prototype);
    }
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            yield fn(req, res);
        }
        catch (e) {
            if (e instanceof OpportunityError)
                return res.status(e.status).json({ message: e.message });
            const err = e, code = err === null || err === void 0 ? void 0 : err.code;
            if (code === '42501')
                return res.status(403).json({ message: 'Opportunity action not permitted for this owner.' });
            if (code === 'P0002')
                return res.status(404).json({ message: 'Opportunity record not found.' });
            if (code === '40001' || code === '40P01' || code === '55P03')
                return res.status(409).json({ message: 'The record changed or is busy. Refresh before trying again.' });
            if (code === '23505')
                return res.status(409).json({ message: 'A matching record exists. Refresh and try again.' });
            if (['23503', '23514', '23502', '22P02', '22001'].indexOf(code || '') !== -1) {
                const allowed = ['Lost opportunity is read-only', 'First completed load date and transaction reference required', 'Only won business can become ongoing',
                    'Only open opportunities can be lost; invalid review date', 'Choose an active loss reason', 'Resolve open requirements on removed materials first', 'Explain qualification exceptions',
                    'Choose an active material on this opportunity', 'Cannot reopen requirement', 'Requirement already resolved', 'Only open opportunity estimates are editable', 'Invalid requirement type, title or date',
                    'Release material allocations before removing or changing the matched material', 'Monthly pounds cannot be lower than active material allocations', 'Release active material allocations before marking the opportunity lost'];
                return res.status(400).json({ message: allowed.indexOf((err === null || err === void 0 ? void 0 : err.message) || '') !== -1 ? err.message : 'Invalid opportunity input. Check the required information, current status and any open material requirements.' });
            }
            console.error('Opportunity API error', code || 'unknown');
            return res.status(500).json({ message: 'Unable to process opportunity request.' });
        }
    });
}
function actor(req) {
    var _a;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
        throw new OpportunityError(403, 'Active sales login required.');
    return req.salesUser.id;
}
function uuid(v, label) {
    if (typeof v !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))
        throw new OpportunityError(400, 'Invalid ' + label + ' ID.');
    return v.toLowerCase();
}
function optionalId(v, label) { return v === null ? null : uuid(v, label); }
function input(v, keys) {
    if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new OpportunityError(400, 'A JSON object is required.');
    const b = v;
    if (Object.keys(b).some(k => keys.indexOf(k) === -1))
        throw new OpportunityError(400, 'Unsupported request field.');
    return b;
}
function str(v, max, label, required = false) {
    if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
        throw new OpportunityError(400, 'Invalid ' + label + '.');
    return v.trim();
}
function bool(v, label) { if (typeof v !== 'boolean')
    throw new OpportunityError(400, 'Invalid ' + label + '.'); return v; }
function int(v, min, max, label) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
        throw new OpportunityError(400, 'Invalid ' + label + '.');
    return v;
}
function choice(v, allowed, label) {
    if (typeof v !== 'string' || allowed.indexOf(v) === -1)
        throw new OpportunityError(400, 'Invalid ' + label + '.');
    return v;
}
function queryString(v, max) { return v === undefined ? '' : str(v, max, 'query'); }
function queryInt(v, fallback, max) { if (v === undefined)
    return fallback; if (typeof v !== 'string' || !/^\d+$/.test(v))
    throw new OpportunityError(400, 'Invalid page.'); return int(Number(v), 1, max, 'page'); }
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
            throw new OpportunityError(404, 'Configuration record not found.');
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
    throw new OpportunityError(403, 'AE workspace access required.'); }
function scope(req) { var _a; permit(req); const s = choice(req.query.scope || 'mine', ['mine', 'team'], 'scope'); if (s === 'team' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
    throw new OpportunityError(403, 'Team access required.'); return s; }
function scoped(req, q) { return scope(req) === 'mine' ? q.eq('owner_user_id', actor(req)) : q; }
function record(req, table, id) {
    return __awaiter(this, void 0, void 0, function* () { const r = yield one(scoped(req, salesAuth_1.salesDb.from(table).select('*').eq('id', id))); if (!r)
        throw new OpportunityError(404, 'Record not found in this workspace.'); return r; });
}
const num = (v, min, max, label, nullable = true) => {
    if (v === null && nullable)
        return null;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
        throw new OpportunityError(400, 'Invalid ' + label + '.');
    return v;
};
const date = (v) => { if (v === null)
    return null; if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v)
    throw new OpportunityError(400, 'Invalid date.'); return v; };
function qualification(v) {
    const b = input(v, ['decision_maker_id', 'opportunity_type', 'probability', 'estimated_close_on', 'credit_terms', 'notes', 'materials']);
    if (!Array.isArray(b.materials) || b.materials.length > 50)
        throw new OpportunityError(400, 'Up to 50 materials are allowed.');
    const materials = b.materials.map(x => {
        const m = input(x, ['id', 'direction', 'material', 'grade_id', 'grade_name', 'packaging', 'quality', 'load_frequency', 'average_load_lbs', 'monthly_lbs', 'buy_price', 'sell_price', 'freight_per_lb', 'through_warehouse', 'warehouse_per_lb', 'needs_counterparty', 'notes']);
        const through = bool(m.through_warehouse, 'warehouse routing'), warehouse = num(m.warehouse_per_lb, 0, 100, 'warehouse rate', false);
        if (!through && warehouse !== 0)
            throw new OpportunityError(400, 'Direct shipping cannot have a warehouse charge.');
        return { id: uuid(m.id, 'material'), direction: choice(m.direction, ['supplier', 'customer'], 'direction'), material: str(m.material, 2000, 'material'),
            grade_id: optionalId(m.grade_id, 'grade'), packaging: str(m.packaging, 2000, 'packaging'), quality: str(m.quality, 2000, 'quality'), load_frequency: str(m.load_frequency, 2000, 'frequency'),
            average_load_lbs: num(m.average_load_lbs, 0, 1e9, 'load weight'), monthly_lbs: num(m.monthly_lbs, 0, 1e9, 'monthly pounds'),
            buy_price: num(m.buy_price, -100, 100, 'buy price'), sell_price: num(m.sell_price, -100, 100, 'sell price'), freight_per_lb: num(m.freight_per_lb, 0, 100, 'freight'),
            through_warehouse: through, warehouse_per_lb: warehouse, needs_counterparty: bool(m.needs_counterparty, 'counterparty'), notes: str(m.notes, 2000, 'material notes') };
    });
    if (new Set(materials.map(m => m.id)).size !== materials.length)
        throw new OpportunityError(400, 'Material rows must have unique IDs.');
    return { decision_maker_id: optionalId(b.decision_maker_id, 'contact'), opportunity_type: b.opportunity_type === null ? null : choice(b.opportunity_type, ['program', 'ongoing_spot', 'spot', 'spot_and_program'], 'opportunity type'),
        probability: num(b.probability, 0, 100, 'probability'), estimated_close_on: date(b.estimated_close_on), credit_terms: str(b.credit_terms, 2000, 'credit terms'), notes: str(b.notes, 10000, 'qualification notes'), materials };
}
function contact(v) { const b = input(v, ['name', 'job_title', 'email', 'direct_phone']); return { name: str(b.name, 200, 'name', true), job_title: str(b.job_title, 200, 'title'), email: str(b.email, 320, 'email'), direct_phone: str(b.direct_phone, 80, 'phone') }; }
const types = ['program', 'ongoing_spot', 'spot', 'spot_and_program'];
const optionKinds = ['activity', 'requirement', 'loss'];
function settings(active) {
    return __awaiter(this, void 0, void 0, function* () {
        const [cadences, options] = yield Promise.all([
            list(() => salesAuth_1.salesDb.from(T.cadences).select('*').order('opportunity_type')),
            list(() => { let q = salesAuth_1.salesDb.from(T.options).select('*'); if (active)
                q = q.eq('is_active', true); return q.order('sort_order').order('id'); })
        ]);
        return { cadences, options };
    });
}
router.get('/config', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield settings(false)); })));
router.patch('/config/cadence/:type', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const type = choice(req.params.type, types, 'opportunity type'), b = input(req.body, ['delay_days']);
    const r = yield one(salesAuth_1.salesDb.from(T.cadences).update({ delay_days: int(b.delay_days, 0, 365, 'delay') }).eq('opportunity_type', type).select('*'));
    if (!r)
        throw new OpportunityError(404, 'Cadence not found.');
    return res.json(r);
})));
function option(v, kind) {
    const b = input(v, ['name', 'classification', 'delay_days', 'sort_order', 'is_active', 'leadership_attention']);
    const classification = b.classification === null ? null : choice(b.classification, ['advance', 'continuation'], 'classification');
    const delay_days = b.delay_days === null ? null : int(b.delay_days, 0, 365, 'delay');
    if ((kind === 'activity') !== (classification !== null) || kind === 'loss' && delay_days !== null)
        throw new OpportunityError(400, 'Invalid classification or delay.');
    const leadership = b.leadership_attention === undefined ? undefined : bool(b.leadership_attention, 'leadership attention');
    if (kind !== 'requirement' && leadership)
        throw new OpportunityError(400, 'Only requirements can flag leadership attention.');
    return Object.assign({ name: str(b.name, 150, 'name', true), classification, delay_days, sort_order: int(b.sort_order, 0, 100000, 'sort order'), is_active: bool(b.is_active, 'active flag') }, (leadership === undefined ? {} : { leadership_attention: leadership }));
}
router.post('/config/options/:kind', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const kind = choice(req.params.kind, optionKinds, 'option type');
    return res.status(201).json(yield save(T.options, Object.assign({ kind }, option(req.body, kind))));
})));
router.patch('/config/options/:id', salesCommercialAccess_1.requireCommercialRoleAdmin, handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'option'), r = yield one(salesAuth_1.salesDb.from(T.options).select('id,kind').eq('id', id));
    if (!r)
        throw new OpportunityError(404, 'Option not found.');
    return res.json(yield save(T.options, option(req.body, choice(r.kind, optionKinds, 'kind')), id));
})));
router.get('/options', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    permit(req);
    const [cfg, aes] = yield Promise.all([settings(true), ((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs) ? activeAEs() : Promise.resolve([])]);
    return res.json(Object.assign(Object.assign({}, cfg), { aes }));
})));
function search(q, v) { const term = queryString(v, 200); return term ? q.ilike('search_text', '%' + term.replace(/[%_\\]/g, '\\$&') + '%') : q; }
router.get('/queue', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const p = paging(req), status = choice(req.query.status || 'open', ['all', 'open', 'won', 'ongoing', 'lost'], 'status'), due = choice(req.query.due || 'all', ['all', 'overdue', 'today', 'upcoming', 'review_due', 'none'], 'follow-up'), need = choice(req.query.need || 'all', ['all', 'counterparty', 'requirements', 'overdue_requirements', 'no_advance'], 'requirements');
    let q = scoped(req, salesAuth_1.salesDb.from(T.directory).select('id,account_id,company_id,company_name,facility_id,facility_name,city,state_region,industry,scope_active,owner_user_id,owner_name,status,origin,target_id,opportunity_type,probability,estimated_close_on,created_at,current_qualification,material_count,missing_counterparties,open_requirements,overdue_requirements,next_followup_on,last_activity_at,last_advance_at,review_on,due_bucket,first_load_on,won_at,lost_at,version', { count: 'exact' }));
    if (status !== 'all')
        q = q.eq('status', status);
    if (due !== 'all')
        q = q.eq('due_bucket', due);
    if (need === 'counterparty')
        q = q.gt('missing_counterparties', 0);
    if (need === 'requirements')
        q = q.gt('open_requirements', 0);
    if (need === 'overdue_requirements')
        q = q.gt('overdue_requirements', 0);
    if (need === 'no_advance')
        q = q.is('last_advance_at', null);
    q = search(q, req.query.q);
    return res.json(yield page(q.order('next_followup_on', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }).order('id'), p));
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
function checked(req, id) {
    return __awaiter(this, void 0, void 0, function* () { return record(req, T.directory, id); });
}
router.get('/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const id = uuid(req.params.id, 'opportunity'), r = yield checked(req, id), contacts = yield contactsFor(r);
    let legacy_snapshot = yield one(salesAuth_1.salesDb.from('sales_commercial_legacy_pipeline_snapshots').select('source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_at,reviewed_settings,legacy_values,raw_cells,bdr_evidence,reviewer_note').eq('opportunity_id', id));
    if (!legacy_snapshot && r.target_id)
        legacy_snapshot = yield one(salesAuth_1.salesDb.from('sales_commercial_legacy_pipeline_snapshots').select('source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_at,reviewed_settings,legacy_values,raw_cells,bdr_evidence,reviewer_note').eq('target_id', r.target_id));
    const fresh = yield checked(req, id);
    return res.json({ record: fresh, contacts, legacy_snapshot, can_edit: fresh.status !== 'lost' && fresh.scope_active && fresh.owner_user_id === actor(req),
        can_close: fresh.status === 'open' && fresh.owner_user_id === actor(req), can_reassign: fresh.status !== 'lost' && !!((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs) });
})));
function historyPage(req, res, table) {
    return __awaiter(this, void 0, void 0, function* () {
        const id = uuid(req.params.id, 'opportunity');
        yield checked(req, id);
        const result = yield page(salesAuth_1.salesDb.from(table).select('*', { count: 'exact' }).eq('opportunity_id', id).order('version', { ascending: false }), paging(req));
        const ids = Array.from(new Set(result.items.map((x) => x.actor_user_id)));
        if (ids.length) {
            const users = yield list(() => salesAuth_1.salesDb.from('sales_users').select('id,first_name,last_name').in('id', ids).order('id'));
            result.items = result.items.map((x) => { const u = users.find(v => v.id === x.actor_user_id); return Object.assign(Object.assign({}, x), { actor_name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : null }); });
        }
        yield checked(req, id);
        return res.json(result);
    });
}
router.get('/:id/history', handle((req, res) => historyPage(req, res, T.events)));
router.get('/:id/revisions', handle((req, res) => historyPage(req, res, T.revisions)));
router.get('/:id/requirements', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'opportunity');
    yield checked(req, id);
    const status = choice(req.query.status || 'all', ['all', 'open', 'complete', 'waived'], 'status');
    let q = salesAuth_1.salesDb.from(T.requirements).select('*', { count: 'exact' }).eq('opportunity_id', id);
    if (status !== 'all')
        q = q.eq('status', status);
    const result = yield page(q.order('due_on', { ascending: true, nullsFirst: false }).order('created_at').order('id'), paging(req));
    yield checked(req, id);
    return res.json(result);
})));
router.post('/:id/action', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    permit(req);
    const b = input(req.body, ['version', 'action', 'option_id', 'classification', 'channel', 'note', 'date', 'days', 'recipient_id', 'reference']);
    const action = choice(b.action, ['activity', 'followup', 'cadence', 'reassign', 'won', 'ongoing', 'lost'], 'action');
    if (action === 'reassign' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
        throw new OpportunityError(403, 'Leadership access required.');
    const option = optionalId(b.option_id, 'option'), classification = b.classification === null ? null : choice(b.classification, ['advance', 'continuation'], 'classification'), channel = b.channel === null ? null : choice(b.channel, ['outbound_call', 'inbound_call', 'email', 'meeting', 'other'], 'channel'), day = date(b.date), days = b.days === null ? null : int(b.days, 0, 365, 'cadence'), recipient = optionalId(b.recipient_id, 'AE'), reference = str(b.reference, 250, 'reference');
    if (action === 'activity' && (!option || !channel) || action === 'followup' && !day || action === 'won' && (!day || !reference) || action === 'lost' && !option || action === 'reassign' && !recipient)
        throw new OpportunityError(400, 'Complete the required action fields.');
    return res.json(yield rpc('sales_commercial_opportunity_action', { p_id: uuid(req.params.id, 'opportunity'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_action: action,
        p_option: option, p_class: classification, p_channel: channel, p_note: str(b.note, 2000, 'notes', true), p_date: day, p_days: days, p_recipient: recipient, p_reference: reference }));
})));
router.post('/:id/requirement', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'action', 'requirement_id', 'type_id', 'material_id', 'title', 'note', 'date']);
    const action = choice(b.action, ['create', 'update', 'complete', 'waive', 'reopen'], 'requirement action'), type = optionalId(b.type_id, 'requirement type');
    const edit = action === 'create' || action === 'update';
    if (edit && !type)
        throw new OpportunityError(400, 'Choose a requirement type.');
    return res.json(yield rpc('sales_commercial_opportunity_requirement', { p_id: uuid(req.params.id, 'opportunity'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'),
        p_action: action, p_req: uuid(b.requirement_id, 'requirement'), p_type: type, p_material: optionalId(b.material_id, 'material'),
        p_title: str(b.title, 250, 'title', edit), p_note: str(b.note, 2000, 'notes', !edit), p_date: date(b.date) }));
})));
router.put('/:id/qualification', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'data', 'exception', 'note']);
    return res.json(yield rpc('sales_commercial_save_opportunity', { p_id: uuid(req.params.id, 'opportunity'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'),
        p_data: qualification(b.data), p_exception: str(b.exception, 2000, 'exception'), p_note: str(b.note, 2000, 'change notes', true) }));
})));
router.post('/:id/contact', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    permit(req);
    const b = input(req.body, ['version', 'contact']);
    return res.status(201).json(yield rpc('sales_commercial_opportunity_contact', { p_id: uuid(req.params.id, 'opportunity'), p_actor: actor(req), p_version: int(b.version, 1, 2147483646, 'version'), p_contact: contact(b.contact) }));
})));
exports.default = router;
