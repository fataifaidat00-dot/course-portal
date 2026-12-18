const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const database = require('./config/database');
const PostgresSessionStore = require('./config/postgres-session-store');
const adminRoutes = require('./routes/admin');
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('Set SESSION_SECRET to a random value of at least 32 characters.');
}

const app = express();
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use('/css', express.static(path.join(__dirname, 'public/css'), { maxAge: '1d' }));
app.use('/js', express.static(path.join(__dirname, 'public/js'), { maxAge: '1d' }));
app.get('/healthz', (req, res) => {
  res.status(200).json({ status: 'ok' });
});
app.use((req, res, next) => {
  database.initialize().then(() => next(), next);
});
app.use(session({
  name: 'course-portal.sid',
  secret: sessionSecret,
  store: new PostgresSessionStore(database.query),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    maxAge: 8 * 60 * 60 * 1000,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  }
}));
app.use((req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.currentUser = req.session.user || null;
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.flashMessage = req.session.flashMessage || null;
  delete req.session.flashMessage;
  next();
});
app.use((req, res, next) => {
  if (safeMethods.has(req.method)) {
    next();
    return;
  }

  const submittedToken = req.body?._csrf || req.get('x-csrf-token') || '';
  const expectedToken = req.session.csrfToken;
  const submitted = Buffer.from(String(submittedToken));
  const expected = Buffer.from(String(expectedToken || ''));
  if (submitted.length !== expected.length || !crypto.timingSafeEqual(submitted, expected)) {
    const error = new Error('The form expired or could not be verified. Please try again.');
    error.status = 403;
    next(error);
    return;
  }
  next();
});

app.get('/', async (req, res) => {
  const [row] = await database.query('SELECT COUNT(*)::int AS count FROM courses');
  res.render('index', { pageTitle: 'Home', courseCount: row.count });
});
app.use(authRoutes);
app.use('/admin', adminRoutes);
app.use('/student', studentRoutes);

app.use((req, res, next) => {
  const error = new Error('The page you requested could not be found.');
  error.status = 404;
  next(error);
});
app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500;
  if (status === 500) {
    console.error(error);
  }
  res.status(status).render('error', {
    pageTitle: status === 404 ? 'Page not found' : status === 403 ? 'Request could not be verified' : 'Something went wrong',
    status,
    message: status === 500 ? 'The portal could not complete your request.' : error.message
  });
});

module.exports = app;
