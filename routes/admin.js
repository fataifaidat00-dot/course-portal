const express = require('express');
const database = require('../config/database');
const { requireAdmin, setFlash } = require('../middleware/auth');

const router = express.Router();
const levels = [100, 200, 300, 400, 500, 600];
const semesters = ['First', 'Second'];
router.use(requireAdmin);

function readCourse(body) {
  const course = {
    courseCode: String(body.course_code || '').trim().toUpperCase(),
    title: String(body.title || '').trim(),
    creditUnits: Number(body.credit_units),
    department: String(body.department || '').trim(),
    academicLevel: Number(body.academic_level),
    semester: String(body.semester || '')
  };
  const valid = /^[A-Z0-9]{2,12}$/.test(course.courseCode)
    && course.title.length > 0 && course.title.length <= 150
    && Number.isInteger(course.creditUnits)
    && course.creditUnits > 0
    && course.department.length > 0 && course.department.length <= 100
    && levels.includes(course.academicLevel)
    && semesters.includes(course.semester);
  return { course, valid };
}

function renderCourses(res, error) {
  const courses = database.prepare(`
    SELECT c.*, COUNT(r.id) AS registration_count
    FROM courses c
    LEFT JOIN registrations r ON r.course_id = c.id
    GROUP BY c.id
    ORDER BY c.academic_level, c.course_code
  `).all();
  res.status(error ? 400 : 200).render('admin/courses', {
    pageTitle: 'Course management',
    courses,
    error
  });
}

router.get('/dashboard', (req, res) => {
  const counts = {
    students: database.prepare('SELECT COUNT(*) AS count FROM students').get().count,
    courses: database.prepare('SELECT COUNT(*) AS count FROM courses').get().count,
    registrations: database.prepare('SELECT COUNT(*) AS count FROM registrations').get().count
  };
  const recentRegistrations = database.prepare(`
    SELECT s.full_name, s.matric_number, c.course_code, c.title, r.registered_at
    FROM registrations r
    JOIN students s ON s.id = r.student_id
    JOIN courses c ON c.id = r.course_id
    ORDER BY r.registered_at DESC
    LIMIT 6
  `).all();
  res.render('admin/dashboard', { pageTitle: 'Admin dashboard', counts, recentRegistrations });
});

router.get('/courses', (req, res) => renderCourses(res, null));

router.post('/courses', (req, res, next) => {
  const { course, valid } = readCourse(req.body);
  if (!valid) {
    renderCourses(res, 'Enter a valid code, title, positive credit value, department, level, and semester.');
    return;
  }
  try {
    database.prepare(`
      INSERT INTO courses (course_code, title, credit_units, department, academic_level, semester)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(course.courseCode, course.title, course.creditUnits, course.department, course.academicLevel, course.semester);
    setFlash(req, 'success', 'Course added to the catalogue.');
    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      renderCourses(res, 'That course code is already in use.');
      return;
    }
    next(error);
  }
});

router.post('/courses/:courseId/edit', (req, res, next) => {
  const courseId = Number(req.params.courseId);
  const { course, valid } = readCourse(req.body);
  if (!Number.isSafeInteger(courseId) || courseId < 1 || !valid) {
    renderCourses(res, 'Enter valid course details before saving.');
    return;
  }
  try {
    const result = database.prepare(`
      UPDATE courses
      SET course_code = ?, title = ?, credit_units = ?, department = ?, academic_level = ?, semester = ?
      WHERE id = ?
    `).run(
      course.courseCode,
      course.title,
      course.creditUnits,
      course.department,
      course.academicLevel,
      course.semester,
      courseId
    );
    if (!result.changes) {
      setFlash(req, 'error', 'That course no longer exists.');
    } else {
      setFlash(req, 'success', 'Course details updated.');
    }
    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      renderCourses(res, 'That course code is already in use.');
      return;
    }
    next(error);
  }
});

router.post('/courses/:courseId/delete', (req, res) => {
  const courseId = Number(req.params.courseId);
  const result = Number.isSafeInteger(courseId) && courseId > 0
    ? database.prepare('DELETE FROM courses WHERE id = ?').run(courseId)
    : { changes: 0 };
  setFlash(req, result.changes ? 'success' : 'error', result.changes
    ? 'Course deleted, including its registration records.'
    : 'That course could not be found.');
  res.redirect('/admin/courses');
});

router.get('/students', (req, res) => {
  const students = database.prepare(`
    SELECT s.id, s.full_name, s.email, s.matric_number, s.department, s.faculty, s.academic_level,
      COUNT(r.id) AS course_count,
      COALESCE(SUM(c.credit_units), 0) AS total_credits
    FROM students s
    LEFT JOIN registrations r ON r.student_id = s.id
    LEFT JOIN courses c ON c.id = r.course_id
    GROUP BY s.id
    ORDER BY s.full_name
  `).all();
  res.render('admin/students', { pageTitle: 'Student management', students });
});

router.post('/students/:studentId/delete', (req, res) => {
  const studentId = Number(req.params.studentId);
  const result = Number.isSafeInteger(studentId) && studentId > 0
    ? database.prepare('DELETE FROM students WHERE id = ?').run(studentId)
    : { changes: 0 };
  setFlash(req, result.changes ? 'success' : 'error', result.changes
    ? 'Student account and associated registrations deleted.'
    : 'That student account could not be found.');
  res.redirect('/admin/students');
});

router.get('/registrations', (req, res) => {
  const registrations = database.prepare(`
    SELECT s.full_name, s.email, s.matric_number, c.course_code, c.title, c.credit_units,
      r.registered_at
    FROM registrations r
    JOIN students s ON s.id = r.student_id
    JOIN courses c ON c.id = r.course_id
    ORDER BY r.registered_at DESC, s.full_name, c.course_code
  `).all();
  res.render('admin/registrations', { pageTitle: 'Registration records', registrations });
});

module.exports = router;
