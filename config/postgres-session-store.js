const Store = require('express-session').Store;

class PostgresSessionStore extends Store {
  constructor(query) {
    super();
    this.query = query;
  }

  get(sid, callback) {
    this.query('SELECT data, expires_at FROM sessions WHERE sid = $1', [sid])
      .then(async (rows) => {
        const row = rows[0];
        if (!row) {
          callback(null, null);
          return;
        }
        if (new Date(row.expires_at).getTime() <= Date.now()) {
          await this.query('DELETE FROM sessions WHERE sid = $1', [sid]);
          callback(null, null);
          return;
        }
        callback(null, JSON.parse(row.data));
      })
      .catch(callback);
  }

  set(sid, sessionData, callback) {
    this.query(`
      INSERT INTO sessions (sid, data, expires_at)
      VALUES ($1, $2, $3)
      ON CONFLICT (sid) DO UPDATE
      SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at
    `, [sid, JSON.stringify(sessionData), this.getExpiry(sessionData)])
      .then(() => callback(null))
      .catch(callback);
  }

  touch(sid, sessionData, callback) {
    this.query('UPDATE sessions SET expires_at = $1 WHERE sid = $2', [
      this.getExpiry(sessionData),
      sid
    ])
      .then(() => callback(null))
      .catch(callback);
  }

  destroy(sid, callback) {
    this.query('DELETE FROM sessions WHERE sid = $1', [sid])
      .then(() => callback(null))
      .catch(callback);
  }

  getExpiry(sessionData) {
    const cookie = sessionData.cookie || {};
    if (cookie.expires) {
      return new Date(cookie.expires);
    }
    return new Date(Date.now() + (cookie.maxAge || 8 * 60 * 60 * 1000));
  }
}

module.exports = PostgresSessionStore;
