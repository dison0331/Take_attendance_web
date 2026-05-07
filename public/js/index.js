let currentList = null;
let stream = null;

const inputSection = document.getElementById('inputSection');
const rollCallSection = document.getElementById('rollCallSection');
const enterForm = document.getElementById('enterForm');
const codeInput = document.getElementById('codeInput');
const scanQRBtn = document.getElementById('scanQRBtn');
const completedCount = document.getElementById('completedCount');
const totalCount = document.getElementById('totalCount');
const progressFill = document.getElementById('progressFill');
const memberListDisplay = document.getElementById('memberListDisplay');
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const startCameraBtn = document.getElementById('startCameraBtn');
const captureBtn = document.getElementById('captureBtn');
const stopCameraBtn = document.getElementById('stopCameraBtn');
const capturedPhoto = document.getElementById('capturedPhoto');
const photoPreview = document.getElementById('photoPreview');
const confirmPhotoBtn = document.getElementById('confirmPhotoBtn');
const retakeBtn = document.getElementById('retakeBtn');
const manualSelectList = document.getElementById('manualSelectList');
const manualRollCallBtn = document.getElementById('manualRollCallBtn');

document.addEventListener('DOMContentLoaded', async () => {
    const modeText = dataStorage.isServerMode ? '服务器模式' : '本地模式';
    const modeIndicator = document.getElementById('modeIndicator');

    await checkFaceStatus();

    if (modeIndicator) {
        const faceText = faceEnabled ? ' | 人脸识别: 已启用' : '';
        modeIndicator.textContent = `当前运行模式: ${modeText}${faceText}`;
        if (!dataStorage.isServerMode) {
            modeIndicator.textContent += ' (数据保存在浏览器本地)';
        }
    }

    const urlParams = new URLSearchParams(window.location.search);
    const codeFromUrl = urlParams.get('code');
    if (codeFromUrl) {
        codeInput.value = codeFromUrl;
        enterRollCall(codeFromUrl);
    }
});

enterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = codeInput.value.trim();
    enterRollCall(code);
});

async function enterRollCall(code) {
    try {
        currentList = await dataStorage.getList(code);

        inputSection.style.display = 'none';
        rollCallSection.style.display = 'block';

        updateProgress();
        renderMemberList();
        populateManualSelect();
    } catch (error) {
        alert('进入点名失败：' + error.message);
    }
}

let qrScanner = null;

scanQRBtn.addEventListener('click', () => {
    const modal = document.getElementById('qrScanModal');
    const status = document.getElementById('qrScanStatus');
    status.textContent = '正在启动摄像头...';
    status.style.color = '#667085';
    modal.style.display = 'flex';

    qrScanner = new Html5Qrcode('qrScanReader');
    qrScanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
            let code = null;
            try {
                const u = new URL(decodedText);
                code = u.searchParams.get('code');
            } catch (_) {
                if (/^\d{6,12}$/.test(decodedText.trim())) {
                    code = decodedText.trim();
                }
            }

            if (code) {
                stopQrScanner();
                codeInput.value = code;
                enterRollCall(code);
            } else {
                status.textContent = '无法识别该二维码，请扫描点名二维码';
                status.style.color = '#d92d20';
            }
        },
        () => {}
    ).then(() => {
        status.textContent = '请将二维码对准摄像头';
    }).catch((err) => {
        status.textContent = '无法访问摄像头，请检查权限';
        status.style.color = '#d92d20';
        console.error('QR Scanner error:', err);
    });
});

document.getElementById('closeQrScanBtn').addEventListener('click', stopQrScanner);

function stopQrScanner() {
    const modal = document.getElementById('qrScanModal');
    if (qrScanner) {
        qrScanner.stop().then(() => {
            qrScanner.clear();
            qrScanner = null;
        }).catch(() => { qrScanner = null; });
    }
    modal.style.display = 'none';
}

function updateProgress() {
    if (!currentList) return;

    const completed = currentList.members.filter(m => m.completed).length;
    const total = currentList.members.length;
    const percentage = total > 0 ? (completed / total * 100) : 0;

    completedCount.textContent = completed;
    totalCount.textContent = total;
    progressFill.style.width = percentage + '%';
}

function renderMemberList() {
    if (!currentList) return;

    memberListDisplay.innerHTML = currentList.members.map((member, index) => `
        <div class="member-item ${member.completed ? 'completed' : ''}">
            <span class="member-name">${member.name}</span>
            <span class="member-status ${member.completed ? 'status-completed' : 'status-pending'}">
                ${member.completed ? '已点名' : '未点名'}
            </span>
        </div>
    `).join('');
}

function populateManualSelect() {
    if (!currentList) return;

    const uncompletedMembers = currentList.members.filter(m => !m.completed);
    if (uncompletedMembers.length === 0) {
        manualSelectList.innerHTML = '<p style="color: #667085; font-size: 14px;">所有成员已点名完成</p>';
        return;
    }
    manualSelectList.innerHTML = uncompletedMembers.map(member => `
        <label class="member-checkbox-item">
            <input type="checkbox" value="${member.name}">
            <span>${member.name}</span>
        </label>
    `).join('');
}

startCameraBtn.addEventListener('click', async () => {
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
        });
        video.srcObject = stream;
        video.style.display = 'block';
        startCameraBtn.style.display = 'none';
        captureBtn.style.display = 'inline-flex';
        stopCameraBtn.style.display = 'inline-flex';
    } catch (err) {
        alert('无法访问摄像头，请检查权限设置');
        console.error(err);
    }
});

captureBtn.addEventListener('click', () => {
    const context = canvas.getContext('2d');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataURL = canvas.toDataURL('image/jpeg', 0.8);
    photoPreview.src = dataURL;

    capturedPhoto.style.display = 'block';
    video.style.display = 'none';
    captureBtn.style.display = 'none';
});

stopCameraBtn.addEventListener('click', () => {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }
    video.style.display = 'none';
    capturedPhoto.style.display = 'none';
    startCameraBtn.style.display = 'inline-flex';
    captureBtn.style.display = 'none';
    stopCameraBtn.style.display = 'none';
});

confirmPhotoBtn.addEventListener('click', async () => {
    const photoData = canvas.toDataURL('image/jpeg', 0.8);
    confirmPhotoBtn.disabled = true;
    confirmPhotoBtn.textContent = '识别中...';

    try {
        const result = await faceRecognition(photoData);

        if (result.name) {
            const score = result.score ? ` (置信度: ${result.score.toFixed(1)}%)` : '';
            await markAsCompleted(result.name);
            alert(`识别成功：${result.name}${score}`);
        } else {
            alert('未能在人脸库中匹配到成员，请使用手动点名');
        }
    } catch (error) {
        console.error('人脸识别失败:', error);
        alert('人脸识别服务暂不可用，请使用手动点名');
    } finally {
        confirmPhotoBtn.disabled = false;
        confirmPhotoBtn.textContent = '确认点名';
        capturedPhoto.style.display = 'none';
        if (stream) {
            video.style.display = 'block';
            captureBtn.style.display = 'inline-flex';
        }
    }
});

retakeBtn.addEventListener('click', () => {
    capturedPhoto.style.display = 'none';
    if (stream) {
        video.style.display = 'block';
        captureBtn.style.display = 'inline-flex';
    }
});

let faceEnabled = false;

async function checkFaceStatus() {
    if (!dataStorage.isServerMode) return;
    try {
        const resp = await fetch('/api/face-status');
        const result = await resp.json();
        faceEnabled = result.success && result.data.enabled;
    } catch (_) { faceEnabled = false; }
}

async function faceRecognition(imageBase64) {
    if (!dataStorage.isServerMode || !faceEnabled) {
        return { name: null };
    }

    try {
        const response = await fetch('/api/face-recognition', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: imageBase64, listCode: currentList.code })
        });
        const result = await response.json();
        if (result.success && result.data.name) {
            return { name: result.data.name, score: result.data.score };
        }
        return { name: null };
    } catch (error) {
        console.error('人脸识别接口调用失败:', error);
        return { name: null };
    }
}

manualRollCallBtn.addEventListener('click', async () => {
    const checkboxes = manualSelectList.querySelectorAll('input[type="checkbox"]:checked');
    if (checkboxes.length === 0) {
        alert('请至少选择一个姓名');
        return;
    }
    
    const selectedNames = Array.from(checkboxes).map(cb => cb.value);
    let successCount = 0;
    let failCount = 0;
    
    for (const name of selectedNames) {
        try {
            let fp = null;
            try {
                fp = await window.deviceFingerprint.collect();
            } catch (_) {}
            
            await dataStorage.rollCall(currentList.code, name, fp);
            
            const member = currentList.members.find(m => m.name === name);
            if (member) {
                member.completed = true;
                member.timestamp = new Date().toLocaleString();
            }
            successCount++;
        } catch (error) {
            console.error(`${name} 点名失败:`, error);
            failCount++;
        }
    }
    
    updateProgress();
    renderMemberList();
    populateManualSelect();
    
    if (failCount === 0) {
        if (successCount > 1) {
            alert(`成功为 ${successCount} 人完成点名`);
        }
        const allCompleted = currentList.members.every(m => m.completed);
        if (allCompleted) {
            alert('点名完成！所有成员已点名');
        }
    } else {
        alert(`点名完成：成功 ${successCount} 人，失败 ${failCount} 人`);
    }
});

async function markAsCompleted(name) {
    try {
        let fp = null;
        try {
            fp = await window.deviceFingerprint.collect();
        } catch (_) {}

        await dataStorage.rollCall(currentList.code, name, fp);

        const member = currentList.members.find(m => m.name === name);
        if (member) {
            member.completed = true;
            member.timestamp = new Date().toLocaleString();
        }

        updateProgress();
        renderMemberList();
        populateManualSelect();

        const allCompleted = currentList.members.every(m => m.completed);
        if (allCompleted) {
            alert('点名完成！所有成员已点名');
        }
    } catch (error) {
        alert('点名失败：' + error.message);
    }
}
