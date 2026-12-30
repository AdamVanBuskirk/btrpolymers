"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePipeline = parsePipeline;
exports.normalizePipeline = normalizePipeline;
const commercialLegacyMatch_1 = require("./commercialLegacyMatch");
const commercialLegacyProspects_1 = require("./commercialLegacyProspects");
const fields = ['key', 'kind', 'worksheet', 'filename', 'record', 'raw', 'snapshot_on', 'owner_id', 'direction', 'scope_mode', 'city', 'state', 'opportunity_type', 'material', 'monthly_lbs', 'buy_price', 'sell_price', 'freight_per_lb', 'warehouse_per_lb', 'probability', 'counterparty_confirmed', 'followup_on', 'use_today', 'created_on', 'first_load_on', 'first_load_reference', 'verified_load', 'loss_on', 'loss_reason_id', 'review_on', 'reviewer_note', 'evidence'];
const kinds = ['ae_targets', 'open', 'won', 'ongoing', 'lost'];
const types = { 'program': 'program', 'ongoing spot': 'ongoing_spot', 'spot': 'spot', 'spot & program': 'spot_and_program', 'spot and program': 'spot_and_program' };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const validCells = (v) => Array.isArray(v) && v.length > 0 && v.length <= 160 && v.every(c => object(c) && Object.keys(c).length === 2 && typeof c.header === 'string' && c.header.length <= 300 && typeof c.value === 'string' && c.value.length <= 50000) && JSON.stringify(v).length <= 120000;
const source = (v) => typeof v.worksheet === 'string' && v.worksheet.trim().length > 0 && v.worksheet.length <= 200 && typeof v.filename === 'string' && v.filename.trim().length > 0 && v.filename.length <= 300 && typeof v.record === 'number' && Number.isInteger(v.record) && v.record >= 2 && v.record <= 20000 && validCells(v.raw);
const clean = (s) => /^(?:empty|none|null|#n\/a|#ref!|#value!|#div\/0!)$/i.test(s.trim()) ? '' : s.trim();
const yes = (s) => /^(yes|true|1|checked)$/i.test(s.trim());
const reader = (raw) => { const names = raw.map(x => (0, commercialLegacyMatch_1.normalized)(x.header)); return { names, v: (...keys) => { for (const k of keys) {
        const i = names.indexOf((0, commercialLegacyMatch_1.normalized)(k));
        if (i >= 0) {
            const val = clean(raw[i].value);
            if (val)
                return val;
        }
    } return ''; } }; };
const rawHeaders = { ae_targets: ['account', 'location', 'stage', 'next contact attempt'], open: ['account', 'facility', 'type', 'stage', 'last advance'], won: ['account', 'facility', 'type', 'date won'], ongoing: ['account', 'facility', 'type', 'first load', 'most recent load'], lost: ['account', 'facility', 'type', 'date lost'] };
const dateFields = ['snapshot_on', 'followup_on', 'created_on', 'first_load_on', 'loss_on', 'review_on'];
function parsePipeline(body, apply) {
    if (!object(body) || Object.keys(body).length !== 1 || !Array.isArray(body.rows) || !body.rows.length || body.rows.length > (apply ? 10 : 30))
        throw Error('Invalid batch.');
    const seen = new Set();
    return body.rows.map(r => {
        if (!object(r) || fields.some(k => !Object.prototype.hasOwnProperty.call(r, k)) || Object.keys(r).some(k => fields.indexOf(k) < 0 && !(apply && k === 'expected')) || !source(r))
            throw Error('Invalid source row.');
        if (typeof r.key !== 'string' || !/^[a-zA-Z0-9:_-]{1,100}$/.test(r.key) || seen.has(r.key) || typeof r.kind !== 'string' || !kinds.includes(r.kind) || typeof r.owner_id !== 'string' || (r.owner_id !== '' && !uuid.test(r.owner_id)))
            throw Error('Invalid identity.');
        seen.add(r.key);
        const texts = ['direction', 'scope_mode', 'city', 'state', 'opportunity_type', 'material', 'monthly_lbs', 'buy_price', 'sell_price', 'freight_per_lb', 'warehouse_per_lb', 'probability', 'first_load_reference', 'loss_reason_id', 'reviewer_note', ...dateFields];
        if (texts.some(k => typeof r[k] !== 'string' || r[k].length > (k === 'reviewer_note' ? 4000 : k === 'material' ? 2000 : k === 'first_load_reference' ? 250 : 150)) || ['counterparty_confirmed', 'use_today', 'verified_load'].some(k => typeof r[k] !== 'boolean') || dateFields.some(k => r[k] !== '' && (0, commercialLegacyProspects_1.legacyDate)(r[k]) !== r[k]) || r.snapshot_on === '' || !['supplier', 'customer', ''].includes(r.direction) || !['source', 'facility', 'corporate'].includes(r.scope_mode) || r.loss_reason_id !== '' && !uuid.test(r.loss_reason_id))
            throw Error('Invalid review settings.');
        if (!Array.isArray(r.evidence) || r.evidence.length > 15 || r.evidence.some(e => !object(e) || Object.keys(e).length !== 5 || !source(e) || !['bdr_targets', 'bdr_supplier', 'bdr_customer'].includes(e.kind)) || JSON.stringify(r.evidence).length > 160000)
            throw Error('Invalid related evidence.');
        if (apply && (!object(r.expected) || typeof r.expected.fingerprint !== 'string' || !/^[a-f0-9]{32}$/.test(r.expected.fingerprint) || Object.keys(r.expected).some(k => !['company_id', 'facility_id', 'account_id', 'lead_id', 'lead_version', 'owner_id', 'status', 'loss_reason_id', 'loss_reason_name', 'scope', 'fingerprint', 'date_created', 'followup_on', 'first_load_on', 'lost_on'].includes(k))))
            throw Error('Preview before apply.');
        return r;
    });
}
function number(s, min, max, scale) { var _a; if (!s.trim())
    return null; if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.trim()) || (((_a = s.trim().split('.')[1]) === null || _a === void 0 ? void 0 : _a.length) || 0) > scale)
    throw Error('Use a reviewed decimal value with at most ' + scale + ' decimal places.'); const n = Number(s); if (!Number.isFinite(n) || n < min || n > max)
    throw Error('Reviewed numeric value is outside the supported range.'); return n; }
function normalizePipeline(r, today) {
    const fail = (error) => ({ key: r.key, error });
    const { names, v } = reader(r.raw);
    if (rawHeaders[r.kind].some(k => !names.includes(k)) || names.some((n, i) => n && names.indexOf(n) !== i))
        return fail('Source columns do not match this AE worksheet.');
    const company = v('account'), location = v('facility', 'location'), stage = v('stage'), snap = r.snapshot_on;
    if (!company || company.length > 200 || location.length > 300)
        return fail('A valid company and source location are required.');
    if (!r.owner_id)
        return fail('Select an active AE owner.');
    if (!r.direction)
        return fail('Select supplier or customer; no direction is inferred from the spreadsheet.');
    if (snap < '1900-01-01' || snap > today)
        return fail('Choose a snapshot date on or before today.');
    if (r.kind === 'open' && /won|lost/i.test(stage))
        return fail('Source stage conflicts with New Opportunities. Move the source row to the correct tab before import.');
    if (r.kind === 'ae_targets' && /won|lost/i.test(stage))
        return fail('Source stage conflicts with Targets. Move the record to the correct worksheet.');
    if (r.kind === 'ae_targets' && /qualified account/i.test(stage) && !r.reviewer_note.trim())
        return fail('Explain why the target remains a target despite its source stage.');
    if (r.scope_mode !== 'source' && !r.reviewer_note.trim())
        return fail('Document any facility or corporate scope override in reviewer notes.');
    const sourceLoc = (0, commercialLegacyMatch_1.interpretLocation)({ key: r.key, company, city: '', state: '', location });
    let mode = 'named', city = '', state = '', facilityName = '';
    if (r.scope_mode === 'corporate' || r.scope_mode === 'source' && sourceLoc.corporate)
        mode = 'corporate';
    else if (r.scope_mode === 'facility') {
        city = r.city.trim();
        state = (0, commercialLegacyMatch_1.usState)(r.state);
        if (!city || !state)
            return fail('Provide the reviewed US city and state.');
        mode = 'facility';
    }
    else if (sourceLoc.city && sourceLoc.state) {
        mode = 'facility';
        city = location.includes(',') ? location.slice(0, location.lastIndexOf(',')).trim() : location.trim().replace(/\s+[A-Za-z]{2}$/, '').trim();
        state = sourceLoc.state;
    }
    else if (location.trim()) {
        mode = 'named';
        facilityName = location.trim();
    }
    else
        return fail('Select a reviewed facility or explicit corporate scope.');
    if (city.length > 150 || facilityName.length > 200)
        return fail('Facility location is too long.');
    const status = r.kind === 'ae_targets' ? 'target' : r.kind;
    const rawType = types[(0, commercialLegacyMatch_1.normalized)(v('type'))] || '', type = r.opportunity_type || rawType;
    if (type && !Object.values(types).includes(type) || status !== 'target' && !type)
        return fail('Select the opportunity type.');
    const material = r.material.trim() || v('material');
    if (material.length > 2000 || status !== 'target' && !material)
        return fail('Identify the material before importing an opportunity.');
    const sourceDate = v('date created', 'date added'), created = r.created_on || (0, commercialLegacyProspects_1.legacyDate)(sourceDate);
    if (created && (created < '1900-01-01' || created > snap))
        return fail('Created date cannot be after the snapshot.');
    if (sourceDate && !created)
        return fail('Source created date is ambiguous. Supply the verified date.');
    const next = v('next contact attempt', 'next contact'), follow = status === 'lost' ? null : r.followup_on || (r.use_today ? today : (0, commercialLegacyProspects_1.legacyDate)(next)) || (!next ? today : null);
    if (status !== 'lost' && !follow)
        return fail('Ambiguous next contact date; specify a callback or use today.');
    if (follow && (follow < '1900-01-01' || follow > '2100-12-31') || r.use_today && r.followup_on)
        return fail('Choose one valid callback date.');
    const first = r.first_load_on || null, loss = r.loss_on || (0, commercialLegacyProspects_1.legacyDate)(v('date lost'));
    if (status === 'won' || status === 'ongoing') {
        if (!r.verified_load || !first || first > '2100-12-31' || first < '1900-01-01' || first > snap || !r.first_load_reference.trim())
            return fail('Verify a completed first load and supply its actual date and transaction reference.');
        if (created && first < created)
            return fail('First load predates the original creation date. Review.');
    }
    else if (first || r.first_load_reference || r.verified_load)
        return fail('First-load verification only applies to won or ongoing opportunities.');
    if (status === 'lost' && (!loss || loss < '1900-01-01' || loss > snap || created && loss < created || !r.loss_reason_id || !r.reviewer_note.trim()))
        return fail('Choose verified loss date, active loss reason and reviewer note.');
    if (status !== 'lost' && (r.loss_on || r.loss_reason_id || r.review_on))
        return fail('Loss fields only apply to lost opportunities.');
    if (r.review_on && (r.review_on < '1900-01-01' || r.review_on > '2100-12-31'))
        return fail('Review date is outside supported range.');
    const historical = (s) => { const d = (0, commercialLegacyProspects_1.legacyDate)(s); return d && d >= '1900-01-01' && d <= snap && (!created || d >= created) ? d : null; };
    const lastAdvance = status === 'open' ? historical(v('last advance date')) : null, lastContact = status === 'open' ? historical(v('last contact/ made', 'last contact made', 'last contact')) : null;
    // Evidence is associated only by exact company + same explicit US facility.
    const evidence = [];
    for (const e of r.evidence) {
        const x = reader(e.raw), ev = x.v, evCompany = ev('company'), loc = (0, commercialLegacyMatch_1.interpretLocation)({ key: r.key, company: evCompany, city: ev('city'), state: ev('state'), location: '' });
        const isTransfer = e.kind === 'bdr_targets' && x.names.includes('target status') && x.names.includes('prospector') || e.kind !== 'bdr_targets' && x.names.includes('progress') && (/ae taken over/i.test(ev('priority')) || /warm transferred|appointment set/i.test(ev('progress')) || yes(ev('transferred?')) || yes(ev('appointment set?', 'apointment set?')));
        if (!isTransfer || mode !== 'facility' || (0, commercialLegacyMatch_1.normalized)(evCompany) !== (0, commercialLegacyMatch_1.normalized)(company) || (0, commercialLegacyMatch_1.normalized)(loc.city) !== (0, commercialLegacyMatch_1.normalized)(city) || loc.state !== state)
            return fail('Related BDR evidence does not match the exact reviewed facility.');
        evidence.push(e);
    }
    try {
        const monthly = number(r.monthly_lbs, 0, 1000000000, 3), buy = number(r.buy_price, -100, 100, 6), sell = number(r.sell_price, -100, 100, 6), freight = number(r.freight_per_lb, 0, 100, 6), wh = number(r.warehouse_per_lb, 0, 100, 6), probability = number(r.probability, 0, 100, 2);
        if (freight !== null && wh === null)
            return fail('Review warehouse charge explicitly: enter 0 for direct ship or the actual per-pound warehouse charge.');
        if (!material && [monthly, buy, sell, freight, wh].some(n => n !== null))
            return fail('Identify a material stream for the estimates.');
        return { key: r.key, data: Object.assign({ key: r.key, kind: r.kind, worksheet: r.worksheet.trim(), filename: r.filename.trim(), record: r.record, raw: r.raw, evidence, company, location, scope: mode, city, state, facility_name: facilityName, snapshot_on: snap, owner_id: r.owner_id, status, direction: r.direction, opportunity_type: type || null, material, monthly_lbs: monthly, buy_price: buy, sell_price: sell, freight_per_lb: freight, warehouse_per_lb: wh, probability, needs_counterparty: !r.counterparty_confirmed, date_created: created || null, followup_on: follow, first_load_on: first, first_load_reference: r.first_load_reference.trim(), verified_load: r.verified_load, lost_on: status === 'lost' ? loss : null, loss_reason_id: r.loss_reason_id || null, review_on: r.review_on || null, reviewer_note: r.reviewer_note, notes: v('notes').slice(0, 10000), last_advance_on: lastAdvance, last_activity_on: lastContact, legacy_values: { prospector: v('prospector'), stage, grade: v('grade'), type: v('type'), contact: v('contact'), material: v('material'), volume: v('approx monthly volume'), buy: v('buy price'), freight: v('freight/wh', 'freight'), sell: v('sell price'), probability_60_day: v('probablility within 60 days', 'probability within 60 days'), date_created: sourceDate, date_won: v('date won'), first_load: v('first load'), latest_load: v('most recent load'), date_lost: v('date lost'), last_advance: v('last advance'), last_advance_date: v('last advance date'), last_contact: v('last contact/ made', 'last contact made', 'last contact'), next_contact: next, desired_advance: v('desired next advance', 'desired advance'), notes: v('notes') } }, (r.expected ? { expected: r.expected } : {})) };
    }
    catch (e) {
        return fail(e instanceof Error ? e.message : 'Invalid estimates.');
    }
}
