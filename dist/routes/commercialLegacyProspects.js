"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.legacyDate = legacyDate;
exports.parseRequests = parseRequests;
exports.normalizeLegacy = normalizeLegacy;
const commercialLegacyMatch_1 = require("./commercialLegacyMatch");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s) => /^(?:empty|none|null|#n\/a|#ref!|#value!|#div\/0!)$/i.test(s.trim()) ? '' : s.trim();
const yes = (s) => /^(?:yes|true|1|checked)$/i.test(s.trim());
function legacyDate(s) {
    const t = s.trim();
    let y = '', m = '', d = '';
    const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]\d{2}:\d{2}:\d{2})?$/);
    const us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (iso) {
        [, y, m, d] = iso;
    }
    else if (us) {
        [, m, d, y] = us;
    }
    else
        return null;
    const v = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'), date = new Date(v + 'T00:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === v ? v : null;
}
function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isId(v) { return typeof v === 'string' && UUID.test(v); }
function dateField(v) { return v === null || typeof v === 'string' && legacyDate(v) === v; }
const mainFields = ['key', 'kind', 'worksheet', 'filename', 'record', 'snapshot_on', 'owner_id', 'reason_id', 'review_on', 'callback_on', 'use_today', 'import_contact', 'reviewer_note', 'raw'];
function parseRequests(body, apply) {
    if (!isObject(body) || Object.keys(body).length !== 1 || !Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > (apply ? 15 : 50))
        throw new Error('Invalid batch.');
    const seen = new Set();
    return body.rows.map(value => {
        if (!isObject(value) || Object.keys(value).some(k => mainFields.indexOf(k) === -1 && !(apply && k === 'expected')) || mainFields.some(k => !Object.prototype.hasOwnProperty.call(value, k)))
            throw new Error('Invalid row.');
        const v = value, expected = v.expected;
        if (typeof v.key !== 'string' || !/^[A-Za-z0-9:_-]{1,100}$/.test(v.key) || seen.has(v.key))
            throw new Error('Invalid row key.');
        seen.add(v.key);
        if (v.kind !== 'bdr_supplier' && v.kind !== 'bdr_customer')
            throw new Error('Only BDR call-list rows are supported.');
        if (typeof v.worksheet !== 'string' || !v.worksheet.trim() || v.worksheet.length > 200 || typeof v.filename !== 'string' || !v.filename.trim() || v.filename.length > 300 || typeof v.record !== 'number' || !Number.isInteger(v.record) || v.record < 2 || v.record > 20000)
            throw new Error('Invalid source reference.');
        if (typeof v.snapshot_on !== 'string' || legacyDate(v.snapshot_on) !== v.snapshot_on || !(v.owner_id === null || isId(v.owner_id)) || !(v.reason_id === null || isId(v.reason_id)) || !dateField(v.review_on) || !dateField(v.callback_on) || typeof v.use_today !== 'boolean' || typeof v.import_contact !== 'boolean' || typeof v.reviewer_note !== 'string' || v.reviewer_note.length > 4000)
            throw new Error('Invalid review settings.');
        if (!Array.isArray(v.raw) || v.raw.length < 1 || v.raw.length > 160 || v.raw.some(c => !isObject(c) || Object.keys(c).length !== 2 || typeof c.header !== 'string' || c.header.length > 300 || typeof c.value !== 'string' || c.value.length > 50000) || JSON.stringify(v.raw).length > 120000)
            throw new Error('Invalid or oversized source cells.');
        if (apply && (!isObject(expected) || Object.keys(expected).some(k => ['company_id', 'facility_id', 'account_id', 'lead_id', 'lead_version', 'source_id', 'reason_id', 'owner_id', 'status', 'callback_on', 'review_on', 'contact_action', 'facility_phone_action', 'industry', 'fingerprint'].indexOf(k) === -1) || typeof expected.fingerprint !== 'string' || !/^[a-f0-9]{32}$/.test(expected.fingerprint)))
            throw new Error('Preview each row before import.');
        return v;
    });
}
function normalizeLegacy(r, today) {
    const fail = (error) => ({ key: r.key, error });
    const names = r.raw.map(c => (0, commercialLegacyMatch_1.normalized)(c.header)), value = (...keys) => { for (const k of keys) {
        const i = names.indexOf((0, commercialLegacyMatch_1.normalized)(k));
        if (i >= 0) {
            const v = clean(r.raw[i].value);
            if (v)
                return v;
        }
    } return ''; };
    const required = ['company', 'city', 'state', 'priority', 'progress', 'last call disposition', 'phone', r.kind === 'bdr_supplier' ? 'load frequency' : 'monthly capacity'];
    if (required.some(k => names.indexOf(k) === -1))
        return fail('Source columns do not match the selected BDR call list.');
    const dup = names.filter((n, i) => n && names.indexOf(n) !== i);
    if (dup.some(n => n !== 'phone') || dup.length > 1)
        return fail('Ambiguous duplicate source columns.');
    const company = value('company'), city = value('city'), state = (0, commercialLegacyMatch_1.usState)(value('state'));
    if (!company || company.length > 200 || !city || city.length > 150 || !state)
        return fail('A company and an unambiguous US city/state are required.');
    const priorityRaw = value('priority'), progress = value('progress'), disposition = value('last call disposition'), priorityKey = (0, commercialLegacyMatch_1.normalized)(priorityRaw), progressKey = (0, commercialLegacyMatch_1.normalized)(progress);
    if (priorityKey === 'ae taken over' || /warm transferred|appointment set/.test(progressKey) || yes(value('transferred?')) || yes(value('appointment set?', 'apointment set?')))
        return fail('AE handoff evidence cannot be imported into BDR prospecting.');
    if (['', 'high', 'normal', 'low', 'on hold', 'disqualified'].indexOf(priorityKey) === -1)
        return fail('Unrecognized legacy priority/status; review manually.');
    const status = priorityKey === 'on hold' ? 'on_hold' : priorityKey === 'disqualified' ? 'disqualified' : 'assigned';
    const priority = priorityKey === 'high' ? 'high' : priorityKey === 'low' ? 'low' : 'normal';
    if (status === 'assigned' && !r.owner_id)
        return fail('Select an active BDR owner.');
    if (status !== 'assigned' && !r.reason_id)
        return fail('Select the hold or disqualification reason.');
    if (r.snapshot_on > today || r.snapshot_on < '1900-01-01')
        return fail('Choose a valid snapshot date on or before today.');
    const ranks = { '': 0, 'given a contact': 1, 'contact answered': 2, 'qualifying info gathered': 3 };
    if (!Object.prototype.hasOwnProperty.call(ranks, progressKey))
        return fail('Unrecognized legacy progress; review manually.');
    const next = value('next call date', 'next call');
    const parsed = legacyDate(next);
    let callback = null;
    if (status === 'assigned') {
        if (r.callback_on && r.use_today)
            return fail('Choose a callback date or use today, not both.');
        callback = r.callback_on || (r.use_today ? today : parsed);
        if (!callback && !next)
            callback = today;
        if (!callback)
            return fail('Legacy next-call date is ambiguous. Choose a date or explicitly use today.');
        if (callback < '1900-01-01' || callback > '2100-12-31')
            return fail('Callback date is outside supported range.');
    }
    if (status === 'on_hold' && r.review_on && (r.review_on < '1900-01-01' || r.review_on > '2100-12-31'))
        return fail('Review date is outside supported range.');
    const phoneRaw = value('phone'), phoneDigits = phoneRaw.replace(/\D/g, '');
    const phone = /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(phoneDigits) ? phoneDigits : /^1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(phoneDigits) ? phoneDigits.slice(1) : '';
    const websiteRaw = value('website');
    let website = '';
    if (websiteRaw)
        try {
            const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(websiteRaw) ? websiteRaw : 'https://' + websiteRaw);
            if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && u.hostname.indexOf('.') >= 0 && u.href.length <= 2048)
                website = u.href;
        }
        catch (_a) { }
    const contact = value('name'), contactPhone = names.lastIndexOf('phone') !== names.indexOf('phone') ? clean(r.raw[names.lastIndexOf('phone')].value) : '', contactEmail = value('email'), title = value('title');
    const contactOk = !!contact && contact.length <= 200 && title.length <= 200 && contactPhone.length <= 80 && contactEmail.length <= 320 && (!contactEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail));
    const sourceMaterial = value('material', 'target material'), frequency = value('load frequency'), weight = value('avg load weight', 'average load weight'), volume = value('monthly capacity', 'approx monthly volume'), notes = value('notes');
    const data = { key: r.key, kind: r.kind, worksheet: r.worksheet.trim(), filename: r.filename.trim(), record: r.record, snapshot_on: r.snapshot_on,
        company, city, state, phone, website, industry: value('business type').slice(0, 150), priority, status, owner_id: status === 'assigned' ? r.owner_id : null,
        reason_id: status === 'assigned' ? null : r.reason_id, review_on: status === 'on_hold' ? r.review_on : null, callback_on: callback,
        milestone_rank: ranks[progressKey], reviewer_note: r.reviewer_note, notes: notes.slice(0, 10000), source_material: sourceMaterial, material: sourceMaterial.slice(0, 2000), frequency: frequency.slice(0, 2000), weight, volume,
        contact: contactOk ? contact : '', contact_title: title.slice(0, 200), contact_email: contactOk ? contactEmail : '', contact_phone: contactOk ? contactPhone : '', contact_requested: status === 'assigned' && r.import_contact, decision_maker: yes(value('decision maker')),
        legacy_values: { priority: priorityRaw, progress, disposition, last_call: value('last call date', 'last call'), next_call: next, main_phone: phoneRaw, contact, contact_phone: contactPhone, contact_email: contactEmail, title, decision_maker: value('decision maker'), material: sourceMaterial, load_frequency: frequency, load_weight: weight, monthly_capacity: volume, notes, website: websiteRaw, business_type: value('business type') },
        raw: r.raw };
    if (r.expected)
        data.expected = r.expected;
    return { key: r.key, data };
}
