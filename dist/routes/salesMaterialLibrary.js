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
const express_1 = require("express");
const salesAuth_1 = require("../middleware/salesAuth");
const router = (0, express_1.Router)();
router.use(salesAuth_1.requireIdentity, salesAuth_1.requireSalesUser);
router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function viewingUrl(row) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        if (row.external_url)
            return row.external_url;
        if (!row.storage_path)
            return null;
        const signed = yield salesAuth_1.salesDb.storage.from('sales-material-media').createSignedUrl(row.storage_path, 900);
        return (_b = (_a = signed.data) === null || _a === void 0 ? void 0 : _a.signedUrl) !== null && _b !== void 0 ? _b : null;
    });
}
const prefix = 'sales_material_';
// Explicit paging avoids PostgREST's default 1000-row truncation.
function rows(table_1, fields_1) {
    return __awaiter(this, arguments, void 0, function* (table, fields, filters = {}) {
        const result = [];
        for (let offset = 0;; offset += 200) {
            let q = salesAuth_1.salesDb.from(prefix + table).select(fields);
            for (const [key, value] of Object.entries(filters))
                q = q.eq(key, value);
            if (table === 'example_attributes')
                q = q.order('attribute_value_id').order('example_id');
            else
                q = q.order('id');
            const { data, error } = yield q.range(offset, offset + 199);
            if (error)
                throw error;
            result.push(...(data || []));
            if (!data || data.length < 200)
                return result;
        }
    });
}
function fail(res, e) { console.error('Material library:', e); res.status(500).json({ message: 'Unable to load material library.' }); }
const taxonomyFields = 'id,code,name,description,sort_order';
const exampleFields = 'id,grade_id,supplier_id,sales_suppliers(name),title,description,sort_order,identification_confidence';
const sort = (a, b) => a.sort_order - b.sort_order || String(a.name || a.title || '').localeCompare(String(b.name || b.title || ''));
function taxonomy() {
    return __awaiter(this, void 0, void 0, function* () {
        const [families, allGrades] = yield Promise.all([rows('families', taxonomyFields, { is_active: true }), rows('grades', taxonomyFields + ',family_id', { is_active: true })]);
        const ids = new Set(families.map(f => f.id));
        return { families: families.sort(sort), grades: allGrades.filter(g => ids.has(g.family_id)).sort(sort) };
    });
}
function examples(gradeId) {
    return __awaiter(this, void 0, void 0, function* () { return rows('examples', exampleFields, Object.assign({ is_active: true, status: 'published' }, (gradeId ? { grade_id: gradeId } : {}))); });
}
function knowledge(key, id) {
    return __awaiter(this, void 0, void 0, function* () {
        const [sections, content] = yield Promise.all([rows('knowledge_sections', 'id,code,name,applies_to,sort_order', { is_active: true }), rows('knowledge_content', 'id,section_id,content', { [key]: id, status: 'published' })]);
        const scope = key === 'family_id' ? 'family' : 'grade';
        return sections.filter(s => s.applies_to === 'both' || s.applies_to === scope).sort(sort).flatMap(s => { const c = content.find(c => c.section_id === s.id); return c ? [Object.assign(Object.assign({}, s), { content: c.content })] : []; });
    });
}
function observations(key, id) {
    return __awaiter(this, void 0, void 0, function* () {
        const [defs, obs] = yield Promise.all([rows('identification_definitions', 'id,code,name,category,unit,input_type,sort_order', { is_active: true }), rows('identification_observations', 'id,definition_id,value,source_type,source_reference,notes', { [key]: id, status: 'published' })]);
        return defs.sort(sort).flatMap(d => { const o = obs.find(o => o.definition_id === d.id); return o ? [Object.assign(Object.assign({}, d), { observation: o })] : []; });
    });
}
// Only enrich examples already authorized by the taxonomy and publication checks.
function enrichExamples(items) {
    return __awaiter(this, void 0, void 0, function* () {
        const ids = new Set(items.map(e => e.id));
        const [groups, values, links, media] = yield Promise.all([
            rows('attribute_groups', 'id,name,sort_order', { is_active: true }),
            rows('attribute_values', 'id,attribute_group_id,name,sort_order', { is_active: true }),
            rows('example_attributes', 'example_id,attribute_value_id'),
            rows('example_media', 'id,example_id,storage_path,external_url,caption,sort_order,is_primary', { media_type: 'image' })
        ]);
        const groupIds = new Set(groups.map(g => g.id));
        const activeValues = values.filter(v => groupIds.has(v.attribute_group_id));
        const valueMap = new Map(activeValues.map(v => [v.id, v]));
        const selected = new Map();
        for (const l of links) {
            if (!ids.has(l.example_id) || !valueMap.has(l.attribute_value_id))
                continue;
            let set = selected.get(l.example_id);
            if (!set) {
                set = new Set();
                selected.set(l.example_id, set);
            }
            set.add(l.attribute_value_id);
        }
        const photos = new Map();
        for (const m of media.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || sort(a, b) || a.id.localeCompare(b.id))) {
            if (ids.has(m.example_id) && !photos.has(m.example_id))
                photos.set(m.example_id, m);
        }
        const enriched = [];
        // Limit concurrent storage requests; no storage paths are returned.
        for (let i = 0; i < items.length; i += 12) {
            enriched.push(...yield Promise.all(items.slice(i, i + 12).map((e) => __awaiter(this, void 0, void 0, function* () {
                var _a;
                const m = photos.get(e.id);
                let thumbnail_url = null;
                if (m)
                    thumbnail_url = yield viewingUrl(m);
                const attribute_value_ids = Array.from(selected.get(e.id) || []);
                const { sales_suppliers } = e, safe = __rest(e, ["sales_suppliers"]);
                return Object.assign(Object.assign({}, safe), { supplier_name: (_a = sales_suppliers === null || sales_suppliers === void 0 ? void 0 : sales_suppliers.name) !== null && _a !== void 0 ? _a : null, thumbnail_url, thumbnail_caption: (m === null || m === void 0 ? void 0 : m.caption) || '', attribute_value_ids, attribute_labels: attribute_value_ids.map(id => { var _a; return ((_a = valueMap.get(id)) === null || _a === void 0 ? void 0 : _a.name) || ''; }) });
            }))));
        }
        const used = new Set(enriched.flatMap(e => e.attribute_value_ids));
        return { examples: enriched, attribute_groups: groups.sort(sort).map(g => (Object.assign(Object.assign({}, g), { values: activeValues.filter(v => v.attribute_group_id === g.id && used.has(v.id)).sort(sort) }))).filter(g => g.values.length) };
    });
}
router.get('/', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const t = yield taxonomy();
        const ids = new Set(t.grades.map(g => g.id));
        res.json(Object.assign(Object.assign({}, t), yield enrichExamples((yield examples()).filter(e => ids.has(e.grade_id)).sort(sort))));
    }
    catch (e) {
        fail(res, e);
    }
}));
router.get('/families/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!uuid.test(req.params.id))
            return res.status(400).json({ message: 'Invalid family ID.' });
        const t = yield taxonomy();
        const family = t.families.find(f => f.id === req.params.id);
        if (!family)
            return res.status(404).json({ message: 'Family not found.' });
        const grades = t.grades.filter(g => g.family_id === family.id);
        const [k, published] = yield Promise.all([knowledge('family_id', family.id), rows('examples', 'id,grade_id,supplier_id', { is_active: true, status: 'published' })]);
        const counts = new Map();
        for (const e of published)
            counts.set(e.grade_id, (counts.get(e.grade_id) || 0) + 1);
        res.json({ family, grades: grades.map(g => (Object.assign(Object.assign({}, g), { example_count: counts.get(g.id) || 0, supplier_count: new Set(published.filter(e => e.grade_id === g.id && e.supplier_id).map(e => e.supplier_id)).size }))), knowledge: k });
    }
    catch (e) {
        fail(res, e);
    }
}));
router.get('/grades/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!uuid.test(req.params.id))
            return res.status(400).json({ message: 'Invalid grade ID.' });
        const t = yield taxonomy();
        const grade = t.grades.find(g => g.id === req.params.id);
        if (!grade)
            return res.status(404).json({ message: 'Grade not found.' });
        const [k, o, e] = yield Promise.all([knowledge('grade_id', grade.id), observations('grade_id', grade.id), examples(grade.id)]);
        res.json(Object.assign({ grade, family: t.families.find(f => f.id === grade.family_id), knowledge: k, observations: o }, yield enrichExamples(e.sort(sort))));
    }
    catch (e) {
        fail(res, e);
    }
}));
router.get('/examples/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        if (!uuid.test(req.params.id))
            return res.status(400).json({ message: 'Invalid example ID.' });
        const t = yield taxonomy();
        const [example] = yield rows('examples', exampleFields + ',identification_notes,purchasing_notes,selling_notes,quality_notes,identification_evidence', { id: req.params.id, is_active: true, status: 'published' });
        const grade = t.grades.find(g => g.id === (example === null || example === void 0 ? void 0 : example.grade_id));
        if (!example || !grade)
            return res.status(404).json({ message: 'Example not found.' });
        const [links, groups, values, media, o] = yield Promise.all([
            rows('example_attributes', 'attribute_value_id', { example_id: example.id }),
            rows('attribute_groups', 'id,name,sort_order', { is_active: true }),
            rows('attribute_values', 'id,attribute_group_id,name,sort_order', { is_active: true }),
            rows('example_media', 'id,storage_path,external_url,embed_provider,media_type,mime_type,caption,sort_order,is_primary', { example_id: example.id }), observations('example_id', example.id)
        ]);
        const selected = new Set(links.map(l => l.attribute_value_id));
        const attributes = groups.sort(sort).map(g => (Object.assign(Object.assign({}, g), { values: values.filter(v => v.attribute_group_id === g.id && selected.has(v.id)).sort(sort) }))).filter(g => g.values.length);
        const signed = yield Promise.all(media.sort(sort).map((m) => __awaiter(void 0, void 0, void 0, function* () { const { storage_path, external_url } = m, metadata = __rest(m, ["storage_path", "external_url"]); return Object.assign(Object.assign({}, metadata), { signed_url: yield viewingUrl(m) }); })));
        const { sales_suppliers } = example, safe = __rest(example, ["sales_suppliers"]);
        res.json({ example: Object.assign(Object.assign({}, safe), { supplier_name: (_a = sales_suppliers === null || sales_suppliers === void 0 ? void 0 : sales_suppliers.name) !== null && _a !== void 0 ? _a : null }), grade, family: t.families.find(f => f.id === grade.family_id), attributes, media: signed, observations: o });
    }
    catch (e) {
        fail(res, e);
    }
}));
exports.default = router;
