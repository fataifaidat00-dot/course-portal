const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const Database = require('better-sqlite3');
const SQLiteSessionStore = require('../config/sqlite-session-store');

const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');

function openDatabase(filePath) {
  const database = new Database(filePath);
  database.pragma('foreign_keys = ON');
  database.exec(schema);
  return database;
}

function getSession(store, sid) {
  return new Promise((resolve, reject) => {
    store.get(sid, (error, value) => {
      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    });
  });
}

function setSession(store, sid, value) {
  return new Promise((resolve, reject) => {
    store.set(sid, value, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

test('session data survives a database connection restart and can be destroyed', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'course-portal-test-'));
  const filePath = path.join(directory, 'test.sqlite');
  const originalSession = {
    cookie: { expires: new Date(Date.now() + 60_000).toISOString(), maxAge: 60_000 },
    studentId: 7
  };

  try {
    const firstDatabase = openDatabase(filePath);
    const firstStore = new SQLiteSessionStore(firstDatabase);
    await setSession(firstStore, 'session-1', originalSession);
    firstDatabase.close();

    const secondDatabase = openDatabase(filePath);
    const secondStore = new SQLiteSessionStore(secondDatabase);
    assert.deepEqual(await getSession(secondStore, 'session-1'), originalSession);

    await new Promise((resolve, reject) => {
      secondStore.destroy('session-1', (error) => error ? reject(error) : resolve());
    });
    assert.equal(await getSession(secondStore, 'session-1'), null);
    secondDatabase.close();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('student and registration records survive a database connection restart', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'course-portal-record-test-'));
  const filePath = path.join(directory, 'records.sqlite');
  let database = openDatabase(filePath);

  try {
    const student = database.prepare(`
      INSERT INTO students (full_name, email, matric_number, password_hash, department, faculty, academic_level)
      VALUES ('Persistent Student', 'persistent@example.edu', 'PERSIST/1001', 'hash', 'Computer Science', 'Science', 100)
    `).run();
    const course = database.prepare(`
      INSERT INTO courses (course_code, title, credit_units, department, academic_level, semester)
      VALUES ('PER101', 'Persistent Course', 3, 'Computer Science', 100, 'First')
    `).run();
    database.prepare('INSERT INTO registrations (student_id, course_id) VALUES (?, ?)')
      .run(student.lastInsertRowid, course.lastInsertRowid);
    database.close();

    database = openDatabase(filePath);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM students').get().count, 1);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM registrations').get().count, 1);
  } finally {
    if (database.open) {
      database.close();
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('expired sessions are not returned', async () => {
  const database = openDatabase(':memory:');
  const store = new SQLiteSessionStore(database);

  try {
    await setSession(store, 'expired-session', {
      cookie: { expires: new Date(Date.now() - 1000).toISOString() }
    });
    assert.equal(await getSession(store, 'expired-session'), null);
  } finally {
    database.close();
  }
});

test('the database rejects duplicate course registrations for one student', () => {
  const database = openDatabase(':memory:');

  try {
    const student = database.prepare(`
      INSERT INTO students (full_name, email, matric_number, password_hash, department, faculty, academic_level)
      VALUES ('Test Student', 'student@example.edu', 'TEST/1001', 'hash', 'Computer Science', 'Science', 100)
    `).run();
    const course = database.prepare(`
      INSERT INTO courses (course_code, title, credit_units, department, academic_level, semester)
      VALUES ('TST101', 'Test Course', 2, 'Computer Science', 100, 'First')
    `).run();
    const register = database.prepare('INSERT INTO registrations (student_id, course_id) VALUES (?, ?)');

    register.run(student.lastInsertRowid, course.lastInsertRowid);
    assert.throws(() => register.run(student.lastInsertRowid, course.lastInsertRowid), /UNIQUE constraint failed/);
  } finally {
    database.close();
  }
});
