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

async function renderCourses(res, error) {
  const courses = await database.query(`
    SELECT c.*, COUNT(r.id)::int AS registration_count
    FROM courses c
    LEFT JOIN registrations r ON r.course_id = c.id
    GROUP BY c.id
    ORDER BY c.academic_level, c.course_code
  `);
  res.status(error ? 400 : 200).render('admin/courses', {
    pageTitle: 'Course management',
    courses,
    error
  });
}

router.get('/dashboard', async (req, res) => {
  const [counts] = await database.query(`
    SELECT
      (SELECT COUNT(*)::int FROM students) AS students,
      (SELECT COUNT(*)::int FROM courses) AS courses,
      (SELECT COUNT(*)::int FROM registrations) AS registrations
  `);
  const recentRegistrations = await database.query(`
    SELECT s.full_name, s.matric_number, c.course_code, c.title, r.registered_at
    FROM registrations r
    JOIN students s ON s.id = r.student_id
    JOIN courses c ON c.id = r.course_id
    ORDER BY r.registered_at DESC
    LIMIT 6
  `);
  res.render('admin/dashboard', { pageTitle: 'Admin dashboard', counts, recentRegistrations });
});

router.get('/courses', (req, res) => renderCourses(res, null));

router.post('/courses', async (req, res) => {
  const { course, valid } = readCourse(req.body);
  if (!valid) {
    await renderCourses(res, 'Enter a valid code, title, positive credit value, department, level, and semester.');
    return;
  }
  try {
    await database.query(`
      INSERT INTO courses (course_code, title, credit_units, department, academic_level, semester)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [course.courseCode, course.title, course.creditUnits, course.department, course.academicLevel, course.semester]);
    setFlash(req, 'success', 'Course added to the catalogue.');
    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === '23505') {
      await renderCourses(res, 'That course code is already in use.');
      return;
    }
    throw error;
  }
});

router.post('/courses/:courseId/edit', async (req, res) => {
  const courseId = Number(req.params.courseId);
  const { course, valid } = readCourse(req.body);
  if (!Number.isSafeInteger(courseId) || courseId < 1 || !valid) {
    await renderCourses(res, 'Enter valid course details before saving.');
    return;
  }
  try {
    const updated = await database.query(`
      UPDATE courses
      SET course_code = $1, title = $2, credit_units = $3, department = $4, academic_level = $5, semester = $6
      WHERE id = $7
      RETURNING id
    `, [
      course.courseCode,
      course.title,
      course.creditUnits,
      course.department,
      course.academicLevel,
      course.semester,
      courseId
    ]);
    setFlash(req, updated.length ? 'success' : 'error', updated.length
      ? 'Course details updated.'
      : 'That course no longer exists.');
    res.redirect('/admin/courses');
  } catch (error) {
    if (error.code === '23505') {
      await renderCourses(res, 'That course code is already in use.');
      return;
    }
    throw error;
  }
});

router.post('/courses/:courseId/delete', async (req, res) => {
  const courseId = Number(req.params.courseId);
  const deleted = Number.isSafeInteger(courseId) && courseId > 0
    ? await database.query('DELETE FROM courses WHERE id = $1 RETURNING id', [courseId])
    : [];
  setFlash(req, deleted.length ? 'success' : 'error', deleted.length
    ? 'Course deleted, including its registration records.'
    : 'That course could not be found.');
  res.redirect('/admin/courses');
});

router.get('/students', async (req, res) => {
  const students = await database.query(`
    SELECT s.id, s.full_name, s.email, s.matric_number, s.department, s.faculty, s.academic_level,
      COUNT(r.id)::int AS course_count,
      COALESCE(SUM(c.credit_units), 0)::int AS total_credits
    FROM students s
    LEFT JOIN registrations r ON r.student_id = s.id
    LEFT JOIN courses c ON c.id = r.course_id
    GROUP BY s.id
    ORDER BY s.full_name
  `);
  res.render('admin/students', { pageTitle: 'Student management', students });
});

router.post('/students/:studentId/delete', async (req, res) => {
  const studentId = Number(req.params.studentId);
  const deleted = Number.isSafeInteger(studentId) && studentId > 0
    ? await database.query('DELETE FROM students WHERE id = $1 RETURNING id', [studentId])
    : [];
  setFlash(req, deleted.length ? 'success' : 'error', deleted.length
    ? 'Student account and associated registrations deleted.'
    : 'That student account could not be found.');
  res.redirect('/admin/students');
});

router.get('/registrations', async (req, res) => {
  const registrations = await database.query(`
    SELECT s.full_name, s.email, s.matric_number, c.course_code, c.title, c.credit_units,
      r.registered_at
    FROM registrations r
    JOIN students s ON s.id = r.student_id
    JOIN courses c ON c.id = r.course_id
    ORDER BY r.registered_at DESC, s.full_name, c.course_code
  `);
  res.render('admin/registrations', { pageTitle: 'Registration records', registrations });
});

module.exports = router;
