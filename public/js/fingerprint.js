/**
 * Device fingerprint collection module
 * Generates a unique device signature from browser/hardware attributes
 */
class DeviceFingerprint {
    async collect() {
        const components = await Promise.all([
            this._userAgent(),
            this._screen(),
            this._timezone(),
            this._language(),
            this._platform(),
            this._colorDepth(),
            this._touchSupport(),
            this._canvasHash(),
            this._webglRenderer(),
            this._fonts(),
            this._plugins(),
            this._hardwareConcurrency(),
            this._deviceMemory(),
            this._connection(),
        ]);

        const raw = {};
        for (const c of components) {
            Object.assign(raw, c);
        }

        raw.hash = await this._hash(JSON.stringify(raw));
        return raw;
    }

    _userAgent() {
        return { ua: navigator.userAgent };
    }

    _screen() {
        return {
            screenW: screen.width,
            screenH: screen.height,
            availW: screen.availWidth,
            availH: screen.availHeight,
            pixelRatio: window.devicePixelRatio || 1
        };
    }

    _timezone() {
        let tz = '';
        try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) {}
        return { timezone: tz, tzOffset: new Date().getTimezoneOffset() };
    }

    _language() {
        return {
            lang: navigator.language || '',
            langs: (navigator.languages || []).join(',')
        };
    }

    _platform() {
        return { platform: navigator.platform || '' };
    }

    _colorDepth() {
        return { colorDepth: screen.colorDepth || 0 };
    }

    _touchSupport() {
        return {
            maxTouchPoints: navigator.maxTouchPoints || 0,
            touchEvent: 'ontouchstart' in window
        };
    }

    async _canvasHash() {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = 200;
            canvas.height = 50;
            const ctx = canvas.getContext('2d');

            ctx.textBaseline = 'top';
            ctx.font = '14px Arial';
            ctx.fillStyle = '#f60';
            ctx.fillRect(0, 0, 62, 20);
            ctx.fillStyle = '#069';
            ctx.fillText('FP:canvas,1.0', 2, 15);
            ctx.fillStyle = 'rgba(102,204,0,0.7)';
            ctx.fillText('FP:canvas,1.0', 4, 17);

            const dataUrl = canvas.toDataURL();
            const hash = await this._hash(dataUrl);
            return { canvasHash: hash };
        } catch (_) {
            return { canvasHash: '' };
        }
    }

    _webglRenderer() {
        try {
            const canvas = document.createElement('canvas');
            const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
            if (!gl) return { webglVendor: '', webglRenderer: '' };

            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            if (!ext) return { webglVendor: '', webglRenderer: '' };

            return {
                webglVendor: gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '',
                webglRenderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''
            };
        } catch (_) {
            return { webglVendor: '', webglRenderer: '' };
        }
    }

    _fonts() {
        const testFonts = ['monospace', 'sans-serif', 'serif', 'Arial', 'Courier New', 'Georgia', 'Times New Roman', 'Verdana', 'Microsoft YaHei', 'SimHei', 'SimSun'];
        const detected = [];

        try {
            const span = document.createElement('span');
            span.style.cssText = 'position:absolute;left:-9999px;font-size:72px;';
            span.textContent = 'mmmmmmmmlli';
            document.body.appendChild(span);

            const baseFonts = ['monospace', 'sans-serif', 'serif'];
            const baseWidths = {};
            for (const base of baseFonts) {
                span.style.fontFamily = base;
                baseWidths[base] = span.offsetWidth;
            }

            for (const font of testFonts) {
                for (const base of baseFonts) {
                    span.style.fontFamily = `'${font}', ${base}`;
                    if (span.offsetWidth !== baseWidths[base]) {
                        detected.push(font);
                        break;
                    }
                }
            }
            document.body.removeChild(span);
        } catch (_) {}

        return { fonts: detected.join(',') };
    }

    _plugins() {
        const plugins = [];
        try {
            for (let i = 0; i < Math.min(navigator.plugins.length, 20); i++) {
                plugins.push(navigator.plugins[i].name);
            }
        } catch (_) {}
        return { plugins: plugins.join(',') };
    }

    _hardwareConcurrency() {
        return { cores: navigator.hardwareConcurrency || 0 };
    }

    _deviceMemory() {
        return { memory: navigator.deviceMemory || 0 };
    }

    _connection() {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!conn) return { connType: '' };
        return { connType: conn.effectiveType || conn.type || '' };
    }

    async _hash(str) {
        try {
            const buf = new TextEncoder().encode(str);
            const digest = await crypto.subtle.digest('SHA-256', buf);
            return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (_) {
            let h = 0;
            for (let i = 0; i < str.length; i++) {
                h = ((h << 5) - h + str.charCodeAt(i)) | 0;
            }
            return 'fallback_' + Math.abs(h).toString(16);
        }
    }
}

window.deviceFingerprint = new DeviceFingerprint();
