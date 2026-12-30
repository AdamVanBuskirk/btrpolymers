"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.importHeaders = void 0;
exports.normalizeImportRows = normalizeImportRows;
// Workbook-specific normalization. No workbook data is embedded here.
const crypto_1 = require("crypto");
exports.importHeaders = [
    'Assigned To Prospector?', 'Type', 'Source', 'Company', 'City', 'State', 'Phone', 'Email', 'Website',
    'Plants', 'Estimated Materials', 'End Markets', 'Account Type', 'Regional Priority', 'Material Priority'
];
const key = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const usable = (s) => ['', '-', 'n.a.', 'n/a', 'na', 'none'].indexOf(key(s)) === -1;
const US = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' '));
const CA = new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' '));
const regionAliases = { 'QB': 'QC', 'NEW BRUNSWICK': 'NB', 'MANITOBA': 'MB', 'SASKATCHEWAN': 'SK' };
const MX = new Set(['MX', 'AGUASCALIENTES', 'VERACRUZ', 'JALISCO']);
function safeWebsite(s) {
    if (!usable(s))
        return '';
    try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s);
        return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !u.username && !u.password && u.href.length <= 2048 ? u.href : '';
    }
    catch (_a) {
        return '';
    }
}
function host(s) { try {
    return new URL(s).hostname.toLowerCase().replace(/^www\./, '');
}
catch (_a) {
    return '';
} }
function normalizedPhone(s, country) {
    if (!usable(s))
        return '';
    if (country === 'MX') {
        if (!/^\+?[\d ().-]+$/.test(s))
            return '';
        const digits = s.replace(/\D/g, '');
        if (digits.length === 12 && digits.startsWith('52'))
            return '+' + digits;
        if (digits.length === 10 && !s.startsWith('+'))
            return '+52' + digits;
        return '';
    }
    // Match a complete NANP number, not the trailing digits of a longer
    // international number. The original cell remains in research notes.
    const matches = s.match(/(?:^|[^\d+])(?:\+?1[ .-]?)?\(?[2-9]\d{2}\)?[ .-]?[2-9]\d{2}[ .-]?\d{4}(?!\d)/g) || [];
    for (const match of matches) {
        let digits = match.replace(/\D/g, '');
        if (digits.length === 11 && digits.startsWith('1'))
            digits = digits.slice(1);
        if (digits.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits))
            return digits;
    }
    return '';
}
function industryName(t) {
    const k = key(t);
    if (k.includes('injection molder'))
        return 'Injection Molding';
    if (k.includes('blow molder'))
        return 'Blow Molding';
    if (k.includes('thermoformer'))
        return 'Thermoforming';
    if (k.includes('pipe / profile / tubing extruder'))
        return 'Pipe / Profile Extrusion';
    // Film & Sheet is ambiguous; retain raw category in notes and leave industry unclassified.
    if (k.includes('film & sheet') || k.includes('family-owned'))
        return null;
    return 'Other';
}
function rank(material, regional) {
    const v = key(usable(material) ? material : regional);
    return v === 'best' || v === 'better' ? 'high' : v === 'bad' ? 'low' : 'normal';
}
function normalizeImportRows(rows) {
    const scopeCounts = new Map();
    const domains = new Map();
    const rowKey = (c) => [key(c[3]), key(c[4]), regionAliases[c[5].trim().toUpperCase()] || c[5].trim().toUpperCase()].join('|');
    rows.forEach(r => {
        const c = r.cells, k = rowKey(c), name = key(c[3]), h = host(safeWebsite(c[8]));
        scopeCounts.set(k, (scopeCounts.get(k) || 0) + 1);
        if (h && name) {
            const d = domains.get(name) || new Set();
            d.add(h);
            domains.set(name, d);
        }
    });
    return rows.map(r => {
        var _a;
        const c = r.cells.map(x => x.trim());
        const rn = r.row_number;
        const review = (message) => ({ row_number: rn, status: 'review', message });
        const [assigned, type, source, company, city, state, rawPhone, email, rawWebsite, plants, materials, markets, side, regional, material] = c;
        if (usable(assigned))
            return review('Previously assigned — preserve for prospect migration.');
        const direction = key(side);
        if (direction === 'competitor')
            return review('Competitor — excluded from lead pool.');
        if (['supplier', 'customer', 'supplier & customer'].indexOf(direction) === -1)
            return review('Account type requires classification.');
        if (!usable(company) || !usable(city) || !usable(state))
            return review('Company, city and state are required for facility matching.');
        if (company.length > 200 || city.length > 150 || state.length > 100)
            return review('Company or location exceeds field limits.');
        const region = regionAliases[state.toUpperCase()] || state.toUpperCase();
        const country = US.has(region) ? 'US' : CA.has(region) ? 'CA' : MX.has(region) ? 'MX' : '';
        if (!country)
            return review('Country / region is ambiguous. Correct the region in the CSV.');
        if ((scopeCounts.get(rowKey(c)) || 0) > 1)
            return review('Repeated company / city / state in this CSV — resolve duplicates first.');
        if ((((_a = domains.get(key(company))) === null || _a === void 0 ? void 0 : _a.size) || 0) > 1)
            return review('Same company name has different website domains — verify company identity.');
        const phone = normalizedPhone(rawPhone, country);
        if (!phone)
            return review('No usable phone number — verify before prospecting.');
        const website = safeWebsite(rawWebsite);
        const sourceCode = key(source) === 'plastic news' || key(source) === 'plastics news' ? 'plastic_news' : key(source) === 'chatgpt' ? 'manual_research' : '';
        if (!sourceCode)
            return review('Unrecognized source — verify source in the CSV.');
        const fullNotes = [
            'Imported from Accounts / Plastic News (unverified lead research).',
            'Original source: ' + source, 'Directory category: ' + type, 'Estimated materials: ' + materials, 'End markets: ' + markets,
            'Plants reported: ' + plants, 'Regional priority: ' + regional, 'Material priority: ' + material, 'Directory phone: ' + rawPhone,
            'Directory email (unverified): ' + email, 'Directory website: ' + rawWebsite,
        ].join('\n');
        if (fullNotes.length > 10000)
            return review('Source notes exceed the supported length.');
        const external_key = 'pn-facility-v1:' + (0, crypto_1.createHash)('sha256').update(JSON.stringify([key(company), key(city), region, country])).digest('hex');
        return { row_number: rn, status: 'candidate', message: 'Ready for database matching.', data: {
                row_number: rn, company, city, region, country, phone, website, industry: industryName(type), supplier: direction !== 'customer', customer: direction !== 'supplier',
                priority: rank(material, regional), source_code: sourceCode, external_key,
                source_reference: 'Accounts / Plastic News — CSV record ' + rn + '; source: ' + source, notes: fullNotes
            } };
    });
}
