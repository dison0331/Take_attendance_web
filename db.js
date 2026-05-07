/**
 * MariaDB database module
 * Handles connection pooling, table initialization, and CRUD operations
 */

const mariadb = require('mariadb');

const DB_CONFIG = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'dianming',
    connectionLimit: 10,
    charset: 'utf8mb4'
};

let pool = null;

async function getPool() {
    if (pool) return pool;
    pool = mariadb.createPool(DB_CONFIG);
    return pool;
}

async function initDatabase() {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();

        await conn.query(`
            CREATE TABLE IF NOT EXISTS lists (
                id BIGINT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                code VARCHAR(20) NOT NULL UNIQUE,
                created_at VARCHAR(50) NOT NULL,
                INDEX idx_code (code)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS members (
                id INT AUTO_INCREMENT PRIMARY KEY,
                list_id BIGINT NOT NULL,
                name VARCHAR(255) NOT NULL,
                completed BOOLEAN DEFAULT FALSE,
                timestamp VARCHAR(50) DEFAULT NULL,
                face_registered BOOLEAN DEFAULT FALSE,
                INDEX idx_list_id (list_id),
                FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        try {
            await conn.query('ALTER TABLE members ADD COLUMN face_registered BOOLEAN DEFAULT FALSE');
        } catch (_) { /* column already exists */ }

        await conn.query(`
            CREATE TABLE IF NOT EXISTS records (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                list_name VARCHAR(255) NOT NULL,
                code VARCHAR(20) NOT NULL,
                timestamp VARCHAR(50) NOT NULL,
                ip VARCHAR(100) DEFAULT '',
                fingerprint JSON DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_code (code),
                INDEX idx_list_name (list_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        console.log('[DB] MariaDB tables initialized');
    } finally {
        if (conn) conn.release();
    }
}

async function createList(id, name, code, members, createdAt) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        await conn.beginTransaction();

        await conn.query(
            'INSERT INTO lists (id, name, code, created_at) VALUES (?, ?, ?, ?)',
            [id, name, code, createdAt]
        );

        if (members && members.length > 0) {
            const values = members.map(m => [id, m]);
            await conn.batch(
                'INSERT INTO members (list_id, name) VALUES (?, ?)',
                values
            );
        }

        await conn.commit();
    } catch (err) {
        if (conn) await conn.rollback();
        throw err;
    } finally {
        if (conn) conn.release();
    }
}

async function getLists() {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const lists = await conn.query('SELECT id, name, code, created_at FROM lists ORDER BY id DESC');

        const result = [];
        for (const list of lists) {
            const members = await conn.query(
                'SELECT name, completed, timestamp, face_registered FROM members WHERE list_id = ? ORDER BY id',
                [list.id]
            );
            result.push({
                id: Number(list.id),
                name: list.name,
                code: list.code,
                createdAt: list.created_at,
                members: members.map(m => ({
                    name: m.name,
                    completed: !!m.completed,
                    timestamp: m.timestamp,
                    faceRegistered: !!m.face_registered
                }))
            });
        }
        return result;
    } finally {
        if (conn) conn.release();
    }
}

async function getListByCode(code) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const rows = await conn.query('SELECT id, name, code, created_at FROM lists WHERE code = ?', [code]);
        if (rows.length === 0) return null;

        const list = rows[0];
        const members = await conn.query(
            'SELECT name, completed, timestamp, face_registered FROM members WHERE list_id = ? ORDER BY id',
            [list.id]
        );
        return {
            id: Number(list.id),
            name: list.name,
            code: list.code,
            createdAt: list.created_at,
            members: members.map(m => ({
                name: m.name,
                completed: !!m.completed,
                timestamp: m.timestamp,
                faceRegistered: !!m.face_registered
            }))
        };
    } finally {
        if (conn) conn.release();
    }
}

async function getListById(id) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const rows = await conn.query('SELECT id, name, code, created_at FROM lists WHERE id = ?', [id]);
        if (rows.length === 0) return null;

        const list = rows[0];
        const members = await conn.query(
            'SELECT name, completed, timestamp, face_registered FROM members WHERE list_id = ? ORDER BY id',
            [list.id]
        );
        return {
            id: Number(list.id),
            name: list.name,
            code: list.code,
            createdAt: list.created_at,
            members: members.map(m => ({
                name: m.name,
                completed: !!m.completed,
                timestamp: m.timestamp,
                faceRegistered: !!m.face_registered
            }))
        };
    } finally {
        if (conn) conn.release();
    }
}

async function updateList(id, name, members) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        await conn.beginTransaction();

        if (name) {
            await conn.query('UPDATE lists SET name = ? WHERE id = ?', [name, id]);
        }

        if (members && Array.isArray(members)) {
            const existing = await conn.query(
                'SELECT name, completed, timestamp FROM members WHERE list_id = ?',
                [id]
            );
            const existingMap = {};
            for (const m of existing) {
                existingMap[m.name] = m;
            }

            await conn.query('DELETE FROM members WHERE list_id = ?', [id]);

            const values = members.map(memberName => {
                const prev = existingMap[memberName];
                return [id, memberName, prev ? !!prev.completed : false, prev ? prev.timestamp : null];
            });
            await conn.batch(
                'INSERT INTO members (list_id, name, completed, timestamp) VALUES (?, ?, ?, ?)',
                values
            );
        }

        await conn.commit();
    } catch (err) {
        if (conn) await conn.rollback();
        throw err;
    } finally {
        if (conn) conn.release();
    }
}

async function deleteList(id) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        await conn.query('DELETE FROM lists WHERE id = ?', [id]);
    } finally {
        if (conn) conn.release();
    }
}

async function rollCallMember(code, memberName, timestamp) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const lists = await conn.query('SELECT id FROM lists WHERE code = ?', [code]);
        if (lists.length === 0) return false;

        const listId = lists[0].id;
        const result = await conn.query(
            'UPDATE members SET completed = TRUE, timestamp = ? WHERE list_id = ? AND name = ? AND completed = FALSE',
            [timestamp, listId, memberName]
        );
        return result.affectedRows > 0;
    } finally {
        if (conn) conn.release();
    }
}

async function addRecord(name, listName, code, timestamp, ip, fingerprint) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        await conn.query(
            'INSERT INTO records (name, list_name, code, timestamp, ip, fingerprint) VALUES (?, ?, ?, ?, ?, ?)',
            [name, listName, code, timestamp, ip || '', fingerprint ? JSON.stringify(fingerprint) : null]
        );
    } finally {
        if (conn) conn.release();
    }
}

async function getRecords() {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const rows = await conn.query(
            'SELECT name, list_name, code, timestamp, ip, fingerprint FROM records ORDER BY id DESC'
        );
        return rows.map(r => ({
            name: r.name,
            listName: r.list_name,
            code: r.code,
            timestamp: r.timestamp,
            ip: r.ip || '',
            fingerprint: r.fingerprint ? (typeof r.fingerprint === 'string' ? JSON.parse(r.fingerprint) : r.fingerprint) : null
        }));
    } finally {
        if (conn) conn.release();
    }
}

async function setFaceRegistered(listCode, memberName) {
    const p = await getPool();
    let conn;
    try {
        conn = await p.getConnection();
        const lists = await conn.query('SELECT id FROM lists WHERE code = ?', [listCode]);
        if (lists.length === 0) return false;
        const listId = lists[0].id;
        const result = await conn.query(
            'UPDATE members SET face_registered = TRUE WHERE list_id = ? AND name = ?',
            [listId, memberName]
        );
        return result.affectedRows > 0;
    } finally {
        if (conn) conn.release();
    }
}

async function closePool() {
    if (pool) {
        await pool.end();
        pool = null;
    }
}

module.exports = {
    initDatabase,
    createList,
    getLists,
    getListByCode,
    getListById,
    updateList,
    deleteList,
    rollCallMember,
    addRecord,
    getRecords,
    setFaceRegistered,
    closePool
};
