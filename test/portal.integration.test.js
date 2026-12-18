const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');

process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.ADMIN_NAME = 'Test Administrator';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = crypto.randomBytes(24).toString('hex');

const app = require('../app');
const vercelHandler = require('../api');
const database = require('../config/database');

assert.strictEqual(vercelHandler, app);

function readCsrf(html) {
  const match = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(match, 'page should include a CSRF token');
  return match[1];
}

test('student and administrator can complete their portal workflows with role restrictions', async () => {
  await database.initialize();
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';

  async function request(url, options) {
    const requestOptions = Object.assign({ redirect: 'manual' }, options || {});
    requestOptions.headers = Object.assign({}, requestOptions.headers || {});
    if (cookie) {
      requestOptions.headers.cookie = cookie;
    }
    const response = await fetch(`${baseUrl}${url}`, requestOptions);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      cookie = setCookie.split(';')[0];
    }
    return response;
  }

  async function post(url, values) {
    const body = new URLSearchParams(values);
    return request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body
    });
  }

  const studentPassword = crypto.randomBytes(16).toString('hex');

  try {
    let response = await request('/healthz');
    assert.equal(response.status, 200);
    response = await request('/');
    assert.equal(response.status, 200);
    assert.match(await response.text(), /4 courses/);
    response = await request('/css/styles.css');
    assert.equal(response.status, 200);

    const guestAdminResponse = await request('/admin/dashboard');
    assert.equal(guestAdminResponse.status, 302);
    assert.equal(guestAdminResponse.headers.get('location'), '/admin/login');

    response = await request('/student/register');
    assert.equal(response.status, 200);
    let csrf = readCsrf(await response.text());
    const missingCsrf = await post('/student/register', {
      full_name: 'Invalid Student'
    });
    assert.equal(missingCsrf.status, 403);
    const emptyPost = await request('/student/register', { method: 'POST' });
    assert.equal(emptyPost.status, 403);
    const emptySignup = await post('/student/register', { _csrf: csrf });
    assert.equal(emptySignup.status, 400);
    response = await post('/student/register', {
      _csrf: csrf,
      full_name: 'Sample Student',
      email: 'student@example.test',
      matric_number: 'TEST/1001',
      faculty: 'Science',
      department: 'Computer Science',
      academic_level: '100',
      password: studentPassword,
      confirm_password: studentPassword
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/student/login?registered=1');

    response = await post('/student/register', {
      _csrf: csrf,
      full_name: 'Second Student',
      email: 'student@example.test',
      matric_number: 'TEST/1002',
      faculty: 'Science',
      department: 'Computer Science',
      academic_level: '100',
      password: studentPassword,
      confirm_password: studentPassword
    });
    assert.equal(response.status, 409);

    response = await request('/student/login');
    csrf = readCsrf(await response.text());
    const invalidLogin = await post('/student/login', {
      _csrf: csrf,
      email: 'student@example.test',
      password: 'incorrect-password'
    });
    assert.equal(invalidLogin.status, 401);
    assert.match(await invalidLogin.text(), /Email or password is incorrect/);

    response = await request('/student/login');
    csrf = readCsrf(await response.text());
    response = await post('/student/login', {
      _csrf: csrf,
      email: 'student@example.test',
      password: studentPassword
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/student/dashboard');

    response = await request('/student/dashboard');
    assert.match(await response.text(), /Welcome, Sample Student/);
    const studentAdminResponse = await request('/admin/dashboard');
    assert.equal(studentAdminResponse.status, 302);
    assert.equal(studentAdminResponse.headers.get('location'), '/admin/login');

    response = await request('/student/courses');
    const coursePage = await response.text();
    assert.match(coursePage, /CSC101/);
    assert.doesNotMatch(coursePage, /CSC201/);
    csrf = readCsrf(coursePage);

    response = await post('/student/courses/1/register', { _csrf: csrf });
    assert.equal(response.status, 302);
    response = await post('/student/courses/1/register', { _csrf: csrf });
    assert.equal(response.status, 302);
    let rows = await database.query('SELECT COUNT(*)::int AS count FROM registrations');
    assert.equal(rows[0].count, 1);
    response = await post('/student/courses/4/register', { _csrf: csrf });
    assert.equal(response.status, 302);
    rows = await database.query('SELECT COUNT(*)::int AS count FROM registrations');
    assert.equal(rows[0].count, 1);
    response = await request('/student/registered-courses');
    let registeredPage = await response.text();
    assert.match(registeredPage, /Total credit units/);
    assert.match(registeredPage, />3</);
    csrf = readCsrf(registeredPage);

    response = await post('/student/registrations/1/remove', { _csrf: csrf });
    assert.equal(response.status, 302);
    response = await request('/student/registered-courses');
    registeredPage = await response.text();
    assert.match(registeredPage, /No courses registered yet/);

    response = await request('/student/courses');
    csrf = readCsrf(await response.text());
    response = await post('/student/courses/1/register', { _csrf: csrf });
    assert.equal(response.status, 302);
    response = await request('/student/summary');
    assert.match(await response.text(), /data-print/);

    response = await request('/student/dashboard');
    csrf = readCsrf(await response.text());
    response = await post('/logout', { _csrf: csrf });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');

    response = await request('/admin/login');
    const adminPage = await response.text();
    assert.match(adminPage, /Administrator sign in/);
    csrf = readCsrf(adminPage);
    const invalidAdminLogin = await post('/admin/login', {
      _csrf: csrf,
      email: process.env.ADMIN_EMAIL,
      password: 'not-the-admin-password'
    });
    assert.equal(invalidAdminLogin.status, 401);
    response = await request('/admin/login');
    csrf = readCsrf(await response.text());
    response = await post('/admin/login', {
      _csrf: csrf,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/admin/dashboard');

    response = await request('/admin/dashboard');
    assert.match(await response.text(), /Portal overview/);
    response = await request('/admin/students');
    assert.match(await response.text(), /Sample Student/);
    response = await request('/admin/registrations');
    assert.match(await response.text(), /CSC101/);

    response = await request('/admin/courses');
    csrf = readCsrf(await response.text());
    response = await post('/admin/courses', {
      _csrf: csrf,
      course_code: 'TST301',
      title: 'Portal Testing',
      credit_units: '2',
      department: 'Computer Science',
      academic_level: '100',
      semester: 'First'
    });
    assert.equal(response.status, 302);
    const [createdCourse] = await database.query('SELECT id FROM courses WHERE course_code = $1', ['TST301']);
    const createdCourseId = createdCourse.id;

    response = await request('/admin/courses');
    let adminCourses = await response.text();
    assert.match(adminCourses, /TST301/);
    assert.match(adminCourses, /Portal Testing/);
    csrf = readCsrf(adminCourses);
    response = await post(`/admin/courses/${createdCourseId}/edit`, {
      _csrf: csrf,
      course_code: 'TST301',
      title: 'Updated Portal Testing',
      credit_units: '3',
      department: 'Computer Science',
      academic_level: '100',
      semester: 'Second'
    });
    assert.equal(response.status, 302);

    response = await request('/admin/courses');
    adminCourses = await response.text();
    assert.match(adminCourses, /Updated Portal Testing/);
    csrf = readCsrf(adminCourses);
    response = await post(`/admin/courses/${createdCourseId}/delete`, { _csrf: csrf });
    assert.equal(response.status, 302);
    response = await request('/admin/courses');
    assert.doesNotMatch(await response.text(), /TST301/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await database.close();
  }
});
