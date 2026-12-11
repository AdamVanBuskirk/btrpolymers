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
const table = 'sales_material_examples';
const uuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const notes = ['description', 'identification_notes', 'purchasing_notes', 'selling_notes', 'quality_notes'];
function fail(res, e) {
    const status = e.code === 'P0002' ? 404 : e.code === '23505' ? 409 : ['23503', '23514', '23502', '22P02', '22003'].includes(e.code || '') ? 400 : 500;
    if (status === 500)
        console.error('Material examples:', e);
    res.status(status).json({ error: status === 500 ? 'Unable to process material example' : e.message || 'Invalid material example' });
}
const fields = 'id,grade_id,supplier_id,title,description,identification_notes,purchasing_notes,selling_notes,quality_notes,status,is_active,sort_order,created_at,updated_at,sales_material_example_attributes(attribute_value_id),sales_material_example_media(media_type)';
function flatten(row) {
    const { sales_material_example_attributes: a, sales_material_example_media: media } = row, rest = __rest(row, ["sales_material_example_attributes", "sales_material_example_media"]);
    return Object.assign(Object.assign({}, rest), { image_count: (media || []).filter((m) => m.media_type === 'image').length, video_count: (media || []).filter((m) => m.media_type === 'video').length, attribute_value_ids: (a || []).map((x) => x.attribute_value_id) });
}
router.get('/examples', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const grade = req.query.grade_id;
        if (grade !== undefined && !uuid(grade)) {
            res.status(400).json({ error: 'Invalid grade_id' });
            return;
        }
        let q = salesAuth_1.salesDb.from(table).select(fields);
        if (uuid(grade))
            q = q.eq('grade_id', grade);
        const { data, error } = yield q.order('sort_order').order('title').order('id');
        if (error) {
            fail(res, error);
            return;
        }
        res.json((data || []).map(flatten));
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Unable to list examples' });
    }
}));
router.get('/examples/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!uuid(req.params.id)) {
            res.status(400).json({ error: 'Invalid example ID' });
            return;
        }
        const { data, error } = yield salesAuth_1.salesDb.from(table).select(fields).eq('id', req.params.id).maybeSingle();
        if (error) {
            fail(res, error);
            return;
        }
        if (!data) {
            res.status(404).json({ error: 'Example not found' });
            return;
        }
        res.json(flatten(data));
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Unable to retrieve example' });
    }
}));
function save(id, body, res) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            if ((id !== null && !uuid(id)) || !body || !uuid(body.grade_id) || typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200 || !['draft', 'published'].includes(body.status) || typeof body.is_active !== 'boolean' || !Number.isInteger(body.sort_order) || body.sort_order < 0 || body.sort_order > 2147483647 || !Array.isArray(body.attribute_value_ids) || body.attribute_value_ids.length > 500 || !body.attribute_value_ids.every(uuid) || notes.some(k => typeof body[k] !== 'string' || body[k].length > 20000)) {
                res.status(400).json({ error: 'Invalid example fields or attribute values' });
                return;
            }
            if (body.supplier_id != null && !uuid(body.supplier_id)) {
                res.status(400).json({ message: 'Invalid supplier' });
                return;
            }
            const data = Object.assign(Object.assign(Object.assign({}, (body.supplier_id !== undefined ? { supplier_id: body.supplier_id } : {})), { grade_id: body.grade_id, title: body.title.trim(), status: body.status, is_active: body.is_active, sort_order: body.sort_order }), Object.fromEntries(notes.map(k => [k, body[k]])));
            const result = yield salesAuth_1.salesDb.rpc('sales_material_save_example', { p_id: id, p_data: data, p_values: [...new Set(body.attribute_value_ids)] });
            if (result.error) {
                fail(res, result.error);
                return;
            }
            res.status(id === null ? 201 : 200).json(result.data);
        }
        catch (e) {
            console.error(e);
            res.status(500).json({ error: 'Unable to save example' });
        }
    });
}
router.post('/examples', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(null, req.body, res); }));
router.patch('/examples/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(req.params.id, req.body, res); }));
exports.default = router;
