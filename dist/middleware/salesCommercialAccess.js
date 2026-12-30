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
exports.commercialRoleCodes = void 0;
exports.isCommercialRole = isCommercialRole;
exports.loadCommercialAccess = loadCommercialAccess;
exports.requireCommercialManager = requireCommercialManager;
exports.requireCommercialRoleAdmin = requireCommercialRoleAdmin;
exports.requireLeadManager = requireLeadManager;
const salesAuth_1 = require("./salesAuth");
exports.commercialRoleCodes = [
    'leadership', 'demand_generation', 'bdr', 'ae', 'am',
];
function isCommercialRole(value) {
    return typeof value === 'string' &&
        exports.commercialRoleCodes.some(role => role === value);
}
// The existing sales_users role continues to govern platform
// administration. Commercial responsibilities are additive, may be
// combined, and never grant platform administrator access.
function loadCommercialAccess(req, res, next) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active)) {
            return res.status(403).json({ message: 'Sales platform access denied.' });
        }
        try {
            const { data, error } = yield salesAuth_1.salesDb
                .from('sales_commercial_user_roles')
                .select('role_code')
                .eq('user_id', req.salesUser.id)
                .eq('is_active', true);
            if (error)
                throw error;
            const roles = [];
            for (const row of data || []) {
                if (isCommercialRole(row.role_code))
                    roles.push(row.role_code);
            }
            const admin = req.salesUser.role === 'admin';
            req.commercialAccess = {
                roles,
                can_manage_accounts: admin || roles.indexOf('leadership') !== -1,
                can_manage_leads: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('demand_generation') !== -1,
                can_manage_roles: admin,
                can_work_prospects: roles.indexOf('bdr') !== -1,
                can_view_prospect_team: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('demand_generation') !== -1,
                can_configure_prospecting: admin,
                can_view_targets: admin || roles.indexOf('leadership') !== -1 || roles.indexOf('ae') !== -1,
                can_manage_handoffs: admin || roles.indexOf('leadership') !== -1,
            };
            return next();
        }
        catch (_b) {
            // Do not expose database errors, queries, account or contact data.
            return res.status(500).json({ message: 'Unable to verify commercial access.' });
        }
    });
}
function requireCommercialManager(req, res, next) {
    var _a, _b;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || !((_b = req.commercialAccess) === null || _b === void 0 ? void 0 : _b.can_manage_accounts)) {
        return res.status(403).json({ message: 'Commercial management access required.' });
    }
    return next();
}
function requireCommercialRoleAdmin(req, res, next) {
    var _a, _b;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || req.salesUser.role !== 'admin' ||
        !((_b = req.commercialAccess) === null || _b === void 0 ? void 0 : _b.can_manage_roles)) {
        return res.status(403).json({ message: 'Administrator access required.' });
    }
    return next();
}
// Demand Generation can build and distribute lead records without
// gaining unrestricted access to existing commercial account details.
function requireLeadManager(req, res, next) {
    var _a, _b;
    if (!((_a = req.salesUser) === null || _a === void 0 ? void 0 : _a.is_active) || !((_b = req.commercialAccess) === null || _b === void 0 ? void 0 : _b.can_manage_leads)) {
        return res.status(403).json({ message: 'Lead management access required.' });
    }
    return next();
}
