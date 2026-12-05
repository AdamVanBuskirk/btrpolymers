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
const definitions = 'sales_material_identification_definitions';
const observations = 'sales_material_identification_observations';
const uuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const str = (v, max) => typeof v === 'string' && v.length <= max;
function bad(res, message, status = 400) { res.status(status).json({ message }); }
function fail(res, e) {
    const status = e.code === '23505' ? 409 : e.code === 'P0002' ? 404 : ['23503', '23514', '23502', '22P02', '22003'].includes(e.code || '') ? 400 : 500;
    if (status === 500)
        console.error('Material identification:', e);
    bad(res, status === 500 ? 'Unable to process identification record.' : e.message || 'Invalid identification record.', status);
}
function definitionInput(b) {
    if (!b || !str(b.code, 50) || !b.code.trim() || !str(b.name, 150) || !b.name.trim() || !str(b.category, 100) || !b.category.trim() || !str(b.description, 10000) || !str(b.unit, 100) || !['single', 'multiple', 'number', 'range', 'text'].includes(b.input_type) || !Array.isArray(b.options) || b.options.length > 200 || !b.options.every((v) => str(v, 150) && v.trim().length > 0) || !Number.isInteger(b.sort_order) || b.sort_order < 0 || b.sort_order > 2147483647 || typeof b.is_active !== 'boolean')
        return null;
    const options = b.options.map((v) => v.trim());
    if (new Set(options).size !== options.length || (['single', 'multiple'].includes(b.input_type) ? options.length === 0 : options.length !== 0))
        return null;
    return { code: b.code.trim().toUpperCase(), name: b.name.trim(), category: b.category.trim(), description: b.description, input_type: b.input_type, options, unit: b.unit.trim(), sort_order: b.sort_order, is_active: b.is_active };
}
router.get('/identification-definitions', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { data, error } = yield salesAuth_1.salesDb.from(definitions).select('*').order('sort_order').order('name').order('id');
    if (error) {
        fail(res, error);
        return;
    }
    res.json(data);
}));
router.post('/identification-definitions', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = definitionInput(req.body);
    if (!input) {
        bad(res, 'Invalid definition fields.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from(definitions).insert(input).select('*').single();
    if (error) {
        fail(res, error);
        return;
    }
    res.status(201).json(data);
}));
router.patch('/identification-definitions/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const input = definitionInput(req.body);
    if (!uuid(req.params.id) || !input) {
        bad(res, 'Invalid definition fields.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from(definitions).update(input).eq('id', req.params.id).select('*').maybeSingle();
    if (error) {
        fail(res, error);
        return;
    }
    if (!data) {
        bad(res, 'Definition not found.', 404);
        return;
    }
    res.json(data);
}));
router.get('/identification-observations', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { grade_id, example_id } = req.query;
    const grade = uuid(grade_id) && example_id === undefined;
    const example = uuid(example_id) && grade_id === undefined;
    if (!grade && !example) {
        bad(res, 'Provide exactly one valid grade_id or example_id.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from(observations).select('*').eq(grade ? 'grade_id' : 'example_id', grade ? grade_id : example_id).order('definition_id');
    if (error) {
        fail(res, error);
        return;
    }
    res.json(data);
}));
router.put('/identification-observations', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { definition_id, grade_id = null, example_id = null, value, source_type = 'unknown', source_reference = '', notes = '', status = 'draft' } = req.body || {};
    const grade = uuid(grade_id) && example_id === null;
    const example = uuid(example_id) && grade_id === null;
    if (!uuid(definition_id) || (!grade && !example) || value === undefined || value === null || JSON.stringify(value).length > 30000 || !['unknown', 'reference', 'observation', 'supplier', 'documentation', 'laboratory'].includes(source_type) || !str(source_reference, 10000) || !str(notes, 10000) || !['draft', 'published'].includes(status)) {
        bad(res, 'Invalid observation fields.');
        return;
    }
    if (status === 'published' && (source_type === 'unknown' || !source_reference.trim())) {
        bad(res, 'Published observations require a source and supporting reference.');
        return;
    }
    const column = grade ? 'grade_id' : 'example_id';
    const target = grade ? grade_id : example_id;
    const { data: existing, error: lookupError } = yield salesAuth_1.salesDb.from(observations).select('id').eq(column, target).eq('definition_id', definition_id).maybeSingle();
    if (lookupError) {
        fail(res, lookupError);
        return;
    }
    const fields = { value, source_type, source_reference, notes, status };
    if (existing) {
        const { data, error } = yield salesAuth_1.salesDb.from(observations).update(fields).eq('id', existing.id).select('*').single();
        if (error) {
            fail(res, error);
            return;
        }
        res.json(data);
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from(observations).insert(Object.assign(Object.assign({}, fields), { definition_id, grade_id, example_id })).select('*').single();
    if (error) {
        fail(res, error);
        return;
    }
    res.status(201).json(data);
}));
router.delete('/identification-observations/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    if (!uuid(req.params.id)) {
        bad(res, 'Invalid observation ID.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from(observations).delete().eq('id', req.params.id).select('id').maybeSingle();
    if (error) {
        fail(res, error);
        return;
    }
    if (!data) {
        bad(res, 'Observation not found.', 404);
        return;
    }
    res.status(204).end();
}));
router.patch('/examples/:id/identification', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { identification_confidence, identification_evidence } = req.body || {};
    if (!uuid(req.params.id) || !['unknown', 'suspected', 'supplier_reported', 'documentation_supported', 'laboratory_confirmed'].includes(identification_confidence) || !str(identification_evidence, 20000) || (identification_confidence !== 'unknown' && !identification_evidence.trim())) {
        bad(res, 'Invalid confidence or missing supporting evidence.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from('sales_material_examples').update({ identification_confidence, identification_evidence }).eq('id', req.params.id).select('id,identification_confidence,identification_evidence').maybeSingle();
    if (error) {
        fail(res, error);
        return;
    }
    if (!data) {
        bad(res, 'Example not found.', 404);
        return;
    }
    res.json(data);
}));
router.get('/examples/:id/identification', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    if (!uuid(req.params.id)) {
        bad(res, 'Invalid example ID.');
        return;
    }
    const { data, error } = yield salesAuth_1.salesDb.from('sales_material_examples').select('id,identification_confidence,identification_evidence').eq('id', req.params.id).maybeSingle();
    if (error) {
        fail(res, error);
        return;
    }
    if (!data) {
        bad(res, 'Example not found.', 404);
        return;
    }
    res.json(data);
}));
exports.default = router;
