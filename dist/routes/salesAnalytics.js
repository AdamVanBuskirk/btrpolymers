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
class AnalyticsError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
        Object.setPrototypeOf(this, AnalyticsError.prototype);
    }
}
function actor(req) { var _a; if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active))
    throw new AnalyticsError(403, 'Active sales login required.'); return req.salesUser.id; }
function choice(v, a, field) {
    if (typeof v !== 'string' || a.indexOf(v) < 0)
        throw new AnalyticsError(400, 'Invalid ' + field + '.');
    return v;
}
function scope(req, area) {
    var _a;
    actor(req);
    const p = req.commercialAccess, team = area === 'prospecting' ? !!(p === null || p === void 0 ? void 0 : p.can_view_prospect_team) : !!(p === null || p === void 0 ? void 0 : p.can_manage_handoffs);
    const mine = area === 'prospecting' ? !!(p === null || p === void 0 ? void 0 : p.can_work_prospects) || team : !!(p === null || p === void 0 ? void 0 : p.can_view_targets);
    if (!mine)
        throw new AnalyticsError(403, 'Analytics access required.');
    const result = choice((_a = req.query.scope) !== null && _a !== void 0 ? _a : (team ? 'team' : 'mine'), ['mine', 'team'], 'scope');
    if (result === 'team' && !team)
        throw new AnalyticsError(403, 'Team analytics access required.');
    return result;
}
function date(v, label) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.slice(0, 4) === '0000' || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v)
        throw new AnalyticsError(400, 'Invalid ' + label + '.');
    return v;
}
function todayET() { const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); const field = (name) => { var _a; return ((_a = parts.find(x => x.type === name)) === null || _a === void 0 ? void 0 : _a.value) || ''; }; return field('year') + '-' + field('month') + '-' + field('day'); }
function period(req) {
    var _a, _b;
    const today = todayET(), end = date((_a = req.query.end) !== null && _a !== void 0 ? _a : today, 'end date'), start = date((_b = req.query.start) !== null && _b !== void 0 ? _b : new Date(Date.parse(end) - 6 * 86400000).toISOString().slice(0, 10), 'start date');
    if (start > end || end > today || Date.parse(end) - Date.parse(start) > 365 * 86400000)
        throw new AnalyticsError(400, 'Choose a reporting period of up to 366 days through today.');
    return { p_start: start, p_end: end };
}
function integer(v, fallback, max, label) {
    if (v === undefined)
        return fallback;
    if (typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) < 1 || Number(v) > max)
        throw new AnalyticsError(400, 'Invalid ' + label + '.');
    return Number(v);
}
function handle(fn) {
    return (req, res) => __awaiter(this, void 0, void 0, function* () {
        try {
            yield fn(req, res);
        }
        catch (e) {
            if (e instanceof AnalyticsError)
                return res.status(e.status).json({ message: e.message });
            const code = e === null || e === void 0 ? void 0 : e.code;
            if (code === '42501')
                return res.status(403).json({ message: 'Analytics access denied.' });
            if (code === '23514' || code === '22007' || code === '22008' || code === '22P02')
                return res.status(400).json({ message: 'Invalid reporting period or filter.' });
            console.error('Commercial analytics error', code || 'unknown');
            return res.status(500).json({ message: 'Unable to load commercial analytics. Verify that migration 030 is installed.' });
        }
    });
}
function rpc(name, args) {
    return __awaiter(this, void 0, void 0, function* () {
        const { data, error } = yield salesAuth_1.salesDb.rpc(name, args);
        if (error)
            throw error;
        if (!data)
            throw new AnalyticsError(500, 'Analytics returned no results.');
        return data;
    });
}
router.get('/prospecting', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const p_scope = scope(req, 'prospecting');
    return res.json(yield rpc('sales_commercial_prospecting_analytics', Object.assign({ p_actor: actor(req), p_scope }, period(req))));
})));
router.get('/sales', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const p_scope = scope(req, 'sales'), p_stale_days = integer(req.query.stale_days, 7, 365, 'staleness threshold'), p_attention = choice((_a = req.query.attention) !== null && _a !== void 0 ? _a : 'attention', ['attention', 'all', 'overdue', 'stale', 'no_advance', 'counterparty', 'leadership', 'requirements', 'unscheduled'], 'review filter'), p_page = integer(req.query.page, 1, 100000, 'page');
    return res.json(yield rpc('sales_commercial_sales_analytics', Object.assign(Object.assign({ p_actor: actor(req), p_scope }, period(req)), { p_stale_days, p_attention, p_page })));
})));
router.get('/forecast', handle((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const p_scope = scope(req, 'forecast'), p_category = choice((_a = req.query.category) !== null && _a !== void 0 ? _a : 'matched', ['matched', 'unreserved_supply', 'unreserved_demand'], 'forecast category'), p_page = integer(req.query.page, 1, 100000, 'page');
    return res.json(yield rpc('sales_commercial_forecast_analytics', { p_actor: actor(req), p_scope, p_category, p_page }));
})));
exports.default = router;
