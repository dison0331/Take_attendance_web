#!/bin/bash
set -e

echo "======================================"
echo "  Roll-Call System Linux Deploy"
echo "======================================"
echo ""

cd "$(dirname "$0")"
PROJECT_DIR="$(pwd)"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

ok()   { echo -e "  ${GREEN}[OK]${NC} $1"; }
warn() { echo -e "  ${YELLOW}[!]${NC} $1"; }
fail() { echo -e "  ${RED}[ERROR]${NC} $1"; exit 1; }

# ─── 1. Node.js ──────────────────────────────────────────
echo "[1/6] Check Node.js ..."
if command -v node &>/dev/null; then
    ok "Node.js $(node --version)"
else
    warn "Node.js not found, installing via NodeSource ..."
    if command -v apt-get &>/dev/null; then
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
        sudo apt-get install -y nodejs
    elif command -v yum &>/dev/null; then
        curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo -E bash -
        sudo yum install -y nodejs
    elif command -v dnf &>/dev/null; then
        curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo -E bash -
        sudo dnf install -y nodejs
    else
        fail "Unsupported package manager. Please install Node.js 20 manually."
    fi
    ok "Node.js $(node --version) installed"
fi
echo ""

# ─── 2. MariaDB ──────────────────────────────────────────
echo "[2/6] Check MariaDB ..."
if command -v mariadb &>/dev/null || command -v mysql &>/dev/null; then
    ok "MariaDB/MySQL client found"
else
    warn "MariaDB not found, installing ..."
    if command -v apt-get &>/dev/null; then
        sudo apt-get update -qq
        sudo apt-get install -y mariadb-server
        sudo systemctl enable mariadb
        sudo systemctl start mariadb
    elif command -v yum &>/dev/null; then
        sudo yum install -y mariadb-server
        sudo systemctl enable mariadb
        sudo systemctl start mariadb
    elif command -v dnf &>/dev/null; then
        sudo dnf install -y mariadb-server
        sudo systemctl enable mariadb
        sudo systemctl start mariadb
    else
        warn "Could not auto-install MariaDB. Server will use JSON fallback."
    fi
fi

DB_CMD=""
if command -v mariadb &>/dev/null; then DB_CMD="mariadb"; fi
if [ -z "$DB_CMD" ] && command -v mysql &>/dev/null; then DB_CMD="mysql"; fi

if [ -n "$DB_CMD" ]; then
    echo "  Creating database if not exists ..."
    sudo $DB_CMD -e "CREATE DATABASE IF NOT EXISTS dianming CHARACTER SET utf8mb4;" 2>/dev/null && \
        ok "Database 'dianming' ready" || \
        warn "Could not create database (may need password config)"
fi
echo ""

# ─── 3. npm install ───────────────────────────────────────
echo "[3/6] Install npm dependencies ..."
npm install --production
ok "Dependencies installed"
echo ""

# ─── 4. Environment config ───────────────────────────────
echo "[4/6] Environment config ..."
if [ ! -f ".env" ]; then
    if [ -f ".env.example" ]; then
        cp .env.example .env
        warn "Created .env from .env.example — edit DB_PASSWORD if needed"
    else
        warn "No .env file. Using default config (localhost, root, no password)"
    fi
else
    ok ".env file exists"
fi

# Source .env if present
if [ -f ".env" ]; then
    set -a
    source .env
    set +a
fi

mkdir -p data
echo ""

# ─── 5. Check files ──────────────────────────────────────
echo "[5/6] Check project files ..."
MISSING=0
for f in server.js db.js public/index.html public/admin.html public/js/storage.js; do
    if [ ! -f "$f" ]; then
        echo -e "  ${RED}[MISS]${NC} $f"
        MISSING=1
    fi
done
[ "$MISSING" = "1" ] && fail "Missing required files!"
ok "All files OK"
echo ""

# ─── 6. Start / Restart with systemd ─────────────────────
echo "[6/6] Setup systemd service ..."

SERVICE_FILE="/etc/systemd/system/rollcall.service"
sudo tee "$SERVICE_FILE" > /dev/null <<EOF
[Unit]
Description=Roll-Call Attendance System
After=network.target mariadb.service

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=$PROJECT_DIR
ExecStart=$(which node) server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
$([ -n "$DB_HOST" ] && echo "Environment=DB_HOST=$DB_HOST")
$([ -n "$DB_PORT" ] && echo "Environment=DB_PORT=$DB_PORT")
$([ -n "$DB_USER" ] && echo "Environment=DB_USER=$DB_USER")
$([ -n "$DB_PASSWORD" ] && echo "Environment=DB_PASSWORD=$DB_PASSWORD")
$([ -n "$DB_NAME" ] && echo "Environment=DB_NAME=$DB_NAME")
$([ -n "$PORT" ] && echo "Environment=PORT=$PORT")

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable rollcall
sudo systemctl restart rollcall

sleep 2

if sudo systemctl is-active --quiet rollcall; then
    ok "Service running"
else
    warn "Service may have failed. Check: journalctl -u rollcall -n 20"
fi

LISTEN_PORT="${PORT:-3000}"
LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")

echo ""
echo "======================================"
echo "  Deploy OK!"
echo "======================================"
echo ""
echo "  URL:   http://${LOCAL_IP}:${LISTEN_PORT}"
echo "  Admin: http://${LOCAL_IP}:${LISTEN_PORT}/admin.html"
echo "  User:  http://${LOCAL_IP}:${LISTEN_PORT}/index.html"
echo ""
echo "  Service commands:"
echo "    sudo systemctl status rollcall"
echo "    sudo systemctl restart rollcall"
echo "    sudo journalctl -u rollcall -f"
echo ""
echo "  Firewall (if needed):"
echo "    sudo ufw allow ${LISTEN_PORT}/tcp"
echo "    # or: sudo firewall-cmd --add-port=${LISTEN_PORT}/tcp --permanent"
echo "======================================"
