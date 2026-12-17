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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const salesAuth_1 = require("../middleware/salesAuth");
const salesMaterialAttributes_1 = __importDefault(require("./salesMaterialAttributes"));
const salesMaterialKnowledge_1 = __importDefault(require("./salesMaterialKnowledge"));
const salesMaterialExamples_1 = __importDefault(require("./salesMaterialExamples"));
const salesMaterialMedia_1 = __importDefault(require("./salesMaterialMedia"));
const salesMaterialIdentification_1 = __importDefault(require("./salesMaterialIdentification"));
const salesSuppliers_1 = __importDefault(require("./salesSuppliers"));
const router = (0, express_1.Router)();
router.use('/suppliers', salesSuppliers_1.default);
const familyTable = 'sales_material_families';
const gradeTable = 'sales_material_grades';
const materialFields = 'id,code,name,description,sort_order,is_active,created_at,updated_at';
const gradeFields = `family_id,${materialFields}`;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// =====================================================
// Validation
// =====================================================
function parseMaterialInput(body) {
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
        normalizedCode.length > 30 ||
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
function parseGradeInput(body) {
    const material = parseMaterialInput(body);
    if (!material) {
        return null;
    }
    const { family_id } = body;
    if (typeof family_id !== 'string' ||
        !uuidPattern.test(family_id)) {
        return null;
    }
    return Object.assign(Object.assign({}, material), { family_id });
}
// =====================================================
// Error Handling
// =====================================================
function serverError(res, error) {
    console.error('Sales Materials API error:', error);
    return res.status(500).json({
        message: 'Unable to complete material request.',
    });
}
function databaseError(res, error) {
    if (error.code === '23505') {
        return res.status(409).json({
            message: 'A material with this code already exists.',
        });
    }
    if (error.code === '23503') {
        return res.status(400).json({
            message: 'The selected resin family does not exist.',
        });
    }
    if (error.code === '23514' ||
        error.code === '23502' ||
        error.code === '22003') {
        return res.status(400).json({
            message: 'Invalid material information.',
        });
    }
    return serverError(res, error);
}
// =====================================================
// RESIN FAMILIES
// =====================================================
// List all resin families.
router.get('/families', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { data, error } = yield salesAuth_1.salesDb
            .from(familyTable)
            .select(materialFields)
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
// Create a resin family.
router.post('/families', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const input = parseMaterialInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid resin family information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(familyTable)
            .insert(input)
            .select(materialFields)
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
// Update a resin family.
router.patch('/families/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        if (!uuidPattern.test(id)) {
            return res.status(400).json({
                message: 'Invalid resin family ID.',
            });
        }
        const input = parseMaterialInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid resin family information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(familyTable)
            .update(input)
            .eq('id', id)
            .select(materialFields)
            .maybeSingle();
        if (error) {
            return databaseError(res, error);
        }
        if (!data) {
            return res.status(404).json({
                message: 'Resin family not found.',
            });
        }
        return res.json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// =====================================================
// MATERIAL GRADES
// =====================================================
// List all material grades.
// Optionally filter by resin family.
router.get('/grades', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { family_id } = req.query;
        if (family_id !== undefined &&
            (typeof family_id !== 'string' ||
                !uuidPattern.test(family_id))) {
            return res.status(400).json({
                message: 'Invalid resin family ID.',
            });
        }
        let query = salesAuth_1.salesDb
            .from(gradeTable)
            .select(gradeFields)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
            .order('id', { ascending: true });
        if (typeof family_id === 'string') {
            query = query.eq('family_id', family_id);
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
// Create a material grade.
router.post('/grades', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const input = parseGradeInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid material grade information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(gradeTable)
            .insert(input)
            .select(gradeFields)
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
// Update a material grade.
router.patch('/grades/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        if (!uuidPattern.test(id)) {
            return res.status(400).json({
                message: 'Invalid material grade ID.',
            });
        }
        const input = parseGradeInput(req.body);
        if (!input) {
            return res.status(400).json({
                message: 'Invalid material grade information.',
            });
        }
        const { data, error } = yield salesAuth_1.salesDb
            .from(gradeTable)
            .update(input)
            .eq('id', id)
            .select(gradeFields)
            .maybeSingle();
        if (error) {
            return databaseError(res, error);
        }
        if (!data) {
            return res.status(404).json({
                message: 'Material grade not found.',
            });
        }
        return res.json(data);
    }
    catch (error) {
        return serverError(res, error);
    }
}));
// Material Attribute Administration
router.use('/', salesMaterialAttributes_1.default);
router.use('/', salesMaterialKnowledge_1.default);
router.use('/', salesMaterialExamples_1.default);
router.use('/', salesMaterialMedia_1.default);
router.use('/', salesMaterialIdentification_1.default);
exports.default = router;
