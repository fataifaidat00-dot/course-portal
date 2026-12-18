const express = require('express');
const bcrypt = require('bcrypt');
const database = require('../config/database');
const { establishSession } = require('../middleware/auth');

const router = express.Router();
const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const levels = [100, 200, 300, 400, 500, 600];

router.get('/student/register', (req, res) => {
  res.render('auth/student-register', { pageTitle: 'Create student account', values: {}, error: null });
});

router.post('/student/register', async (req, res, next) => {
  const values = {
    fullName: String(req.body.full_name || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
    matricNumber: String(req.body.matric_number || '').trim().toUpperCase(),
    department: String(req.body.department || '').trim(),
    faculty: String(req.body.faculty || '').trim(),
    academicLevel: Number(req.body.academic_level)
  };
  const password = String(req.body.password || '');
  const confirmation = String(req.body.confirm_password || '');

  if (!values.fullName || values.fullName.length > 100 || !validEmail.test(values.email) || values.email.length > 254
    || !values.matricNumber || values.matricNumber.length > 40
    || !values.department || values.department.length > 100
    || !values.faculty || values.faculty.length > 100
    || !levels.includes(values.academicLevel)) {
    res.status(400).render('auth/student-register', {
      pageTitle: 'Create student account', values, error: 'Complete every field with valid information.'
    });
    return;
  }
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    res.status(400).render('auth/student-register', {
      pageTitle: 'Create student account', values, error: 'Choose a password between 8 and 72 characters.'
    });
    return;
  }
  if (password !== confirmation) {
    res.status(400).render('auth/student-register', {
      pageTitle: 'Create student account', values, error: 'The passwords do not match.'
    });
    return;
  }

  const duplicate = database.prepare(`
    SELECT 1 FROM students WHERE email = ? OR matric_number = ?
  `).get(values.email, values.matricNumber);
  if (duplicate) {
    res.status(409).render('auth/student-register', {
      pageTitle: 'Create student account', values, error: 'That email or matriculation number is already registered.'
    });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    database.prepare(`
      INSERT INTO students (full_name, email, matric_number, password_hash, department, faculty, academic_level)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      values.fullName,
      values.email,
      values.matricNumber,
      passwordHash,
      values.department,
      values.faculty,
      values.academicLevel
    );
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).render('auth/student-register', {
        pageTitle: 'Create student account', values, error: 'That email or matriculation number is already registered.'
      });
      return;
    }
    next(error);
    return;
  }

  res.redirect('/student/login?registered=1');
});

router.get('/student/login', (req, res) => {
  res.render('auth/student-login', {
    pageTitle: 'Student sign in',
    registered: req.query.registered === '1',
    error: null,
    email: ''
  });
});

router.post('/student/login', async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const student = database.prepare(`
    SELECT id, full_name, email, password_hash FROM students WHERE email = ?
  `).get(email);

  if (!student || !(await bcrypt.compare(password, student.password_hash))) {
    res.status(401).render('auth/student-login', {
      pageTitle: 'Student sign in', registered: false, error: 'Email or password is incorrect.', email
    });
    return;
  }

  establishSession(req, {
    id: student.id,
    name: student.full_name,
    email: student.email,
    role: 'student'
  }, res, next, '/student/dashboard');
});

router.get('/admin/login', (req, res) => {
  const adminCount = database.prepare('SELECT COUNT(*) AS count FROM administrators').get().count;
  res.render('auth/admin-login', {
    pageTitle: 'Administrator sign in',
    error: null,
    email: '',
    adminConfigured: adminCount > 0
  });
});

router.post('/admin/login', async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const admin = database.prepare(`
    SELECT id, full_name, email, password_hash FROM administrators WHERE email = ?
  `).get(email);

  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
    res.status(401).render('auth/admin-login', {
      pageTitle: 'Administrator sign in',
      error: 'Email or password is incorrect.',
      email,
      adminConfigured: database.prepare('SELECT COUNT(*) AS count FROM administrators').get().count > 0
    });
    return;
  }

  establishSession(req, {
    id: admin.id,
    name: admin.full_name,
    email: admin.email,
    role: 'admin'
  }, res, next, '/admin/dashboard');
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }
    res.clearCookie('course-portal.sid');
    res.redirect('/');
  });
});

module.exports = router;
