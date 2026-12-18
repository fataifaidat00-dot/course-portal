const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { neon } = require('@neondatabase/serverless');

const sampleCourses = [
  ['CSC101', 'Introduction to Computing', 3, 'Computer Science', 100, 'First'],
  ['MTH101', 'Elementary Mathematics I', 3, 'Mathematics', 100, 'First'],
  ['GST101', 'Use of English', 2, 'General Studies', 100, 'First'],
  ['CSC201', 'Data Structures', 3, 'Computer Science', 200, 'First']
];

const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
const isTest = process.env.NODE_ENV === 'test';
let testDatabase;
let neonSql;
let initialization;

if (isTest) {
  const { PGlite } = require('@electric-sql/pglite');
  testDatabase = new PGlite();
}

async function query(text, params = []) {
  if (testDatabase) {
    const result = await testDatabase.query(text, params);
    return result.rows;
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('Set DATABASE_URL to your Neon PostgreSQL connection string.');
  }
  neonSql ||= neon(process.env.DATABASE_URL);
  return neonSql.query(text, params);
}

async function seedCourses() {
  const values = [];
  const placeholders = sampleCourses.map((course, index) => {
    const first = index * 6 + 1;
    values.push(...course);
    return `($${first}, $${first + 1}, $${first + 2}, $${first + 3}, $${first + 4}, $${first + 5})`;
  });
  await query(`
    INSERT INTO courses
      (course_code, title, credit_units, department, academic_level, semester)
    VALUES ${placeholders.join(', ')}
    ON CONFLICT (course_code) DO NOTHING
  `, values);
}

async function ensureBootstrapAdmin() {
  const name = process.env.ADMIN_NAME;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const supplied = [name, email, password].filter(Boolean).length;

  if (supplied === 0) {
    return;
  }
  if (supplied !== 3) {
    throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD together to create an administrator.');
  }
  if (password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('The bootstrap administrator needs a valid email and a password of at least 12 characters.');
  }

  const existing = await query('SELECT id FROM administrators WHERE email = $1', [email.trim().toLowerCase()]);
  if (existing.length) {
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await query(`
    INSERT INTO administrators (full_name, email, password_hash)
    VALUES ($1, $2, $3)
    ON CONFLICT (email) DO NOTHING
  `, [name.trim(), email.trim().toLowerCase(), passwordHash]);
}

async function initialize() {
  if (!initialization) {
    initialization = (async () => {
      if (testDatabase) {
        await testDatabase.exec(fs.readFileSync(schemaPath, 'utf8'));
      }
      await seedCourses();
      await ensureBootstrapAdmin();
    })();
  }
  return initialization;
}

async function migrateSchema() {
  const statements = fs.readFileSync(schemaPath, 'utf8')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await query(statement);
  }
}

async function close() {
  if (testDatabase) {
    await testDatabase.close();
  }
}

module.exports = {
  close,
  ensureBootstrapAdmin,
  initialize,
  migrateSchema,
  query,
  seedCourses
};
