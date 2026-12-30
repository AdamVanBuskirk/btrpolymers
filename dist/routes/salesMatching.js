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
const router = (0, express_1.Router)();
const T = { streams: 'sales_commercial_matching_streams', allocations: 'sales_commercial_matching_allocations', history: 'sales_commercial_material_allocation_history', settings: 'sales_commercial_target_settings', rollup: 'sales_commercial_matching_rollup' };
class MatchingError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
        Object.setPrototypeOf(this, MatchingError.prototype);
    }
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            actor(req);
            yield fn(req, res);
        }
        catch (e) {
            if (e instanceof MatchingError)
                return res.status(e.status).json({ message: e.message });
            const err = e, code = err === null || err === void 0 ? void 0 : err.code;
            if (code === '42501')
                return res.status(403).json({ message: 'You must own one of the opportunities or have leadership access.' });
            if (code === 'P0002')
                return res.status(404).json({ message: 'Material or allocation not found.' });
            if (code === '40001' || code === '40P01' || code === '55P03')
                return res.status(409).json({ message: 'The allocation or opportunity changed. Refresh the matching board and try again.' });
            if (code === '23505')
                return res.status(409).json({ message: 'An active allocation already exists for these two materials.' });
            if (['23514', '23502', '23503', '22P02', '22001'].indexOf(code || '') !== -1) {
                const allowed = ['Allocation exceeds available supplier or customer pounds', 'Enter monthly pounds on both opportunities before matching', 'Explain material compatibility before matching different or unspecified grades',
                    'Choose materials on two different opportunities', 'Choose active supplier and customer materials', 'Released allocation is read-only', 'Invalid allocation quantity, status or economics'];
                return res.status(400).json({ message: allowed.indexOf((err === null || err === void 0 ? void 0 : err.message) || '') !== -1 ? err.message : 'Check allocation details and active account scope.' });
            }
            console.error('Matching API error', code || 'unknown');
            return res.status(500).json({ message: 'Unable to process material matching request.' });
        }
    });
}
function actor(req) {
    var _a, _b;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || !((_b = req.commercialAccess) === null || _b === void 0 ? void 0 : _b.can_view_targets))
        throw new MatchingError(403, 'AE or leadership access required.');
    return req.salesUser.id;
}
function uuid(v, label) { if (typeof v !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))
    throw new MatchingError(400, 'Invalid ' + label + ' ID.'); return v.toLowerCase(); }
function choice(v, options, label) {
    if (typeof v !== 'string' || options.indexOf(v) < 0)
        throw new MatchingError(400, 'Invalid ' + label + '.');
    return v;
}
function text(v, max, label, required = false) { if (typeof v !== 'string' || v.trim().length > max || (required && !v.trim()))
    throw new MatchingError(400, 'Invalid ' + label + '.'); return v.trim(); }
function positive(v, fallback, max) { if (v === undefined)
    return fallback; if (typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) < 1 || Number(v) > max)
    throw new MatchingError(400, 'Invalid page.'); return Number(v); }
function version(v, zero = false) { if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < (zero ? 0 : 1) || v > 2147483646)
    throw new MatchingError(400, 'Invalid version.'); return v; }
function number(v, min, max, label, decimals, nullable = true) {
    if (v === null && nullable)
        return null;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || Number(v.toFixed(decimals)) !== v)
        throw new MatchingError(400, 'Invalid ' + label + '.');
    return v;
}
function bool(v) { if (typeof v !== 'boolean')
    throw new MatchingError(400, 'Invalid warehouse route.'); return v; }
function body(v, allowed) {
    if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new MatchingError(400, 'A JSON object is required.');
    const b = v;
    if (Object.keys(b).some(k => allowed.indexOf(k) < 0))
        throw new MatchingError(400, 'Unsupported request field.');
    return b;
}
function search(q, v) {
    const term = v === undefined ? '' : text(v, 200, 'search');
    return term ? q.ilike('search_text', '%' + term.replace(/[%_\\]/g, '\\$&') + '%') : q;
}
function page(req, q) {
    return __awaiter(this, void 0, void 0, function* () {
        const page = positive(req.query.page, 1, 100000), page_size = positive(req.query.page_size, 25, 100), offset = (page - 1) * page_size;
        const { data, error, count } = yield q.range(offset, offset + page_size - 1);
        if (error)
            throw error;
        return { items: data || [], total: count || 0, page, page_size };
    });
}
function one(q) {
    return __awaiter(this, void 0, void 0, function* () { const { data, error } = yield q.maybeSingle(); if (error)
        throw error; if (!data)
        throw new MatchingError(404, 'Matching record not found.'); return data; });
}
function ownerFilter(q, id) { return q.contains('owner_ids', [id]); }
function opportunityFilter(q, id) { return q.contains('opportunity_ids', [id]); }
function allocationScope(req, q) {
    var _a;
    const scope = choice(req.query.scope || 'mine', ['mine', 'team'], 'scope');
    if (scope === 'team' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
        throw new MatchingError(403, 'Team allocation access required.');
    return scope === 'mine' ? ownerFilter(q, actor(req)) : q;
}
const streamFields = 'id,source_material_id,opportunity_id,direction,material,grade_id,grade_name,packaging,quality,monthly_lbs,side_price,needs_counterparty,is_active,average_load_lbs,load_frequency,owner_user_id,owner_name,company_id,company_name,facility_name,city,state_region,opportunity_status,scope_active,opportunity_version,eligible,reserved_lbs,confirmed_lbs,available_lbs';
const allocationFields = 'id,supplier_material_id,customer_material_id,monthly_lbs,status,buy_price,sell_price,freight_per_lb,through_warehouse,warehouse_per_lb,compatibility_note,notes,release_reason,version,created_at,updated_at,released_at,supplier_opportunity_id,customer_opportunity_id,supplier_owner_id,customer_owner_id,supplier,customer,eligible,monthly_revenue,spread_per_lb,monthly_gp';
// AE team can discover a narrowly projected material directory across
// owners. Detailed contact / qualification / activity access remains scoped.
router.get('/streams', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const direction = choice(req.query.direction || 'supplier', ['supplier', 'customer'], 'direction'), scope = choice(req.query.scope || 'all', ['all', 'mine'], 'scope'), availability = choice(req.query.availability || 'all', ['all', 'available', 'unknown', 'reserved'], 'availability');
    let q = salesAuth_1.salesDb.from(T.streams).select(streamFields, { count: 'exact' }).eq('direction', direction).eq('eligible', true);
    if (scope === 'mine')
        q = q.eq('owner_user_id', actor(req));
    if (availability === 'available')
        q = q.gt('available_lbs', 0);
    if (availability === 'unknown')
        q = q.is('monthly_lbs', null);
    if (availability === 'reserved')
        q = q.gt('reserved_lbs', 0);
    if (req.query.opportunity_id !== undefined)
        q = q.eq('opportunity_id', uuid(req.query.opportunity_id, 'opportunity'));
    if (req.query.exclude_opportunity !== undefined)
        q = q.neq('opportunity_id', uuid(req.query.exclude_opportunity, 'opportunity'));
    if (req.query.grade_id !== undefined)
        q = q.eq('grade_id', uuid(req.query.grade_id, 'grade'));
    return res.json(yield page(req, search(q, req.query.q).order('company_name').order('material').order('id')));
})));
router.get('/streams/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const r = yield one(salesAuth_1.salesDb.from(T.streams).select(streamFields).eq('id', uuid(req.params.id, 'material')).eq('eligible', true));
    return res.json(r);
})));
router.get('/settings', handle((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    return res.json(yield one(salesAuth_1.salesDb.from(T.settings).select('target_spread,warehouse_rate').eq('id', true)));
})));
router.get('/summary', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const scope = choice(req.query.scope || 'mine', ['mine', 'team'], 'scope');
    if (scope === 'team' && !((_a = req.commercialAccess) === null || _a === void 0 ? void 0 : _a.can_manage_handoffs))
        throw new MatchingError(403, 'Team allocation access required.');
    let q = salesAuth_1.salesDb.from(T.rollup).select('active_count,held_count,planned_lbs,confirmed_lbs,priced_count,monthly_gp');
    q = scope === 'team' ? q.is('owner_user_id', null) : q.eq('owner_user_id', actor(req));
    const { data, error } = yield q.maybeSingle();
    if (error)
        throw error;
    return res.json(data || { active_count: 0, held_count: 0, planned_lbs: 0, confirmed_lbs: 0, priced_count: 0, monthly_gp: null });
})));
router.get('/allocations', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const status = choice(req.query.status || 'active', ['active', 'planned', 'confirmed', 'released', 'all'], 'status');
    let q = allocationScope(req, salesAuth_1.salesDb.from(T.allocations).select(allocationFields, { count: 'exact' }));
    if (status === 'active')
        q = q.neq('status', 'released');
    else if (status !== 'all')
        q = q.eq('status', status);
    if (req.query.opportunity_id !== undefined)
        q = opportunityFilter(q, uuid(req.query.opportunity_id, 'opportunity'));
    return res.json(yield page(req, search(q, req.query.q).order('updated_at', { ascending: false }).order('id')));
})));
function visibleAllocation(req, id) {
    return __awaiter(this, void 0, void 0, function* () {
        return one(allocationScope(req, salesAuth_1.salesDb.from(T.allocations).select(allocationFields).eq('id', id)));
    });
}
router.get('/allocations/:id', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () { return res.json(yield visibleAllocation(req, uuid(req.params.id, 'allocation'))); })));
router.get('/allocations/:id/history', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = uuid(req.params.id, 'allocation');
    yield visibleAllocation(req, id);
    const result = yield page(req, salesAuth_1.salesDb.from(T.history).select('*', { count: 'exact' }).eq('allocation_id', id).order('version', { ascending: false }));
    yield visibleAllocation(req, id);
    return res.json(result);
})));
router.post('/allocations', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const b = body(req.body, ['id', 'action', 'version', 'supplier_material_id', 'customer_material_id', 'supplier_version', 'customer_version', 'monthly_lbs', 'status', 'buy_price', 'sell_price', 'freight_per_lb', 'through_warehouse', 'warehouse_per_lb', 'compatibility_note', 'notes', 'change_note']);
    const action = choice(b.action, ['create', 'update', 'release'], 'action'), v = version(b.version, action === 'create');
    if (action === 'create' && v !== 0)
        throw new MatchingError(400, 'New allocations must use version zero.');
    const supplier = uuid(b.supplier_material_id, 'supplier material'), customer = uuid(b.customer_material_id, 'customer material');
    if (supplier === customer)
        throw new MatchingError(400, 'Choose two different materials.');
    const release = action === 'release';
    const lbs = release ? null : number(b.monthly_lbs, .001, 1e9, 'monthly pounds', 3, false), buy = release ? null : number(b.buy_price, -100, 100, 'buy price', 6), sell = release ? null : number(b.sell_price, -100, 100, 'sell price', 6), freight = release ? null : number(b.freight_per_lb, 0, 100, 'freight cost', 6), through = release ? false : bool(b.through_warehouse), warehouse = release ? 0 : number(b.warehouse_per_lb, 0, 100, 'warehouse cost', 6, false), status = release ? 'released' : choice(b.status, ['planned', 'confirmed'], 'status');
    if (!through && warehouse !== 0)
        throw new MatchingError(400, 'Direct shipping cannot have a warehouse charge.');
    if (status === 'confirmed' && (buy === null || sell === null || freight === null))
        throw new MatchingError(400, 'Confirmed allocations require buy, sell and freight estimates.');
    const { data, error } = yield salesAuth_1.salesDb.rpc('sales_commercial_save_material_allocation', {
        p_id: uuid(b.id, 'allocation'), p_actor: actor(req), p_action: action, p_version: v, p_supplier: supplier, p_customer: customer,
        p_supplier_version: release ? null : version(b.supplier_version), p_customer_version: release ? null : version(b.customer_version),
        p_monthly_lbs: lbs, p_status: status, p_buy: buy, p_sell: sell, p_freight: freight, p_through_warehouse: through, p_warehouse: warehouse,
        p_compatibility: release ? '' : text(b.compatibility_note, 2000, 'compatibility note'), p_notes: release ? '' : text(b.notes, 2000, 'notes'),
        p_change_note: text(b.change_note, 2000, 'change note', true)
    });
    if (error)
        throw error;
    return res.status(action === 'create' ? 201 : 200).json(data);
})));
exports.default = router;
