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
const sections = 'sales_material_knowledge_sections';
const contents = 'sales_material_knowledge_content';
const uuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function fail(res, error) {
    if (error.code === '23505')
        return res.status(409).json({ error: 'A record with these identifiers already exists.' });
    if (['23503', '23514', '23502', '22003'].includes(error.code || ''))
        return res.status(400).json({ error: 'Invalid knowledge record.' });
    console.error('Material knowledge:', error);
    return res.status(500).json({ error: 'Unable to process material knowledge.' });
}
function sectionInput(body) {
    const { code, name, description, applies_to, sort_order, is_active } = body || {};
    if (typeof code !== 'string' || !code.trim() || code.trim().length > 50 || typeof name !== 'string' || !name.trim() || name.trim().length > 150 || typeof description !== 'string' || description.length > 10000 || !['family', 'grade', 'both'].includes(applies_to) || !Number.isInteger(sort_order) || sort_order < 0 || sort_order > 2147483647 || typeof is_active !== 'boolean')
        return null;
    return { code: code.trim().toUpperCase(), name: name.trim(), description, applies_to, sort_order, is_active };
}
router.get('/knowledge-sections', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { data, error } = yield salesAuth_1.salesDb.from(sections).select('*').order('sort_order').order('name').order('id');
    if (error)
        return fail(res, error);
    return res.json(data);
}));
router.post('/knowledge-sections', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = sectionInput(req.body);
    if (!input)
        return res.status(400).json({ error: 'Invalid section fields.' });
    const { data, error } = yield salesAuth_1.salesDb.from(sections).insert(input).select('*').single();
    if (error)
        return fail(res, error);
    return res.status(201).json(data);
}));
router.patch('/knowledge-sections/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    const input = sectionInput(req.body);
    if (!uuid(id) || !input)
        return res.status(400).json({ error: 'Invalid section fields.' });
    if (input.applies_to !== 'both') {
        const excluded = input.applies_to === 'family' ? 'grade_id' : 'family_id';
        const { count, error } = yield salesAuth_1.salesDb.from(contents).select('id', { count: 'exact', head: true }).eq('section_id', id).not(excluded, 'is', null);
        if (error)
            return fail(res, error);
        if (count)
            return res.status(409).json({ error: 'Existing content prevents changing section applicability.' });
    }
    const { data, error } = yield salesAuth_1.salesDb.from(sections).update(input).eq('id', id).select('*').maybeSingle();
    if (error)
        return fail(res, error);
    if (!data)
        return res.status(404).json({ error: 'Section not found.' });
    return res.json(data);
}));
router.get('/knowledge-content', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { family_id, grade_id } = req.query;
    const family = uuid(family_id) && grade_id === undefined;
    const grade = uuid(grade_id) && family_id === undefined;
    if (!family && !grade)
        return res.status(400).json({ error: 'Provide exactly one valid family_id or grade_id.' });
    const { data, error } = yield salesAuth_1.salesDb.from(contents).select('*').eq(family ? 'family_id' : 'grade_id', family ? family_id : grade_id).order('section_id');
    if (error)
        return fail(res, error);
    return res.json(data);
}));
router.put('/knowledge-content', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { section_id, family_id = null, grade_id = null, content, status } = req.body || {};
    const family = uuid(family_id) && grade_id === null;
    const grade = uuid(grade_id) && family_id === null;
    if (!uuid(section_id) || (!family && !grade) || !['draft', 'published'].includes(status) || !content || content.type !== 'doc' || !Array.isArray(content.content) || JSON.stringify(content).length > 500000)
        return res.status(400).json({ error: 'Invalid knowledge content.' });
    const { data: section, error: sectionError } = yield salesAuth_1.salesDb.from(sections).select('id,applies_to,is_active').eq('id', section_id).maybeSingle();
    if (sectionError)
        return fail(res, sectionError);
    if (!section || !section.is_active || !['both', family ? 'family' : 'grade'].includes(section.applies_to))
        return res.status(400).json({ error: 'Section is inactive or does not apply to this material.' });
    const column = family ? 'family_id' : 'grade_id';
    const materialId = family ? family_id : grade_id;
    const { data: material, error: materialError } = yield salesAuth_1.salesDb.from(family ? 'sales_material_families' : 'sales_material_grades').select('id').eq('id', materialId).maybeSingle();
    if (materialError)
        return fail(res, materialError);
    if (!material)
        return res.status(404).json({ error: 'Material not found.' });
    const { data: existing, error: lookupError } = yield salesAuth_1.salesDb.from(contents).select('id').eq('section_id', section_id).eq(column, materialId).maybeSingle();
    if (lookupError)
        return fail(res, lookupError);
    const input = { section_id, family_id, grade_id, content, status };
    if (existing) {
        const { data, error } = yield salesAuth_1.salesDb.from(contents).update({ content, status }).eq('id', existing.id).select('*').single();
        if (error)
            return fail(res, error);
        return res.json(data);
    }
    const { data, error } = yield salesAuth_1.salesDb.from(contents).insert(input).select('*').single();
    if (error)
        return fail(res, error);
    return res.status(201).json(data);
}));
exports.default = router;
