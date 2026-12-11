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
const crypto_1 = require("crypto");
const salesAuth_1 = require("../middleware/salesAuth");
const router = (0, express_1.Router)();
const table = 'sales_material_example_media';
const bucket = salesAuth_1.salesDb.storage.from('sales-material-media');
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
const limit = 50 * 1024 * 1024;
const mimeExtensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
const uuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function matches(b, mime) {
    switch (mime) {
        case 'image/jpeg': return b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
        case 'image/png': return b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        case 'image/webp': return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
        case 'video/mp4':
        case 'video/quicktime': return b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp';
        case 'video/webm': return b.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
        default: return false;
    }
}
function failure(res, e) { console.error('Material media:', e); res.status(500).json({ error: 'Unable to process material media' }); }
function parent(req, res) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!uuid(req.params.id)) {
            res.status(400).json({ error: 'Invalid example ID' });
            return false;
        }
        const { data, error } = yield salesAuth_1.salesDb.from('sales_material_examples').select('id').eq('id', req.params.id).maybeSingle();
        if (error)
            throw error;
        if (!data) {
            res.status(404).json({ error: 'Example not found' });
            return false;
        }
        return true;
    });
}
function item(req, res) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!uuid(req.params.id) || !uuid(req.params.mediaId)) {
            res.status(400).json({ error: 'Invalid media or example ID' });
            return null;
        }
        const { data, error } = yield salesAuth_1.salesDb.from(table).select('*').eq('example_id', req.params.id).eq('id', req.params.mediaId).maybeSingle();
        if (error)
            throw error;
        if (!data) {
            res.status(404).json({ error: 'Media not found' });
            return null;
        }
        return data;
    });
}
router.get('/examples/:id/media', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!(yield parent(req, res)))
            return;
        const { data, error } = yield salesAuth_1.salesDb.from(table).select('*').eq('example_id', req.params.id).order('sort_order').order('id');
        if (error)
            throw error;
        const rows = yield Promise.all((data || []).map((row) => __awaiter(void 0, void 0, void 0, function* () { return Object.assign(Object.assign({}, row), { signed_url: yield viewingUrl(row) }); })));
        res.json(rows);
    }
    catch (e) {
        failure(res, e);
    }
}));
// Raw binary upload, one file per request. No multipart dependency required.
router.post('/examples/:id/media', (0, express_1.raw)({ type: Object.keys(mimeExtensions), limit }), (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e;
    try {
        if (!(yield parent(req, res)))
            return;
        const mime = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const filename = req.query.filename;
        if (typeof filename !== 'string' || !filename.trim() || filename.length > 255 || !Object.prototype.hasOwnProperty.call(mimeExtensions, mime) || !Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > limit || !matches(req.body, mime)) {
            res.status(400).json({ error: 'Invalid filename, file type, size or signature' });
            return;
        }
        const exampleId = req.params.id;
        const id = (0, crypto_1.randomUUID)();
        const path = `${exampleId}/${id}.${mimeExtensions[mime]}`;
        const { data: existing, error: readError } = yield salesAuth_1.salesDb.from(table).select('sort_order,is_primary').eq('example_id', exampleId).order('sort_order', { ascending: false });
        if (readError)
            throw readError;
        const order = Math.min(2147483647, ((_b = (_a = existing === null || existing === void 0 ? void 0 : existing[0]) === null || _a === void 0 ? void 0 : _a.sort_order) !== null && _b !== void 0 ? _b : 0) + 10);
        const upload = yield bucket.upload(path, req.body, { contentType: mime, upsert: false });
        if (upload.error)
            throw upload.error;
        const record = { id, example_id: exampleId, storage_path: path, original_filename: filename.trim(), media_type: mime.startsWith('image/') ? 'image' : 'video', mime_type: mime, size_bytes: req.body.length, sort_order: order, is_primary: false };
        const saved = yield salesAuth_1.salesDb.from(table).insert(record).select('*').single();
        if (saved.error) {
            const cleanup = yield bucket.remove([path]);
            if (cleanup.error)
                console.error('Orphaned upload', path, cleanup.error);
            throw saved.error;
        }
        // Unique index makes concurrent first-photo uploads safe; only one wins.
        if (record.media_type === 'image' && !(existing === null || existing === void 0 ? void 0 : existing.some(r => r.is_primary))) {
            const primary = yield salesAuth_1.salesDb.from(table).update({ is_primary: true }).eq('id', id).eq('example_id', exampleId);
            if (primary.error && primary.error.code !== '23505')
                console.error('Automatic primary selection failed', primary.error);
        }
        const fresh = yield salesAuth_1.salesDb.from(table).select('*').eq('id', id).single();
        const signed = yield bucket.createSignedUrl(path, 900);
        res.status(201).json(Object.assign(Object.assign({}, ((_c = fresh.data) !== null && _c !== void 0 ? _c : saved.data)), { signed_url: (_e = (_d = signed.data) === null || _d === void 0 ? void 0 : _d.signedUrl) !== null && _e !== void 0 ? _e : null }));
    }
    catch (e) {
        failure(res, e);
    }
}));
router.post('/examples/:id/media/link', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e;
    try {
        if (!(yield parent(req, res)))
            return;
        const { url, media_type, caption = '' } = req.body || {};
        const bad = () => res.status(400).json({ message: 'Enter a valid HTTPS media URL, media type and caption.' });
        if (typeof url !== 'string' || url.length > 4096 || !['image', 'video'].includes(media_type) || typeof caption !== 'string' || caption.length > 2000)
            return bad();
        let u;
        try {
            u = new URL(url.trim());
        }
        catch (_f) {
            return bad();
        }
        if (u.protocol !== 'https:' || u.username || u.password)
            return bad();
        let provider = null;
        let external_url = u.href;
        const host = u.hostname.toLowerCase();
        if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(host)) {
            const id = host === 'youtu.be' ? u.pathname.split('/')[1] : u.searchParams.get('v') || ((_a = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)) === null || _a === void 0 ? void 0 : _a[1]);
            if (media_type !== 'video' || !id || !/^[A-Za-z0-9_-]{11}$/.test(id))
                return bad();
            provider = 'youtube';
            external_url = 'https://www.youtube-nocookie.com/embed/' + id;
        }
        else if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
            const id = (_b = u.pathname.match(/^\/(?:video\/)?(\d+)\/?$/)) === null || _b === void 0 ? void 0 : _b[1];
            if (media_type !== 'video' || !id)
                return bad();
            provider = 'vimeo';
            external_url = 'https://player.vimeo.com/video/' + id;
        }
        if (external_url.length > 4096)
            return bad();
        const { data: existing, error: readError } = yield salesAuth_1.salesDb.from(table).select('sort_order,is_primary').eq('example_id', req.params.id).order('sort_order', { ascending: false });
        if (readError)
            throw readError;
        const id = (0, crypto_1.randomUUID)();
        const record = { id, example_id: req.params.id, external_url, embed_provider: provider, original_filename: (provider ? provider + ' video' : u.pathname.split('/').pop() || u.hostname).slice(0, 255), media_type, caption, sort_order: Math.min(2147483647, ((_d = (_c = existing === null || existing === void 0 ? void 0 : existing[0]) === null || _c === void 0 ? void 0 : _c.sort_order) !== null && _d !== void 0 ? _d : 0) + 10), is_primary: false };
        const saved = yield salesAuth_1.salesDb.from(table).insert(record).select('*').single();
        if (saved.error)
            throw saved.error;
        if (media_type === 'image' && !(existing === null || existing === void 0 ? void 0 : existing.some(r => r.is_primary))) {
            const primary = yield salesAuth_1.salesDb.from(table).update({ is_primary: true }).eq('id', id);
            if (primary.error && primary.error.code !== '23505')
                console.error(primary.error);
        }
        const fresh = yield salesAuth_1.salesDb.from(table).select('*').eq('id', id).single();
        res.status(201).json(Object.assign(Object.assign({}, (_e = fresh.data) !== null && _e !== void 0 ? _e : saved.data), { signed_url: external_url }));
    }
    catch (e) {
        failure(res, e);
    }
}));
router.patch('/examples/:id/media/:mediaId', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const row = yield item(req, res);
        if (!row)
            return;
        const { caption, sort_order } = req.body || {};
        if (typeof caption !== 'string' || caption.length > 2000 || !Number.isInteger(sort_order) || sort_order < 0 || sort_order > 2147483647) {
            res.status(400).json({ error: 'Invalid caption or display order' });
            return;
        }
        const { data, error } = yield salesAuth_1.salesDb.from(table).update({ caption, sort_order }).eq('id', row.id).eq('example_id', row.example_id).select('*').single();
        if (error)
            throw error;
        res.json(data);
    }
    catch (e) {
        failure(res, e);
    }
}));
router.put('/examples/:id/media/:mediaId/primary', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const row = yield item(req, res);
        if (!row)
            return;
        if (row.media_type !== 'image') {
            res.status(400).json({ error: 'Primary media must be a photograph' });
            return;
        }
        const { error } = yield salesAuth_1.salesDb.rpc('sales_material_set_primary_media', { p_example_id: row.example_id, p_media_id: row.id });
        if (error)
            throw error;
        res.json({ success: true });
    }
    catch (e) {
        failure(res, e);
    }
}));
router.delete('/examples/:id/media/:mediaId', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const row = yield item(req, res);
        if (!row)
            return;
        // Remove storage first; retain metadata if storage removal fails so deletion can be retried.
        if (row.storage_path) {
            const removed = yield bucket.remove([row.storage_path]);
            if (removed.error)
                throw removed.error;
        }
        const { error } = yield salesAuth_1.salesDb.from(table).delete().eq('id', row.id).eq('example_id', row.example_id);
        if (error)
            throw error;
        res.status(204).end();
    }
    catch (e) {
        failure(res, e);
    }
}));
exports.default = router;
