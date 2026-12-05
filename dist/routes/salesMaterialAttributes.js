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
const groupTable = 'sales_material_attribute_groups';
const valueTable = 'sales_material_attribute_values';
const groupFields = 'id,code,name,description,selection_type,sort_order,is_active,created_at,updated_at';
const valueFields = 'id,attribute_group_id,code,name,description,sort_order,is_active,created_at,updated_at';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// =====================================================
// Validation
// =====================================================
function parseAttributeInput(body) {
    if (!body ||
        typeof body !== 'object' ||
        Array.isArray(body)) {
        return null;
    }
    const { code, name, description, sort_order, is_active, } = body;
    if (typeof code !== 'string' ||
        typeof name !== 'string' ||
        typeof description !== 'string' ||
        typeof sort_order !== 'number' ||
        typeof is_active !== 'boolean') {
        return null;
    }
    const normalizedCode = code.trim().toUpperCase();
    const normalizedName = name.trim();
    const normalizedDescription = description.trim();
    if (normalizedCode.length < 1 ||
        normalizedCode.length > 50 ||
        normalizedName.length < 1 ||
        normalizedName.length > 150 ||
        normalizedDescription.length > 10000 ||
        !Number.isInteger(sort_order) ||
        sort_order < 0 ||
        sort_order > 2147483647) {
        return null;
    }
    return {
        code: normalizedCode,
        name: normalizedName,
        description: normalizedDescription,
        sort_order,
        is_active,
    };
}
function parseGroupInput(body) {
    const input = parseAttributeInput(body);
    if (!input) {
        return null;
    }
    const { selection_type } = body;
    if (selection_type !== 'single' &&
        selection_type !== 'multiple') {
        return null;
    }
    return Object.assign(Object.assign({}, input), { selection_type });
}
function parseValueInput(body) {
    const input = parseAttributeInput(body);
    if (!input) {
        return null;
    }
    const { attribute_group_id } = body;
    if (typeof attribute_group_id !== 'string' ||
        !uuidPattern.test(attribute_group_id)) {
        return null;
    }
    return Object.assign(Object.assign({}, input), { attribute_group_id });
}
// =====================================================
// Error Handling
// =====================================================
function serverError(res, error) {
    console.error('Sales Material Attributes API error:', error);
    return res.status(500).json({
        message: 'Unable to complete material attribute request.',
    });
}
function databaseError(res, error) {
    if (error.code === '23505') {
        return res.status(409).json({
            message: 'An attribute with this code already exists.',
        });
    }
    if (error.code === '23503') {
        return res.status(400).json({
            message: 'The selected attribute group does not exist.',
        });
    }
    if (error.code === '23514' ||
        error.code === '23502' ||
        error.code === '22003') {
        return res.status(400).json({
            message: 'Invalid material attribute information.',
        });
    }
    return serverError(res, error);
}
// =====================================================
// ATTRIBUTE GROUPS
// =====================================================
// List attribute groups.
router.get('/attribute-groups', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { data, error } = yield salesAuth_1.salesDb
            .from(groupTable)
            .select(groupFields)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
            .order('id', { ascending: true });
        if (error) {
            return databaseError(res, error);
        }
        return res.json(data || []);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// Create an attribute group.
router.post('/attribute-groups', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const input = parseGroupInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid attribute group information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(groupTable)
            .insert(input)
            .select(groupFields)
            .single();
        if (error) {
            return databaseError(res, error);
        }
        return res.status(201).json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// Update an attribute group.
router.patch('/attribute-groups/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        if (!uuidPattern.test(id)) {
            return res.status(400).json({
                message: 'Invalid attribute group ID.',
            });
        }
        const input = parseGroupInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid attribute group information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(groupTable)
            .update(input)
            .eq('id', id)
            .select(groupFields)
            .maybeSingle();
        if (error) {
            return databaseError(res, error);
        }
        if (!data) {
            return res.status(404).json({
                message: 'Attribute group not found.',
            });
        }
        return res.json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// =====================================================
// ATTRIBUTE VALUES
// =====================================================
// List attribute values.
// Optionally filter by attribute group.
router.get('/attribute-values', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { attribute_group_id } = req.query;
        if (attribute_group_id !== undefined &&
            (typeof attribute_group_id !== 'string' ||
                !uuidPattern.test(attribute_group_id))) {
            return res.status(400).json({
                message: 'Invalid attribute group ID.',
            });
        }
        let query = salesAuth_1.salesDb
            .from(valueTable)
            .select(valueFields)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
            .order('id', { ascending: true });
        if (typeof attribute_group_id === 'string') {
            query = query.eq('attribute_group_id', attribute_group_id);
        }
        const { data, error } = yield query;
        if (error) {
            return databaseError(res, error);
        }
        return res.json(data || []);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// Create an attribute value.
router.post('/attribute-values', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const input = parseValueInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid attribute value information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(valueTable)
            .insert(input)
            .select(valueFields)
            .single();
        if (error) {
            return databaseError(res, error);
        }
        return res.status(201).json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// Update an attribute value.
router.patch('/attribute-values/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        if (!uuidPattern.test(id)) {
            return res.status(400).json({
                message: 'Invalid attribute value ID.',
            });
        }
        const input = parseValueInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid attribute value information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(valueTable)
            .update(input)
            .eq('id', id)
            .select(valueFields)
            .maybeSingle();
        if (error) {
            return databaseError(res, error);
        }
        if (!data) {
            return res.status(404).json({
                message: 'Attribute value not found.',
            });
        }
        return res.json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
exports.default = router;
