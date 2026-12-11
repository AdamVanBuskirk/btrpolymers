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
const router = (0, express_1.Router)(), table = 'sales_suppliers';
function fail(res, e) { console.error('Suppliers', e); res.status((e === null || e === void 0 ? void 0 : e.code) === '23505' ? 409 : 500).json({ message: (e === null || e === void 0 ? void 0 : e.code) === '23505' ? 'Supplier name already exists.' : 'Unable to process supplier.' }); }
router.get('/', (_req, res) => __awaiter(void 0, void 0, void 0, function* () { try {
    const all = [];
    for (let i = 0;; i += 200) {
        const { data, error } = yield salesAuth_1.salesDb.from(table).select('*,sales_material_examples(count)').order('name').order('id').range(i, i + 199);
        if (error)
            throw error;
        all.push(...(data || []));
        if (!data || data.length < 200)
            break;
    }
    res.json(all.map((_a) => { var _b, _c; var { sales_material_examples } = _a, s = __rest(_a, ["sales_material_examples"]); return (Object.assign(Object.assign({}, s), { example_count: (_c = (_b = sales_material_examples === null || sales_material_examples === void 0 ? void 0 : sales_material_examples[0]) === null || _b === void 0 ? void 0 : _b.count) !== null && _c !== void 0 ? _c : 0 })); }));
}
catch (e) {
    fail(res, e);
} }));
function save(id, body, res) {
    return __awaiter(this, void 0, void 0, function* () { var _a; try {
        if (id && !/^[0-9a-f-]{36}$/i.test(id))
            return res.status(400).json({ message: 'Invalid supplier ID.' });
        const input = {};
        for (const key of ['name', 'city', 'state', 'website', 'notes']) {
            const v = (_a = body === null || body === void 0 ? void 0 : body[key]) !== null && _a !== void 0 ? _a : '';
            if (typeof v !== 'string' || v.length > (key === 'notes' ? 10000 : key === 'website' ? 2000 : 200))
                return res.status(400).json({ message: 'Invalid supplier fields.' });
            input[key] = v.trim();
        }
        if (!input.name || typeof (body === null || body === void 0 ? void 0 : body.is_active) !== 'boolean')
            return res.status(400).json({ message: 'Supplier name and status required.' });
        input.is_active = body.is_active;
        const q = id ? salesAuth_1.salesDb.from(table).update(input).eq('id', id) : salesAuth_1.salesDb.from(table).insert(input);
        const { data, error } = yield q.select('*').maybeSingle();
        if (error)
            throw error;
        if (!data)
            return res.status(404).json({ message: 'Supplier not found.' });
        res.status(id ? 200 : 201).json(data);
    }
    catch (e) {
        fail(res, e);
    } });
}
router.post('/', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(null, req.body, res); }));
router.patch('/:id', (req, res) => __awaiter(void 0, void 0, void 0, function* () { yield save(req.params.id, req.body, res); }));
exports.default = router;
