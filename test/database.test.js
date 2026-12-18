const assert = require('node:assert/strict');
const { after, test } = require('node:test');

process.env.NODE_ENV = 'test';

const database = require('../config/database');
const PostgresSessionStore = require('../config/postgres-session-store');

async function getSession(store, sid) {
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

async function setSession(store, sid, value) {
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

async function destroySession(store, sid) {
  return new Promise((resolve, reject) => {
    store.destroy(sid, (error) => error ? reject(error) : resolve());
  });
}

test('PostgreSQL session data can be loaded, refreshed, and destroyed', async () => {
  await database.initialize();
  const store = new PostgresSessionStore(database.query);
  const originalSession = {
    cookie: { expires: new Date(Date.now() + 60_000).toISOString(), maxAge: 60_000 },
    studentId: 7
  };

  await setSession(store, 'session-1', originalSession);
  assert.deepEqual(await getSession(store, 'session-1'), originalSession);
  await destroySession(store, 'session-1');
  assert.equal(await getSession(store, 'session-1'), null);
});

test('expired sessions are not returned', async () => {
  await database.initialize();
  const store = new PostgresSessionStore(database.query);

  await setSession(store, 'expired-session', {
    cookie: { expires: new Date(Date.now() - 1000).toISOString() }
  });
  assert.equal(await getSession(store, 'expired-session'), null);
});

test('database migrations can be safely reapplied', async () => {
  await database.initialize();
  await database.migrateSchema();
  const rows = await database.query('SELECT COUNT(*)::int AS count FROM courses');
  assert.equal(rows[0].count, 4);
});

test('PostgreSQL schema preserves records and rejects duplicate registrations', async () => {
  await database.initialize();
  const [student] = await database.query(`
    INSERT INTO students (full_name, email, matric_number, password_hash, department, faculty, academic_level)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id
  `, ['Test Student', 'student@example.edu', 'TEST/1001', 'hash', 'Computer Science', 'Science', 100]);
  const [course] = await database.query(`
    INSERT INTO courses (course_code, title, credit_units, department, academic_level, semester)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id
  `, ['TST101', 'Test Course', 2, 'Computer Science', 100, 'First']);

  await database.query(
    'INSERT INTO registrations (student_id, course_id) VALUES ($1, $2)',
    [student.id, course.id]
  );
  await assert.rejects(
    database.query(
      'INSERT INTO registrations (student_id, course_id) VALUES ($1, $2)',
      [student.id, course.id]
    ),
    { code: '23505' }
  );

  const rows = await database.query(`
    SELECT COUNT(*)::int AS count
    FROM registrations WHERE student_id = $1 AND course_id = $2
  `, [student.id, course.id]);
  assert.equal(rows[0].count, 1);
});

after(async () => {
  await database.close();
});
