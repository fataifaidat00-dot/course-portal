const express = require('express');
const database = require('../config/database');
const { requireStudent, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireStudent);

async function getRegistrationSummary(studentId) {
  const [summary] = await database.query(`
    SELECT COUNT(*)::int AS course_count, COALESCE(SUM(c.credit_units), 0)::int AS total_credits
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = $1
  `, [studentId]);
  return summary;
}

router.get('/dashboard', async (req, res) => {
  const studentId = req.session.user.id;
  const summary = await getRegistrationSummary(studentId);
  const recentCourses = await database.query(`
    SELECT c.course_code, c.title, c.credit_units
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = $1
    ORDER BY r.registered_at DESC, c.course_code
    LIMIT 4
  `, [studentId]);

  res.render('student/dashboard', {
    pageTitle: 'Student dashboard',
    summary,
    recentCourses
  });
});

router.get('/courses', async (req, res) => {
  const studentId = req.session.user.id;
  const [student] = await database.query('SELECT academic_level FROM students WHERE id = $1', [studentId]);
  const courses = await database.query(`
    SELECT c.*,
      EXISTS (
        SELECT 1 FROM registrations r
        WHERE r.student_id = $1 AND r.course_id = c.id
      ) AS is_registered
    FROM courses c
    WHERE c.academic_level = $2
    ORDER BY c.course_code
  `, [studentId, student.academic_level]);

  res.render('student/courses', {
    pageTitle: 'Available courses',
    courses
  });
});

router.post('/courses/:courseId/register', async (req, res) => {
  const courseId = Number(req.params.courseId);
  if (!Number.isSafeInteger(courseId) || courseId < 1) {
    setFlash(req, 'error', 'That course could not be found.');
    res.redirect('/student/courses');
    return;
  }

  const studentId = req.session.user.id;
  const [student] = await database.query('SELECT academic_level FROM students WHERE id = $1', [studentId]);
  const course = await database.query(`
    SELECT id FROM courses WHERE id = $1 AND academic_level = $2
  `, [courseId, student.academic_level]);
  if (!course.length) {
    setFlash(req, 'error', 'That course is not available for your academic level.');
    res.redirect('/student/courses');
    return;
  }

  const registration = await database.query(`
    INSERT INTO registrations (student_id, course_id) VALUES ($1, $2)
    ON CONFLICT (student_id, course_id) DO NOTHING
    RETURNING id
  `, [studentId, courseId]);
  setFlash(req, registration.length ? 'success' : 'error', registration.length
    ? 'Course added to your registration.'
    : 'You have already registered for that course.');
  res.redirect('/student/courses');
});

router.get('/registered-courses', async (req, res) => {
  const studentId = req.session.user.id;
  const courses = await database.query(`
    SELECT c.id, c.course_code, c.title, c.credit_units, c.department, c.semester, r.registered_at
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = $1
    ORDER BY c.course_code
  `, [studentId]);

  res.render('student/registered-courses', {
    pageTitle: 'Registered courses',
    courses,
    summary: await getRegistrationSummary(studentId)
  });
});

router.post('/registrations/:courseId/remove', async (req, res) => {
  const courseId = Number(req.params.courseId);
  const deleted = Number.isSafeInteger(courseId)
    ? await database.query(
      'DELETE FROM registrations WHERE student_id = $1 AND course_id = $2 RETURNING id',
      [req.session.user.id, courseId]
    )
    : [];

  setFlash(req, deleted.length ? 'success' : 'error', deleted.length
    ? 'Course removed from your registration.'
    : 'That course was not in your registration.');
  res.redirect('/student/registered-courses');
});

router.get('/summary', async (req, res) => {
  const studentId = req.session.user.id;
  const [student] = await database.query(`
    SELECT full_name, email, matric_number, department, faculty, academic_level
    FROM students WHERE id = $1
  `, [studentId]);
  const courses = await database.query(`
    SELECT c.course_code, c.title, c.credit_units, c.department, c.semester
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = $1
    ORDER BY c.course_code
  `, [studentId]);

  res.render('student/summary', {
    pageTitle: 'Registration summary',
    student,
    courses,
    summary: await getRegistrationSummary(studentId)
  });
});

router.get('/profile', async (req, res) => {
  const [student] = await database.query(`
    SELECT full_name, email, matric_number, department, faculty, academic_level, created_at
    FROM students WHERE id = $1
  `, [req.session.user.id]);
  res.render('student/profile', { pageTitle: 'My profile', student });
});

module.exports = router;
