const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');

const filePath = path.resolve(__dirname, '..', process.env.DATABASE_PATH || './database/portal.sqlite');
fs.mkdirSync(path.dirname(filePath), { recursive: true });

const db = new Database(filePath);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
db.exec(fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8'));

const sampleCourses = [
  ['CSC101', 'Introduction to Computing', 3, 'Computer Science', 100, 'First'],
  ['MTH101', 'Elementary Mathematics I', 3, 'Mathematics', 100, 'First'],
  ['GST101', 'Use of English', 2, 'General Studies', 100, 'First'],
  ['CSC201', 'Data Structures', 3, 'Computer Science', 200, 'First']
];

const insertCourse = db.prepare(`
  INSERT OR IGNORE INTO courses
    (course_code, title, credit_units, department, academic_level, semester)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const seedCourses = db.transaction((courses) => {
  for (const course of courses) {
    insertCourse.run(...course);
  }
});

seedCourses(sampleCourses);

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

  const existingAdmin = db.prepare('SELECT id FROM administrators WHERE email = ?').get(email.trim());
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(password, 12);
    db.prepare(`
      INSERT INTO administrators (full_name, email, password_hash)
      VALUES (?, ?, ?)
    `).run(name.trim(), email.trim().toLowerCase(), passwordHash);
  }
}

module.exports = db;
module.exports.filePath = filePath;
module.exports.ensureBootstrapAdmin = ensureBootstrapAdmin;
