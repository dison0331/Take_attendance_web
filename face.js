/**
 * Baidu Cloud Face Recognition module
 * Uses raw HTTPS calls — no extra npm dependencies needed.
 *
 * Required env vars: BAIDU_APP_ID, BAIDU_API_KEY, BAIDU_SECRET_KEY
 */

const https = require('https');
const querystring = require('querystring');

const APP_ID = process.env.BAIDU_APP_ID || '';
const API_KEY = process.env.BAIDU_API_KEY || '';
const SECRET_KEY = process.env.BAIDU_SECRET_KEY || '';

let cachedToken = null;
let tokenExpiry = 0;

// ─── HTTP helper ────────────────────────────────────────

function httpsRequest(urlStr, options = {}, postBody = null) {
    return new Promise((resolve, reject) => {
        const req = https.request(urlStr, options, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (_) { reject(new Error('Invalid JSON from Baidu API: ' + data.slice(0, 200))); }
            });
        });
        req.on('error', reject);
        req.setTimeout(15000, () => { req.destroy(new Error('Baidu API request timeout')); });
        if (postBody) req.write(postBody);
        req.end();
    });
}

// ─── Access Token ───────────────────────────────────────

async function getAccessToken() {
    if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

    if (!API_KEY || !SECRET_KEY) {
        throw new Error('百度云 API_KEY / SECRET_KEY 未配置');
    }

    const qs = querystring.stringify({
        grant_type: 'client_credentials',
        client_id: API_KEY,
        client_secret: SECRET_KEY
    });
    const url = `https://aip.baidubce.com/oauth/2.0/token?${qs}`;
    const result = await httpsRequest(url);

    if (!result.access_token) {
        throw new Error('获取百度 access_token 失败: ' + JSON.stringify(result));
    }

    cachedToken = result.access_token;
    tokenExpiry = Date.now() + (result.expires_in - 600) * 1000;
    console.log('[Face] Access token obtained, expires in', result.expires_in, 's');
    return cachedToken;
}

// ─── Baidu Face API wrappers ────────────────────────────

async function facePost(apiPath, body) {
    const token = await getAccessToken();
    const url = `https://aip.baidubce.com/rest/2.0/face/v3${apiPath}?access_token=${token}`;
    const payload = JSON.stringify(body);
    const result = await httpsRequest(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
        }
    }, payload);
    return result;
}

function nameToUserId(name) {
    return Buffer.from(name, 'utf8').toString('hex');
}

function userIdToName(userId) {
    return Buffer.from(userId, 'hex').toString('utf8');
}

function listCodeToGroupId(listCode) {
    return 'dm_' + listCode;
}

// ─── Public API ─────────────────────────────────────────

async function createGroup(listCode) {
    const groupId = listCodeToGroupId(listCode);
    const result = await facePost('/faceset/group/add', { group_id: groupId });
    if (result.error_code && result.error_code !== 0 && result.error_code !== 223101) {
        // 223101 = group already exists
        console.error('[Face] createGroup error:', result);
        throw new Error('创建人脸库分组失败: ' + (result.error_msg || JSON.stringify(result)));
    }
    console.log('[Face] Group created/exists:', groupId);
    return groupId;
}

async function deleteGroup(listCode) {
    const groupId = listCodeToGroupId(listCode);
    const result = await facePost('/faceset/group/delete', { group_id: groupId });
    if (result.error_code && result.error_code !== 0 && result.error_code !== 223100) {
        // 223100 = group not exist
        console.warn('[Face] deleteGroup warning:', result);
    }
    return result;
}

/**
 * Register a member's face.
 * @param {string} listCode  - roll-call list code
 * @param {string} name      - member name
 * @param {string} imageB64  - base64 image (no data:image/... prefix)
 */
async function registerFace(listCode, name, imageB64) {
    const groupId = listCodeToGroupId(listCode);
    const userId = nameToUserId(name);

    await createGroup(listCode);

    const result = await facePost('/faceset/user/add', {
        image: imageB64,
        image_type: 'BASE64',
        group_id: groupId,
        user_id: userId,
        user_info: name,
        quality_control: 'LOW',
        liveness_control: 'NONE'
    });

    if (result.error_code && result.error_code !== 0) {
        const msg = result.error_msg || JSON.stringify(result);
        console.error('[Face] registerFace error:', result);
        if (result.error_code === 222202) throw new Error('图片中未检测到人脸');
        if (result.error_code === 222203) throw new Error('图片中人脸过小，请靠近摄像头');
        if (result.error_code === 222204) throw new Error('图片模糊，请保持清晰');
        throw new Error('人脸注册失败: ' + msg);
    }

    console.log('[Face] Registered:', name, '→', groupId);
    return { faceToken: result.result?.face_token || null };
}

/**
 * Search a face in a list's group.
 * @param {string} listCode  - roll-call list code
 * @param {string} imageB64  - base64 image (no data:image/... prefix)
 * @returns {{ name: string, score: number } | null}
 */
async function searchFace(listCode, imageB64) {
    const groupId = listCodeToGroupId(listCode);

    const result = await facePost('/search', {
        image: imageB64,
        image_type: 'BASE64',
        group_id_list: groupId,
        quality_control: 'LOW',
        liveness_control: 'NONE',
        match_threshold: 70,
        max_user_num: 1
    });

    if (result.error_code === 222207 || result.error_code === 223100) {
        // 222207 = no face found in image; 223100 = group not exist
        return null;
    }
    if (result.error_code === 222202) return null; // no face in photo

    if (result.error_code && result.error_code !== 0) {
        console.error('[Face] searchFace error:', result);
        throw new Error('人脸搜索失败: ' + (result.error_msg || ''));
    }

    const userList = result.result?.user_list;
    if (!userList || userList.length === 0) return null;

    const top = userList[0];
    const name = top.user_info || userIdToName(top.user_id);
    return { name, score: top.score };
}

/**
 * Check whether a member's face is registered.
 */
async function isFaceRegistered(listCode, name) {
    const groupId = listCodeToGroupId(listCode);
    const userId = nameToUserId(name);

    const result = await facePost('/faceset/user/get', {
        group_id: groupId,
        user_id: userId
    });

    if (result.error_code && result.error_code !== 0) return false;
    const faceList = result.result?.face_list;
    return Array.isArray(faceList) && faceList.length > 0;
}

function isConfigured() {
    return !!(API_KEY && SECRET_KEY);
}

module.exports = {
    isConfigured,
    getAccessToken,
    createGroup,
    deleteGroup,
    registerFace,
    searchFace,
    isFaceRegistered,
    listCodeToGroupId,
    nameToUserId,
    userIdToName
};
