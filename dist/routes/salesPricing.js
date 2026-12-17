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
exports.adminPricingRouter = void 0;
const express_1 = require("express");
const salesAuth_1 = require("../middleware/salesAuth");
exports.adminPricingRouter = (0, express_1.Router)();
const router = (0, express_1.Router)();
router.use(salesAuth_1.requireIdentity, salesAuth_1.requireSalesUser);
for (const r of [router, exports.adminPricingRouter])
    r.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
const uuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const date = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const str = (v, max = 10000) => typeof v === 'string' && v.length <= max;
const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000000;
const basis = (v) => ['unspecified', 'pickup', 'delivered'].includes(v);
const bad = (res) => res.status(400).json({ message: 'Invalid pricing fields.' });
function fail(res, e) { console.error('Pricing API:', e); const status = (e === null || e === void 0 ? void 0 : e.code) === 'P0002' ? 404 : (e === null || e === void 0 ? void 0 : e.code) === '23505' ? 409 : ['23514', '23503', '22P02', '22003'].includes(e === null || e === void 0 ? void 0 : e.code) ? 400 : 500; return res.status(status).json({ message: status === 404 ? 'Profile not found.' : status === 409 ? 'Conflicting pricing assignment or duplicate record.' : status === 400 ? 'Invalid pricing data or assignment.' : 'Unable to process pricing request.' }); }
function rows(table_1, fields_1) {
    return __awaiter(this, arguments, void 0, function* (table, fields, filters = {}, order = 'id') {
        const all = [];
        for (let i = 0;; i += 200) {
            let q = salesAuth_1.salesDb.from(table).select(fields);
            for (const [k, v] of Object.entries(filters))
                q = q.eq(k, v);
            q = q.order(order);
            if (table === 'sales_pricing_profile_attributes')
                q = q.order('profile_id');
            const { data, error } = yield q.range(i, i + 199);
            if (error)
                throw error;
            all.push(...(data || []));
            if (!data || data.length < 200)
                return all;
        }
    });
}
function profiles(admin) {
    return __awaiter(this, void 0, void 0, function* () {
        const [p, g, f, a, e, v, groups, examples] = yield Promise.all([
            rows('sales_pricing_profiles', '*', admin ? {} : { is_active: true }), rows('sales_material_grades', 'id,family_id,name,is_active'), rows('sales_material_families', 'id,name,is_active'), rows('sales_pricing_profile_attributes', 'profile_id,attribute_value_id', {}, 'attribute_value_id'), rows('sales_pricing_profile_examples', 'profile_id,example_id', {}, 'example_id'), rows('sales_material_attribute_values', 'id,attribute_group_id,name,is_active'), rows('sales_material_attribute_groups', 'id,name,is_active'), rows('sales_material_examples', 'id,grade_id,title,is_active,status')
        ]);
        const allowedGrades = new Set(g.filter(x => x.is_active && f.some(y => y.id === x.family_id && y.is_active)).map(x => x.id));
        const allowedValues = new Set(v.filter(x => x.is_active && groups.some(y => y.id === x.attribute_group_id && y.is_active)).map(x => x.id));
        const allowedExamples = new Set(examples.filter(x => x.is_active && x.status === 'published').map(x => x.id));
        return p.filter(x => admin || allowedGrades.has(x.grade_id)).sort((x, y) => x.sort_order - y.sort_order || x.name.localeCompare(y.name)).map(x => (Object.assign(Object.assign({}, x), { attribute_value_ids: a.filter(y => y.profile_id === x.id && (admin || allowedValues.has(y.attribute_value_id))).map(y => y.attribute_value_id), example_ids: e.filter(y => y.profile_id === x.id && (admin || allowedExamples.has(y.example_id))).map(y => y.example_id) })));
    });
}
function guidance(id) {
    return __awaiter(this, void 0, void 0, function* () { return (yield rows('sales_pricing_guidance', '*', { profile_id: id })).sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)); });
}
function current(items) { const today = new Date().toISOString().slice(0, 10); return items.find(x => x.effective_date <= today) || null; }
for (const [r, admin] of [[router, false], [exports.adminPricingRouter, true]]) {
    r.get('/profiles', (_req, res) => __awaiter(void 0, void 0, void 0, function* () { try {
        const p = yield profiles(admin);
        const all = yield rows('sales_pricing_guidance', '*');
        all.sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
        res.json(p.map(x => (Object.assign(Object.assign({}, x), { current_guidance: current(all.filter(y => y.profile_id === x.id)) }))));
    }
    catch (e) {
        fail(res, e);
    } }));
    r.get('/profiles/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () { try {
        if (!uuid(req.params.id))
            return bad(res);
        const p = (yield profiles(admin)).find(x => x.id === req.params.id);
        if (!p)
            return res.status(404).json({ message: 'Profile not found.' });
        const g = yield guidance(p.id);
        res.json(Object.assign(Object.assign(Object.assign({}, p), { current_guidance: current(g) }), (admin ? { guidance: g, observations: (yield rows('sales_pricing_observations', '*', { profile_id: p.id })).sort((a, b) => b.observed_date.localeCompare(a.observed_date)) } : {})));
    }
    catch (e) {
        fail(res, e);
    } }));
}
function save(id, b, res) {
    return __awaiter(this, void 0, void 0, function* () { try {
        if ((id !== null && !uuid(id)) || !uuid(b === null || b === void 0 ? void 0 : b.grade_id) || !str(b.name, 200) || !b.name.trim() || !str(b.description) || !Number.isInteger(b.sort_order) || b.sort_order < 0 || typeof b.is_active !== 'boolean' || !Array.isArray(b.attribute_value_ids) || !b.attribute_value_ids.every(uuid) || !Array.isArray(b.example_ids) || !b.example_ids.every(uuid))
            return bad(res);
        const { data, error } = yield salesAuth_1.salesDb.rpc('sales_pricing_save_profile', { p_id: id, p_data: { grade_id: b.grade_id, name: b.name.trim(), description: b.description, sort_order: b.sort_order, is_active: b.is_active }, p_values: [...new Set(b.attribute_value_ids)], p_examples: [...new Set(b.example_ids)] });
        if (error)
            throw error;
        res.status(id ? 200 : 201).json(data);
    }
    catch (e) {
        fail(res, e);
    } });
}
exports.adminPricingRouter.post('/profiles', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(null, req.body, res); }));
exports.adminPricingRouter.patch('/profiles/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(req.params.id, req.body, res); }));
function saveGuidance(req, res) {
    return __awaiter(this, void 0, void 0, function* () { var _a, _b; try {
        const b = req.body || {};
        const pair = (l, h) => (l === null && h === null) || (num(l) && num(h) && l <= h);
        if (!uuid(req.params.id) || (req.params.guidanceId && !uuid(req.params.guidanceId)) || !date(b.effective_date) || !pair(b.buy_low, b.buy_high) || !pair(b.sell_low, b.sell_high) || (b.buy_low === null && b.sell_low === null) || !basis(b.price_basis) || !str((_a = b.notes) !== null && _a !== void 0 ? _a : ''))
            return bad(res);
        const input = { profile_id: req.params.id, effective_date: b.effective_date, buy_low: b.buy_low, buy_high: b.buy_high, sell_low: b.sell_low, sell_high: b.sell_high, price_basis: b.price_basis, notes: (_b = b.notes) !== null && _b !== void 0 ? _b : '' };
        const q = req.params.guidanceId ? salesAuth_1.salesDb.from('sales_pricing_guidance').update(input).eq('id', req.params.guidanceId).eq('profile_id', req.params.id) : salesAuth_1.salesDb.from('sales_pricing_guidance').insert(input);
        const { data, error } = yield q.select('*').maybeSingle();
        if (error)
            throw error;
        if (!data)
            return res.status(404).json({ message: "Guidance not found." });
        res.status(req.params.guidanceId ? 200 : 201).json(data);
    }
    catch (e) {
        fail(res, e);
    } });
}
exports.adminPricingRouter.post('/profiles/:id/guidance', saveGuidance);
exports.adminPricingRouter.patch('/profiles/:id/guidance/:guidanceId', saveGuidance);
function observation(profile, id, b, res) {
    return __awaiter(this, void 0, void 0, function* () { var _a, _b, _c, _d, _e, _f, _g; try {
        if (!uuid(profile) || (id !== null && !uuid(id)) || !['transaction', 'market_benchmark', 'supplier_quote', 'customer_quote'].includes(b === null || b === void 0 ? void 0 : b.source_type) || !['buy', 'sell'].includes(b.side) || !date(b.observed_date) || !num(b.price_dollars_per_lb) || !(b.weight_lbs == null || (num(b.weight_lbs) && b.weight_lbs > 0)) || !basis(b.price_basis) || !str((_a = b.source_reference) !== null && _a !== void 0 ? _a : '') || !str((_b = b.notes) !== null && _b !== void 0 ? _b : '') || !((b.external_system == null && b.external_record_id == null) || (str(b.external_system, 200) && b.external_system.trim() && str(b.external_record_id, 200) && b.external_record_id.trim())))
            return bad(res);
        const input = { profile_id: profile, source_type: b.source_type, side: b.side, observed_date: b.observed_date, price_dollars_per_lb: b.price_dollars_per_lb, weight_lbs: (_c = b.weight_lbs) !== null && _c !== void 0 ? _c : null, price_basis: b.price_basis, source_reference: (_d = b.source_reference) !== null && _d !== void 0 ? _d : '', external_system: (_e = b.external_system) !== null && _e !== void 0 ? _e : null, external_record_id: (_f = b.external_record_id) !== null && _f !== void 0 ? _f : null, notes: (_g = b.notes) !== null && _g !== void 0 ? _g : '' };
        const q = id ? salesAuth_1.salesDb.from('sales_pricing_observations').update(input).eq('id', id).eq('profile_id', profile) : salesAuth_1.salesDb.from('sales_pricing_observations').insert(input);
        const { data, error } = yield q.select('*').maybeSingle();
        if (error)
            throw error;
        if (!data)
            return res.status(404).json({ message: 'Observation not found.' });
        res.status(id ? 200 : 201).json(data);
    }
    catch (e) {
        fail(res, e);
    } });
}
exports.adminPricingRouter.post('/profiles/:id/observations', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield observation(req.params.id, null, req.body, res); }));
exports.adminPricingRouter.patch('/profiles/:id/observations/:observationId', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield observation(req.params.id, req.params.observationId, req.body, res); }));
exports.adminPricingRouter.delete('/profiles/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () { try {
    if (!uuid(req.params.id))
        return bad(res);
    const { error } = yield salesAuth_1.salesDb.rpc('sales_pricing_delete_profile', { p_id: req.params.id });
    if (error) {
        if (error.code === '23503')
            return res.status(409).json({ message: 'This profile has pricing history. Deactivate it instead.' });
        throw error;
    }
    res.sendStatus(204);
}
catch (e) {
    fail(res, e);
} }));
for (const [segment, table] of [['guidance', 'sales_pricing_guidance'], ['observations', 'sales_pricing_observations']]) {
    exports.adminPricingRouter.delete(`/profiles/:id/${segment}/:recordId`, (req, res) => __awaiter(void 0, void 0, void 0, function* () { try {
        if (!uuid(req.params.id) || !uuid(req.params.recordId))
            return bad(res);
        const { data, error } = yield salesAuth_1.salesDb.from(table).delete().eq('profile_id', req.params.id).eq('id', req.params.recordId).select('id').maybeSingle();
        if (error)
            throw error;
        if (!data)
            return res.status(404).json({ message: 'Record not found.' });
        res.sendStatus(204);
    }
    catch (e) {
        fail(res, e);
    } }));
}
exports.default = router;
