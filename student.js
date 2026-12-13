const express = require('express');
const database = require('../config/database');
const { requireStudent, setFlash } = require('../middleware/auth');

const router = express.Router();
router.use(requireStudent);

function getRegistrationSummary(studentId) {
  return database.prepare(`
    SELECT COUNT(*) AS course_count, COALESCE(SUM(c.credit_units), 0) AS total_credits
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = ?
  `).get(studentId);
}

router.get('/dashboard', (req, res) => {
  const summary = getRegistrationSummary(req.session.user.id);
  const recentCourses = database.prepare(`
    SELECT c.course_code, c.title, c.credit_units
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = ?
    ORDER BY r.registered_at DESC, c.course_code
    LIMIT 4
  `).all(req.session.user.id);

  res.render('student/dashboard', {
    pageTitle: 'Student dashboard',
    summary,
    recentCourses
  });
});

router.get('/courses', (req, res) => {
  const student = database.prepare('SELECT academic_level FROM students WHERE id = ?').get(req.session.user.id);
  const courses = database.prepare(`
    SELECT c.*,
      EXISTS (
        SELECT 1 FROM registrations r
        WHERE r.student_id = ? AND r.course_id = c.id
      ) AS is_registered
    FROM courses c
    WHERE c.academic_level = ?
    ORDER BY c.course_code
  `).all(req.session.user.id, student.academic_level);

  res.render('student/courses', {
    pageTitle: 'Available courses',
    courses
  });
});

router.post('/courses/:courseId/register', (req, res, next) => {
  const courseId = Number(req.params.courseId);
  if (!Number.isSafeInteger(courseId) || courseId < 1) {
    setFlash(req, 'error', 'That course could not be found.');
    res.redirect('/student/courses');
    return;
  }

  const student = database.prepare('SELECT academic_level FROM students WHERE id = ?').get(req.session.user.id);
  const course = database.prepare(`
    SELECT id FROM courses WHERE id = ? AND academic_level = ?
  `).get(courseId, student.academic_level);
  if (!course) {
    setFlash(req, 'error', 'That course is not available for your academic level.');
    res.redirect('/student/courses');
    return;
  }

  try {
    const result = database.prepare(`
      INSERT OR IGNORE INTO registrations (student_id, course_id) VALUES (?, ?)
    `).run(req.session.user.id, courseId);
    setFlash(req, result.changes ? 'success' : 'error', result.changes
      ? 'Course added to your registration.'
      : 'You have already registered for that course.');
    res.redirect('/student/courses');
  } catch (error) {
    next(error);
  }
});

router.get('/registered-courses', (req, res) => {
  const courses = database.prepare(`
    SELECT c.id, c.course_code, c.title, c.credit_units, c.department, c.semester, r.registered_at
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = ?
    ORDER BY c.course_code
  `).all(req.session.user.id);

  res.render('student/registered-courses', {
    pageTitle: 'Registered courses',
    courses,
    summary: getRegistrationSummary(req.session.user.id)
  });
});

router.post('/registrations/:courseId/remove', (req, res) => {
  const courseId = Number(req.params.courseId);
  const result = Number.isSafeInteger(courseId)
    ? database.prepare('DELETE FROM registrations WHERE student_id = ? AND course_id = ?')
      .run(req.session.user.id, courseId)
    : { changes: 0 };

  setFlash(req, result.changes ? 'success' : 'error', result.changes
    ? 'Course removed from your registration.'
    : 'That course was not in your registration.');
  res.redirect('/student/registered-courses');
});

router.get('/summary', (req, res) => {
  const student = database.prepare(`
    SELECT full_name, email, matric_number, department, faculty, academic_level
    FROM students WHERE id = ?
  `).get(req.session.user.id);
  const courses = database.prepare(`
    SELECT c.course_code, c.title, c.credit_units, c.department, c.semester
    FROM registrations r
    JOIN courses c ON c.id = r.course_id
    WHERE r.student_id = ?
    ORDER BY c.course_code
  `).all(req.session.user.id);

  res.render('student/summary', {
    pageTitle: 'Registration summary',
    student,
    courses,
    summary: getRegistrationSummary(req.session.user.id)
  });
});

router.get('/profile', (req, res) => {
  const student = database.prepare(`
    SELECT full_name, email, matric_number, department, faculty, academic_level, created_at
    FROM students WHERE id = ?
  `).get(req.session.user.id);
  res.render('student/profile', { pageTitle: 'My profile', student });
});

module.exports = router;
