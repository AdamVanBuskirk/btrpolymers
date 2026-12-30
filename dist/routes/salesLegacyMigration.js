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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const salesAuth_1 = require("../middleware/salesAuth");
const salesCommercialAccess_1 = require("../middleware/salesCommercialAccess");
const commercialLegacyMatch_1 = require("./commercialLegacyMatch");
const commercialLegacyReadiness_1 = require("./commercialLegacyReadiness");
const salesLegacyProspectImport_1 = __importDefault(require("./salesLegacyProspectImport"));
const salesLegacyPipelineImport_1 = __importDefault(require("./salesLegacyPipelineImport"));
const router = (0, express_1.Router)();
// Although Phase 7A is read-only, only a platform administrator may
// access the cross-owner reconciliation directory.
router.use(salesCommercialAccess_1.requireCommercialRoleAdmin);
router.use('/prospects', salesLegacyProspectImport_1.default);
router.use('/pipeline', salesLegacyPipelineImport_1.default);
const MAX_ROWS = 5000, PAGE = 500, MAX_DIRECTORY = 50000;
function parse(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1 || !Array.isArray(value.rows))
        throw new Error('invalid');
    const rows = value.rows;
    if (!rows.length || rows.length > MAX_ROWS)
        throw new Error('invalid');
    const keys = new Set();
    return rows.map(v => {
        if (!v || typeof v !== 'object' || Array.isArray(v))
            throw new Error('invalid');
        const x = v, fields = ['key', 'company', 'city', 'state', 'location'];
        if (Object.keys(x).length !== fields.length || fields.some(f => typeof x[f] !== 'string' || x[f].length > (f === 'key' ? 100 : 300)))
            throw new Error('invalid');
        if (!/^[A-Za-z0-9:_-]+$/.test(x.key) || keys.has(x.key))
            throw new Error('invalid');
        keys.add(x.key);
        return { key: x.key, company: x.company.trim(), city: x.city.trim(), state: x.state.trim(), location: x.location.trim() };
    });
}
function readAll(table_1, columns_1, order_1, filter_1, project_1) {
    return __awaiter(this, arguments, void 0, function* (table, columns, order, filter, project, pageSize = PAGE, limit = MAX_DIRECTORY) {
        const out = [];
        let expected = null;
        while (out.length <= limit) {
            let q = salesAuth_1.salesDb.from(table).select(columns, { count: 'exact' });
            if (filter)
                q = filter(q);
            for (const field of order)
                q = q.order(field, { ascending: true });
            const { data, error, count } = yield q.range(out.length, out.length + pageSize - 1);
            if (error)
                throw error;
            if (typeof count !== 'number' || count > limit)
                throw new Error('Directory exceeds preview limit or count unavailable');
            if (expected !== null && expected !== count)
                throw new Error('Directory changed during preview');
            expected = count;
            const rows = data || [];
            if (out.length + rows.length > expected || (!rows.length && out.length !== expected))
                throw new Error('Incomplete directory');
            out.push(...(project ? rows.map(project) : rows));
            if (out.length === expected)
                return out;
        }
        throw new Error('Directory exceeds preview limit');
    });
}
function directory() {
    return __awaiter(this, void 0, void 0, function* () {
        // Do not load notes, phone, email or source files. All DB operations
        // are explicit SELECTs using the same admin gate as Commercial Roles.
        const [companies, facilities, accounts, owners, leads, handoffs, targets, opportunities, users, roles] = yield Promise.all([
            readAll('sales_commercial_companies', 'id,name,is_active', ['id']),
            readAll('sales_commercial_facilities', 'id,company_id,name,city,state_region,country_code,is_active', ['id']),
            readAll('sales_commercial_accounts', 'id,company_id,facility_id,is_active', ['id']),
            readAll('sales_commercial_account_ownership', 'account_id,owner_user_id', ['account_id'], q => q.is('ended_at', null)),
            readAll('sales_commercial_leads', 'id,account_id,status,assigned_bdr_id', ['id']),
            readAll('sales_commercial_handoffs', 'id,account_id,status,owner_user_id', ['id']),
            readAll('sales_commercial_targets', 'id,account_id,status,owner_user_id', ['id']),
            readAll('sales_commercial_opportunities', 'id,account_id,status,owner_user_id', ['id']),
            readAll('sales_users', 'id,first_name,last_name,is_active', ['id']),
            readAll('sales_commercial_user_roles', 'user_id,role_code', ['user_id', 'role_code'], q => q.eq('is_active', true)),
        ]);
        const roleMap = new Map();
        for (const r of roles) {
            const list = roleMap.get(r.user_id) || [];
            list.push(r.role_code);
            roleMap.set(r.user_id, list);
        }
        const employees = users.filter(u => u.is_active).map(u => ({ id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Unnamed employee', roles: roleMap.get(u.id) || [] })).filter(u => u.roles.some(r => r === 'ae' || r === 'bdr')).sort((a, b) => a.name.localeCompare(b.name));
        return { companies, facilities, accounts, owners, leads, handoffs, targets, opportunities, employees };
    });
}
// Admin only; bounded, paginated, read-only audit. Raw cells are hashed
// before accumulating the result, and no source content is returned.
router.get('/readiness', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const [d, prospects, pipeline, targets, opportunities, targetEvents, oppEvents, queue] = yield Promise.all([
            directory(),
            readAll('sales_commercial_legacy_prospect_snapshots', 'lead_id,source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_status,imported_owner_id,imported_at,milestone_rank,raw_cells', ['lead_id'], undefined, commercialLegacyReadiness_1.projectProspect, 25, 5000),
            readAll('sales_commercial_legacy_pipeline_snapshots', 'account_id,target_id,opportunity_id,source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_owner_id,imported_at,reviewed_settings,raw_cells,bdr_evidence', ['account_id'], undefined, commercialLegacyReadiness_1.projectPipeline, 25, 5000),
            readAll('sales_commercial_targets', 'id,account_id,status,owner_user_id,next_followup_on', ['id']),
            readAll('sales_commercial_opportunities', 'id,account_id,status,owner_user_id,next_followup_on,first_load_on,lost_at,loss_reason_id', ['id']),
            readAll('sales_commercial_target_events', 'id,target_id,version,event_type', ['id'], q => q.in('version', [1, 2])),
            readAll('sales_commercial_opportunity_events', 'id,opportunity_id,version,event_type', ['id'], q => q.eq('version', 1)),
            readAll('sales_commercial_prospect_queue', 'id,next_call_on,highest_milestone', ['id']),
        ]);
        return res.json({ checked_at: new Date().toISOString(), imports: (0, commercialLegacyReadiness_1.buildReadiness)(d, prospects, pipeline, targets, opportunities, targetEvents, oppEvents, queue) });
    }
    catch (_a) {
        return res.status(503).json({ message: 'Unable to verify migration inventory. No records were changed. Refresh or check migrations 032 and 033.' });
    }
}));
router.post('/preview', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    let rows;
    try {
        rows = parse(req.body);
    }
    catch (_a) {
        return res.status(400).json({ message: 'Provide 1–5,000 unique rows with valid company and location fields.' });
    }
    try {
        const d = yield directory();
        return res.json({ results: (0, commercialLegacyMatch_1.reconcile)(rows, d), employees: d.employees, checked_at: new Date().toISOString() });
    }
    catch (_b) {
        // No workbook data or sensitive database error details in logs.
        return res.status(503).json({ message: 'Unable to complete the reconciliation. No records were written. Try again or contact an administrator.' });
    }
}));
exports.default = router;
