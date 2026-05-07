/**
 * Roll-call system API server
 * Supports MariaDB (primary) with JSON-file fallback
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Load .env file (lightweight alternative to dotenv)
try {
    const envPath = path.join(__dirname, '.env');
    const envContent = fs.readFileSync(envPath, 'utf8');
    for (const line of envContent.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (!process.env[key]) process.env[key] = val;
    }
} catch (_) { /* no .env file, rely on system env vars */ }

const PORT = process.env.PORT || 3000;

let db = null;
let useDB = false;
let face = null;
let useFace = false;

let rollCallLists = [];
let rollCallRecords = [];

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadFileData() {
    try {
        rollCallLists = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'lists.json'), 'utf8'));
    } catch (_) { rollCallLists = []; }
    try {
        rollCallRecords = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'records.json'), 'utf8'));
    } catch (_) { rollCallRecords = []; }
}

function saveFileData() {
    fs.writeFileSync(path.join(DATA_DIR, 'lists.json'), JSON.stringify(rollCallLists, null, 2));
    fs.writeFileSync(path.join(DATA_DIR, 'records.json'), JSON.stringify(rollCallRecords, null, 2));
}

function generateCode() {
    const len = Math.floor(Math.random() * 7) + 6;
    let code = '';
    for (let i = 0; i < len; i++) code += Math.floor(Math.random() * 10);
    return code;
}

// ─── HTTP Server ────────────────────────────────────────

const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

    const parsed = url.parse(req.url, true);
    if (parsed.pathname.startsWith('/api/')) {
        handleAPI(req, res, parsed.pathname, parsed.query);
    } else {
        serveStatic(res, parsed.pathname);
    }
});

// ─── API Router ─────────────────────────────────────────

function handleAPI(req, res, pathname, query) {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
        let data = {};
        if (body) {
            try { data = JSON.parse(body); }
            catch (_) { return sendError(res, '无效的JSON数据'); }
        }

        try {
            switch (pathname) {
                case '/api/login':            return handleLogin(res, data);  // 登录
                case '/api/create-list':      return await handleCreateList(res, data);  // 创建列表
                case '/api/get-lists':        return await handleGetLists(res);  // 获取列表列表
                case '/api/get-list':         return await handleGetList(res, query);  // 获取列表详情
                case '/api/update-list':      return await handleUpdateList(res, data);  // 更新列表
                case '/api/delete-list':      return await handleDeleteList(res, data);  // 删除列表
                case '/api/roll-call':        return await handleRollCall(req, res, data);  // 打卡
                case '/api/get-records':      return await handleGetRecords(res);  // 获取打卡记录
                case '/api/face-recognition': return await handleFaceRecognition(res, data);  // 人脸识别
                case '/api/face-register':    return await handleFaceRegister(res, data);  // 人脸注册
                case '/api/face-status':      return await handleFaceStatus(res, query);  // 人脸状态查询
                default:                      return sendError(res, '未知的API路径', 404);  // 未知路径
            }
        } catch (err) {
            console.error('[API Error]', err);
            sendError(res, '服务器内部错误', 500);
        }
    });
}

// ─── Handlers ───────────────────────────────────────────

function handleLogin(res, data) {
    const { username, password } = data;
    if (username === 'admin' && password === 'admin123') {
        sendSuccess(res, { token: 'admin-token-' + Date.now() });
    } else {
        sendError(res, '用户名或密码错误', 401);
    }
}

async function handleCreateList(res, data) {
    const { name, members } = data;
    if (!name || !members || !Array.isArray(members)) {
        return sendError(res, '参数错误');
    }

    const id = Date.now();
    const code = generateCode();
    const createdAt = new Date().toLocaleString();

    const newList = {
        id, name, code,
        members: members.map(n => ({ name: n, completed: false, timestamp: null })),
        createdAt
    };

    if (useDB) {
        await db.createList(id, name, code, members, createdAt);
    } else {
        rollCallLists.push(newList);
        saveFileData();
    }

    if (useFace) {
        try { await face.createGroup(code); }
        catch (err) { console.warn('[Face] Auto-create group failed:', err.message); }
    }

    sendSuccess(res, newList);
}

async function handleGetLists(res) {
    if (useDB) {
        sendSuccess(res, await db.getLists());
    } else {
        sendSuccess(res, rollCallLists);
    }
}

async function handleGetList(res, query) {
    const code = query.code;

    if (useDB) {
        const list = await db.getListByCode(code);
        if (list) sendSuccess(res, list);
        else sendError(res, '名单不存在', 404);
    } else {
        const list = rollCallLists.find(l => l.code === code);
        if (list) sendSuccess(res, list);
        else sendError(res, '名单不存在', 404);
    }
}

async function handleUpdateList(res, data) {
    const { id, name, members } = data;

    if (useDB) {
        const existing = await db.getListById(id);
        if (!existing) return sendError(res, '名单不存在', 404);
        await db.updateList(id, name, members);
        const updated = await db.getListById(id);
        sendSuccess(res, updated);
    } else {
        const list = rollCallLists.find(l => l.id === id);
        if (!list) return sendError(res, '名单不存在', 404);
        if (name) list.name = name;
        if (members && Array.isArray(members)) {
            list.members = members.map(memberName => {
                const existing = list.members.find(m => m.name === memberName);
                return existing || { name: memberName, completed: false, timestamp: null };
            });
        }
        saveFileData();
        sendSuccess(res, list);
    }
}

async function handleDeleteList(res, data) {
    const { id } = data;

    let listCode = null;
    if (useDB) {
        const existing = await db.getListById(id);
        if (existing) listCode = existing.code;
        await db.deleteList(id);
    } else {
        const index = rollCallLists.findIndex(l => l.id === id);
        if (index === -1) return sendError(res, '名单不存在', 404);
        listCode = rollCallLists[index].code;
        rollCallLists.splice(index, 1);
        saveFileData();
    }

    if (useFace && listCode) {
        try { await face.deleteGroup(listCode); }
        catch (err) { console.warn('[Face] Auto-delete group failed:', err.message); }
    }

    sendSuccess(res, { message: '删除成功' });
}

async function handleRollCall(req, res, data) {
    const { code, name, fingerprint } = data;
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
    const timestamp = new Date().toLocaleString();

    if (useDB) {
        const list = await db.getListByCode(code);
        if (!list) return sendError(res, '名单不存在', 404);
        const member = list.members.find(m => m.name === name);
        if (!member) return sendError(res, '成员不存在', 404);
        if (member.completed) return sendError(res, '该成员已点名');

        const updated = await db.rollCallMember(code, name, timestamp);
        if (!updated) return sendError(res, '点名失败');

        await db.addRecord(name, list.name, code, timestamp, clientIp, fingerprint || null);
        sendSuccess(res, { message: '点名成功', member: { name, completed: true, timestamp } });
    } else {
        const list = rollCallLists.find(l => l.code === code);
        if (!list) return sendError(res, '名单不存在', 404);
        const member = list.members.find(m => m.name === name);
        if (!member) return sendError(res, '成员不存在', 404);
        if (member.completed) return sendError(res, '该成员已点名');

        member.completed = true;
        member.timestamp = timestamp;
        rollCallRecords.push({ name, listName: list.name, code, timestamp, ip: clientIp, fingerprint: fingerprint || null });
        saveFileData();
        sendSuccess(res, { message: '点名成功', member });
    }
}

async function handleGetRecords(res) {
    if (useDB) {
        sendSuccess(res, await db.getRecords());
    } else {
        sendSuccess(res, rollCallRecords);
    }
}

// ─── Face Recognition Handlers ──────────────────────────

function stripBase64Prefix(dataUrl) {
    if (dataUrl.startsWith('data:')) {
        return dataUrl.split(',')[1];
    }
    return dataUrl;
}

async function handleFaceRecognition(res, data) {
    if (!useFace) return sendError(res, '人脸识别服务未启用，请配置百度云凭证');

    const { image, listCode } = data;
    if (!image || !listCode) return sendError(res, '缺少 image 或 listCode');

    const imageB64 = stripBase64Prefix(image);
    const result = await face.searchFace(listCode, imageB64);

    if (result) {
        sendSuccess(res, { name: result.name, score: result.score, needRegister: false });
    } else {
        sendSuccess(res, { name: null, score: 0, needRegister: true });
    }
}

async function handleFaceRegister(res, data) {
    if (!useFace) return sendError(res, '人脸识别服务未启用，请配置百度云凭证');

    const { image, listCode, name } = data;
    if (!image || !listCode || !name) return sendError(res, '缺少 image、listCode 或 name');

    const imageB64 = stripBase64Prefix(image);
    const result = await face.registerFace(listCode, name, imageB64);

    if (useDB) {
        try { await db.setFaceRegistered(listCode, name); }
        catch (err) { console.warn('[Face] setFaceRegistered DB error:', err.message); }
    }

    sendSuccess(res, { message: '人脸注册成功', faceToken: result.faceToken });
}

async function handleFaceStatus(res, query) {
    sendSuccess(res, { enabled: useFace });
}

// ─── Static Files ───────────────────────────────────────

function serveStatic(res, pathname) {
    let filePath = pathname === '/' ? '/index.html' : pathname;
    filePath = path.join(__dirname, 'public', filePath);

    const ext = path.extname(filePath);
    const types = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon'
    };
    const contentType = types[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(err.code === 'ENOENT' ? 404 : 500);
            res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
        }
    });
}

// ─── Response Helpers ───────────────────────────────────

function sendSuccess(res, data) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data }));
}

function sendError(res, message, code = 400) {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: false, error: message }));
}

// ─── Startup ────────────────────────────────────────────

async function start() {
    try {
        db = require('./db');
        await db.initDatabase();
        useDB = true;
        console.log('[Storage] MariaDB connected');
    } catch (err) {
        console.log('[Storage] MariaDB unavailable, using JSON files:', err.message);
        useDB = false;
        loadFileData();
    }

    try {
        face = require('./face');
        if (face.isConfigured()) {
            await face.getAccessToken();
            useFace = true;
            console.log('[Face] Baidu face recognition enabled');
        } else {
            console.log('[Face] Baidu credentials not configured, face recognition disabled');
        }
    } catch (err) {
        console.log('[Face] Face recognition unavailable:', err.message);
        useFace = false;
    }

    server.listen(PORT, () => {
        const storageMode = useDB ? 'MariaDB' : 'JSON file';
        const faceMode = useFace ? 'enabled' : 'disabled';
        console.log('='.repeat(50));
        console.log(`  Roll-call System Server`);
        console.log(`  Storage: ${storageMode}`);
        console.log(`  Face recognition: ${faceMode}`);
        console.log(`  http://localhost:${PORT}`);
        console.log(`  Admin:  http://localhost:${PORT}/admin.html`);
        console.log(`  User:   http://localhost:${PORT}/index.html`);
        console.log('='.repeat(50));
    });
}

start();
