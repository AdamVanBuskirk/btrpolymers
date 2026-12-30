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
const commercialLegacyProspects_1 = require("./commercialLegacyProspects");
const router = (0, express_1.Router)();
router.use(salesCommercialAccess_1.requireCommercialRoleAdmin);
const today = () => { const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('/'); return parts[2] + '-' + parts[0] + '-' + parts[1]; };
router.get('/options', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { data, error } = yield salesAuth_1.salesDb.from('sales_commercial_lead_reasons').select('id,name,disposition').eq('is_active', true).order('name');
        if (error)
            throw error;
        return res.json({ reasons: data || [] });
    }
    catch (_a) {
        return res.status(503).json({ message: 'Unable to load import reasons.' });
    }
}));
for (const operation of ['preview', 'apply'])
    router.post('/' + operation, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
        const apply = operation === 'apply';
        let rows;
        try {
            rows = (0, commercialLegacyProspects_1.parseRequests)(req.body, apply);
        }
        catch (_a) {
            return res.status(400).json({ message: 'Invalid import batch. Check the worksheet, settings and preview.' });
        }
        const normalized = rows.map(r => (0, commercialLegacyProspects_1.normalizeLegacy)(r, today()));
        try {
            const ready = normalized.filter(r => r.data);
            let dbResults = [];
            if (ready.length) {
                const { data, error } = yield salesAuth_1.salesDb.rpc('sales_commercial_import_legacy_prospects', { p_actor: req.salesUser.id, p_rows: ready.map(r => r.data), p_apply: apply });
                if (error || !Array.isArray(data))
                    throw error || new Error('Invalid import result');
                dbResults = data;
            }
            const map = new Map(dbResults.map(r => [r.key, r]));
            return res.json({ results: normalized.map(r => r.error ? { key: r.key, status: 'review', message: r.error } : map.get(r.key) || { key: r.key, status: 'review', message: 'Result unavailable; preview again.' }) });
        }
        catch (_b) {
            return res.status(503).json({ message: apply ? 'Import outcome needs verification. Stop and preview again; completed rows cannot be duplicated.' : 'Unable to complete import preflight. No records were changed.' });
        }
    }));
exports.default = router;
