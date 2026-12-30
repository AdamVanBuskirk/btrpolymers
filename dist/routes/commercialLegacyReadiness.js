"use strict";
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sourceReference = sourceReference;
exports.projectProspect = projectProspect;
exports.projectPipeline = projectPipeline;
exports.buildReadiness = buildReadiness;
// Read-only projection of legacy source snapshots. Never return raw cells,
// source notes, contact information, or the transaction reference itself.
const crypto_1 = require("crypto");
const hash = (cells) => {
    if (!Array.isArray(cells) || !cells.length || cells.some(c => !c || typeof c.header !== 'string' || typeof c.value !== 'string'))
        throw new Error('Invalid source snapshot');
    return (0, crypto_1.createHash)('sha256').update(JSON.stringify(cells.map(c => [c.header, c.value])), 'utf8').digest('hex');
};
function sourceReference(kind, worksheet, filename, record, cells) {
    if (!kind || !worksheet || !filename || !Number.isInteger(record))
        throw new Error('Invalid source metadata');
    return { kind, worksheet, filename, record, digest: hash(cells) };
}
// Strip the raw snapshot at the page boundary so only hashes remain in memory.
function projectProspect(s) {
    const { raw_cells } = s, meta = __rest(s, ["raw_cells"]);
    return Object.assign(Object.assign({}, meta), { source: sourceReference(s.source_kind, s.source_worksheet, s.source_filename, s.source_record, raw_cells) });
}
function projectPipeline(s) {
    const { raw_cells, bdr_evidence, reviewed_settings } = s, meta = __rest(s, ["raw_cells", "bdr_evidence", "reviewed_settings"]);
    if (!Array.isArray(bdr_evidence))
        throw new Error('Invalid evidence snapshot');
    return Object.assign(Object.assign({}, meta), { source: sourceReference(s.source_kind, s.source_worksheet, s.source_filename, s.source_record, raw_cells), attached: bdr_evidence.map(e => sourceReference(e.kind, e.worksheet, e.filename, e.record, e.raw)), verified_load: (reviewed_settings === null || reviewed_settings === void 0 ? void 0 : reviewed_settings.verified_load) === true && !!(reviewed_settings === null || reviewed_settings === void 0 ? void 0 : reviewed_settings.first_load_on) && !!(reviewed_settings === null || reviewed_settings === void 0 ? void 0 : reviewed_settings.first_load_reference), verified_loss: !!(reviewed_settings === null || reviewed_settings === void 0 ? void 0 : reviewed_settings.lost_on) && !!(reviewed_settings === null || reviewed_settings === void 0 ? void 0 : reviewed_settings.loss_reason_id) });
}
function buildReadiness(d, prospects, pipeline, targets, opportunities, targetEvents, oppEvents, queue) {
    const byId = (rows) => new Map(rows.map(x => [x.id, x]));
    const accounts = byId(d.accounts), companies = byId(d.companies), facilities = byId(d.facilities), leads = byId(d.leads), employees = byId(d.employees);
    const tMap = byId(targets), oMap = byId(opportunities), qMap = new Map(queue.map(q => [q.id, q]));
    const tEvents = new Map(targetEvents.map(e => [e.target_id + ':' + e.version, e.event_type])), oEvents = new Map(oppEvents.map(e => [e.opportunity_id + ':' + e.version, e.event_type]));
    const leadByAccount = new Map(d.leads.map(l => [l.account_id, l]));
    const hasAE = new Set(d.targets.concat(d.opportunities).map(x => x.account_id));
    const out = [];
    function add(s, category) {
        var _a, _b;
        const record_kind = category === 'bdr' ? 'lead' : s.target_id ? 'target' : 'opportunity';
        const record_id = category === 'bdr' ? s.lead_id : s.target_id || s.opportunity_id;
        const live = record_kind === 'lead' ? leads.get(record_id) : record_kind === 'target' ? tMap.get(record_id) : oMap.get(record_id);
        const account_id = category === 'bdr' ? (live === null || live === void 0 ? void 0 : live.account_id) || null : s.account_id;
        const account = accounts.get(account_id), company = companies.get(account === null || account === void 0 ? void 0 : account.company_id), facility = facilities.get(account === null || account === void 0 ? void 0 : account.facility_id);
        const imported_status = category === 'bdr' ? s.imported_status : s.source_kind === 'ae_targets' ? 'open' : s.source_kind;
        const current_status = (live === null || live === void 0 ? void 0 : live.status) || 'missing', current_owner_id = (category === 'bdr' ? live === null || live === void 0 ? void 0 : live.assigned_bdr_id : live === null || live === void 0 ? void 0 : live.owner_user_id) || null;
        const active = record_kind === 'lead' ? current_status === 'assigned' : record_kind === 'target' ? current_status === 'open' : ['open', 'won', 'ongoing'].includes(current_status);
        const issues = [], changes = [];
        if (!live)
            issues.push('Imported record could not be found.');
        if (!account || !company || (account.facility_id && !facility) || live && live.account_id !== account_id)
            issues.push('Account or source scope is missing or inconsistent.');
        else if (!account.is_active || !company.is_active || facility && !facility.is_active)
            issues.push('Account, company or facility is archived.');
        if (live && current_status !== imported_status)
            changes.push('Status changed since import.');
        if (live && current_owner_id !== (s.imported_owner_id || null))
            changes.push('Owner changed since import.');
        if (active && (!current_owner_id || !((_a = employees.get(current_owner_id)) === null || _a === void 0 ? void 0 : _a.roles.includes(category === 'bdr' ? 'bdr' : 'ae'))))
            issues.push('Active record has no eligible current owner.');
        if (active && record_kind === 'lead') {
            const q = qMap.get(record_id);
            if (!(q === null || q === void 0 ? void 0 : q.next_call_on))
                issues.push('Assigned prospect has no scheduled callback.');
            if (q && (!Number.isInteger(q.highest_milestone) || q.highest_milestone < s.milestone_rank))
                issues.push('Prospecting queue is missing the imported milestone baseline.');
        }
        if (active && record_kind !== 'lead' && !(live === null || live === void 0 ? void 0 : live.next_followup_on))
            issues.push('Active AE record has no scheduled follow-up.');
        const l = leadByAccount.get(account_id);
        if (l && ['available', 'assigned'].includes(l.status) && hasAE.has(account_id))
            issues.push('BDR-available or assigned lead overlaps AE pipeline history.');
        if (category === 'ae') {
            if (['won', 'ongoing'].includes(s.source_kind) && !s.verified_load)
                issues.push('Historical win or ongoing entry lacks reviewed completed-load evidence.');
            if (s.source_kind === 'lost' && !s.verified_loss)
                issues.push('Historical loss lacks reviewed reason/date.');
            if (record_kind === 'target' && (tEvents.get(record_id + ':1') !== 'created' || tEvents.get(record_id + ':2') !== 'qualification_saved'))
                issues.push('Imported target initial audit history is missing or unexpected.');
            if (record_kind === 'opportunity' && oEvents.get(record_id + ':1') !== 'created')
                issues.push('Imported opportunity initial audit event is missing or unexpected.');
            if (record_kind === 'opportunity' && ['won', 'ongoing'].includes(current_status) && !(live === null || live === void 0 ? void 0 : live.first_load_on))
                issues.push('Current won/ongoing opportunity lacks a first-load date.');
            if (record_kind === 'opportunity' && current_status === 'lost' && (!(live === null || live === void 0 ? void 0 : live.lost_at) || !(live === null || live === void 0 ? void 0 : live.loss_reason_id)))
                issues.push('Current lost opportunity lacks loss date or reason.');
        }
        out.push({ id: category + ':' + record_id, category, source: s.source, attached: s.attached || [], account_id, company: (company === null || company === void 0 ? void 0 : company.name) || 'Unknown company',
            facility: (facility === null || facility === void 0 ? void 0 : facility.name) || (account && !account.facility_id ? 'Corporate' : 'Unknown facility'), record_kind, record_id, imported_status, current_status,
            imported_owner_id: s.imported_owner_id || null, current_owner_id, owner_name: ((_b = employees.get(current_owner_id)) === null || _b === void 0 ? void 0 : _b.name) || (current_owner_id ? 'Inactive / ineligible owner' : 'Unassigned'),
            imported_at: s.imported_at, snapshot_on: s.snapshot_on, issues, changes });
    }
    prospects.forEach(s => add(s, 'bdr'));
    pipeline.forEach(s => add(s, 'ae'));
    return out.sort((a, b) => b.imported_at.localeCompare(a.imported_at) || a.id.localeCompare(b.id));
}
