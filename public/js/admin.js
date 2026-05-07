let isLoggedIn = sessionStorage.getItem('isAdminLoggedIn') === 'true';
let authToken = sessionStorage.getItem('authToken') || '';

const loginSection = document.getElementById('loginSection');
const adminPanel = document.getElementById('adminPanel');
const loginForm = document.getElementById('loginForm');
const logoutBtn = document.getElementById('logoutBtn');
const createListForm = document.getElementById('createListForm');
const rollCallListsDiv = document.getElementById('rollCallLists');
const rollCallRecordsDiv = document.getElementById('rollCallRecords');
const qrModal = document.getElementById('qrModal');
const qrCodeDiv = document.getElementById('qrCode');
const rollCallCodeSpan = document.getElementById('rollCallCode');

document.addEventListener('DOMContentLoaded', () => {
    const modeText = dataStorage.isServerMode ? '服务器模式' : '本地模式';
    const modeIndicator = document.getElementById('modeIndicator');

    if (modeIndicator) {
        modeIndicator.textContent = `当前运行模式: ${modeText}`;
        if (!dataStorage.isServerMode) {
            modeIndicator.textContent += ' (数据保存在浏览器本地)';
        }
    }

    if (isLoggedIn) {
        showAdminPanel();
        loadLists();
        loadRecords();
    }
});

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;

    try {
        const result = await dataStorage.login(username, password);

        isLoggedIn = true;
        authToken = result.token;
        sessionStorage.setItem('isAdminLoggedIn', 'true');
        sessionStorage.setItem('authToken', authToken);

        showAdminPanel();
        await loadLists();
        await loadRecords();
    } catch (error) {
        alert('登录失败：' + error.message);
    }
});

logoutBtn.addEventListener('click', () => {
    isLoggedIn = false;
    authToken = '';
    sessionStorage.removeItem('isAdminLoggedIn');
    sessionStorage.removeItem('authToken');
    loginSection.style.display = 'flex';
    adminPanel.style.display = 'none';
});

function showAdminPanel() {
    loginSection.style.display = 'none';
    adminPanel.style.display = 'flex';
}

async function loadLists() {
    try {
        const lists = await dataStorage.getLists();
        renderLists(lists);
    } catch (error) {
        console.error('加载列表失败:', error);
        rollCallListsDiv.innerHTML = '<p style="color: #d92d20;">加载失败：' + error.message + '</p>';
    }
}

async function loadRecords() {
    try {
        const records = await dataStorage.getRecords();
        renderRecords(records);
    } catch (error) {
        console.error('加载记录失败:', error);
        rollCallRecordsDiv.innerHTML = '<p style="color: #d92d20;">加载失败：' + error.message + '</p>';
    }
}

createListForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const listName = document.getElementById('listName').value;
    const memberListText = document.getElementById('memberList').value;
    const members = memberListText.split('\n').filter(name => name.trim() !== '').map(name => name.trim());

    try {
        const newList = await dataStorage.createList(listName, members);
        createListForm.reset();
        await loadLists();
        showQRCode(newList);
    } catch (error) {
        alert('创建失败：' + error.message);
    }
});

function showQRCode(list) {
    qrModal.style.display = 'block';
    rollCallCodeSpan.textContent = list.code;

    let url;
    if (dataStorage.isServerMode) {
        url = `${window.location.origin}${window.location.pathname.replace('admin.html', 'index.html')}?code=${list.code}`;
    } else {
        url = `index.html?code=${list.code}`;
    }

    qrCodeDiv.innerHTML = '';

    try {
        new QRCode(qrCodeDiv, {
            text: url,
            width: 200,
            height: 200,
            colorDark: '#1d2939',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
        });
    } catch (error) {
        console.error('二维码生成错误:', error);
        qrCodeDiv.innerHTML = '<p style="color: #d92d20; font-size: 14px;">二维码生成失败</p>';
    }
}

document.querySelector('.close').addEventListener('click', () => {
    qrModal.style.display = 'none';
});

window.addEventListener('click', (e) => {
    if (e.target === qrModal) {
        qrModal.style.display = 'none';
    }
});

function renderLists(lists) {
    if (!lists || lists.length === 0) {
        rollCallListsDiv.innerHTML = '<p>暂无点名列表</p>';
        return;
    }

    rollCallListsDiv.innerHTML = lists.map(list => `
        <div class="list-item">
            <div class="list-item-header">
                <span class="list-item-title">${list.name}</span>
                <span class="list-item-code">编号：${list.code}</span>
            </div>
            <p>创建时间：${list.createdAt}</p>
            <p>成员数：${list.members.length} | 已点名：${list.members.filter(m => m.completed).length}</p>
            <div class="list-item-actions">
                <button class="btn btn-primary btn-sm" onclick="showQRCodeById(${list.id})">查看二维码</button>
                <button class="btn btn-danger btn-sm" onclick="deleteList(${list.id})">删除</button>
            </div>
        </div>
    `).join('');
}

async function showQRCodeById(id) {
    try {
        const lists = await dataStorage.getLists();
        const list = lists.find(l => l.id === id);
        if (list) {
            showQRCode(list);
        }
    } catch (error) {
        alert('获取列表失败：' + error.message);
    }
}

async function deleteList(id) {
    if (confirm('确定要删除这个点名名单吗？')) {
        try {
            await dataStorage.deleteList(id);
            await loadLists();
        } catch (error) {
            alert('删除失败：' + error.message);
        }
    }
}

function renderRecords(records) {
    if (!records || records.length === 0) {
        rollCallRecordsDiv.innerHTML = '<p>暂无点名记录</p>';
        return;
    }

    const grouped = {};
    for (const record of records) {
        const key = record.listName || '未知名单';
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(record);
    }

    const listNames = Object.keys(grouped);
    let globalIdx = 0;

    rollCallRecordsDiv.innerHTML = listNames.map((listName, gi) => {
        const items = grouped[listName];
        const itemsHtml = items.map(record => {
            const idx = globalIdx++;
            return renderSingleRecord(record, idx);
        }).join('');

        return `
            <div class="record-group">
                <div class="record-group-header" onclick="toggleRecordGroup(${gi})">
                    <div class="record-group-title">
                        <svg class="record-group-arrow" id="groupArrow_${gi}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                        <span>${listName}</span>
                        <span class="badge badge-blue">${items.length} 条记录</span>
                    </div>
                </div>
                <div class="record-group-body" id="recordGroup_${gi}">
                    ${itemsHtml}
                </div>
            </div>`;
    }).join('');
}

function renderSingleRecord(record, idx) {
    const fp = record.fingerprint;
    const hasFingerprint = fp && typeof fp === 'object';
    const fpHash = hasFingerprint ? (fp.hash || '').substring(0, 16) : '';
    const ip = record.ip || '';

    let fpDetailHtml = '';
    if (hasFingerprint) {
        fpDetailHtml = `
            <div class="fp-detail" id="fpDetail_${idx}" style="display:none;">
                <div class="fp-grid">
                    ${fpField('特征哈希', fp.hash)}
                    ${fpField('IP 地址', ip)}
                    ${fpField('UA', fp.ua)}
                    ${fpField('平台', fp.platform)}
                    ${fpField('屏幕', fp.screenW && fp.screenH ? `${fp.screenW}x${fp.screenH} @${fp.pixelRatio || 1}x` : '')}
                    ${fpField('时区', fp.timezone)}
                    ${fpField('语言', fp.lang)}
                    ${fpField('CPU核心', fp.cores)}
                    ${fpField('内存', fp.memory ? fp.memory + ' GB' : '')}
                    ${fpField('色深', fp.colorDepth)}
                    ${fpField('触控', fp.maxTouchPoints !== undefined ? `${fp.maxTouchPoints} 点` : '')}
                    ${fpField('WebGL', fp.webglRenderer)}
                    ${fpField('Canvas哈希', fp.canvasHash)}
                    ${fpField('网络', fp.connType)}
                    ${fpField('字体', fp.fonts)}
                </div>
            </div>`;
    }

    return `
        <div class="record-item">
            <div class="record-header">
                <span class="record-name">${record.name}</span>
                <span class="record-time">${record.timestamp}</span>
            </div>
            <p>编号：${record.code}</p>
            ${ip ? `<p>IP：${ip}</p>` : ''}
            ${hasFingerprint ? `
                <div class="fp-summary">
                    <span class="badge badge-blue fp-hash-badge" title="${fp.hash || ''}">${fpHash}…</span>
                    <button class="btn btn-secondary btn-sm fp-toggle-btn" onclick="toggleFingerprint(${idx})">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        查看特征码
                    </button>
                </div>
                ${fpDetailHtml}
            ` : ''}
        </div>`;
}

function fpField(label, value) {
    if (!value && value !== 0) return '';
    const display = String(value).length > 80 ? String(value).substring(0, 80) + '…' : String(value);
    return `<div class="fp-field"><span class="fp-label">${label}</span><span class="fp-value" title="${String(value).replace(/"/g, '&quot;')}">${display}</span></div>`;
}

function toggleFingerprint(idx) {
    const el = document.getElementById('fpDetail_' + idx);
    if (!el) return;
    const isHidden = el.style.display === 'none';
    el.style.display = isHidden ? 'block' : 'none';
    const btn = el.previousElementSibling.querySelector('.fp-toggle-btn');
    if (btn) {
        btn.innerHTML = isHidden
            ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> 收起特征码'
            : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> 查看特征码';
    }
}

function toggleRecordGroup(gi) {
    const body = document.getElementById('recordGroup_' + gi);
    const arrow = document.getElementById('groupArrow_' + gi);
    if (!body) return;
    const isHidden = body.style.display === 'none';
    body.style.display = isHidden ? 'block' : 'none';
    if (arrow) arrow.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(-90deg)';
}

window.toggleFingerprint = toggleFingerprint;
window.toggleRecordGroup = toggleRecordGroup;
window.showQRCodeById = showQRCodeById;
window.deleteList = deleteList;
