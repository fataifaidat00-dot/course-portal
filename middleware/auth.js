function setFlash(req, type, text) {
  req.session.flashMessage = { type, text };
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.user || req.session.user.role !== role) {
      res.redirect(role === 'admin' ? '/admin/login' : '/student/login');
      return;
    }
    next();
  };
}

function establishSession(req, user, res, next, redirectTo) {
  req.session.regenerate((error) => {
    if (error) {
      next(error);
      return;
    }
    req.session.user = user;
    req.session.save((saveError) => {
      if (saveError) {
        next(saveError);
        return;
      }
      res.redirect(redirectTo);
    });
  });
}

module.exports = {
  establishSession,
  requireAdmin: requireRole('admin'),
  requireStudent: requireRole('student'),
  setFlash
};
