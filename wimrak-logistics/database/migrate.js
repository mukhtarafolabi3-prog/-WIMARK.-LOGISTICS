const fs = require('fs');
const path = require('path');
const db = require('../config/database');

async function ensureColumn(table, column, definition) {
    const [rows] = await db.execute(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
    );

    if (!rows.length) {
        await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}

async function migrate() {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const statements = schema
        .split(';')
        .map(item => item.trim())
        .filter(Boolean);

    await db.execute(statements[0]);

    await db.execute(
        `ALTER TABLE users
         MODIFY COLUMN role ENUM('passenger', 'driver', 'admin')
         NOT NULL DEFAULT 'passenger'`
    );

    await ensureColumn(
        'users',
        'status',
        "ENUM('active', 'suspended') NOT NULL DEFAULT 'active'"
    );
    await ensureColumn('users', 'avatar_url', 'VARCHAR(500) NULL');

    for (const statement of statements.slice(1)) {
        await db.execute(statement);
    }

    const driverColumns = [
        ['verification_status', "ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending'"],
        ['verification_notes', 'TEXT NULL'],
        ['is_online', 'BOOLEAN NOT NULL DEFAULT FALSE'],
        ['date_of_birth', 'DATE NULL'],
        ['state', 'VARCHAR(100) NULL'],
        ['city', 'VARCHAR(100) NULL'],
        ['address', 'TEXT NULL'],
        ['profile_photo_url', 'VARCHAR(500) NULL'],
        ['licence_number', 'VARCHAR(100) NULL'],
        ['licence_expiry', 'DATE NULL'],
        ['licence_document_url', 'VARCHAR(500) NULL'],
        ['current_latitude', 'DECIMAL(10,7) NULL'],
        ['current_longitude', 'DECIMAL(10,7) NULL'],
        ['location_updated_at', 'TIMESTAMP NULL'],
        ['updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP']
    ];

    for (const [column, definition] of driverColumns) {
        await ensureColumn('drivers', column, definition);
    }

    console.log('WIMRAK database migration completed.');
}

migrate()
    .then(() => db.end())
    .catch(async error => {
        console.error('Migration failed:', error.message);
        await db.end();
        process.exit(1);
    });
