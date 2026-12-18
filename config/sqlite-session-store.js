const Store = require('express-session').Store;

class SQLiteSessionStore extends Store {
  constructor(database) {
    super();
    this.database = database;
    this.getStatement = database.prepare('SELECT data, expires_at FROM sessions WHERE sid = ?');
    this.setStatement = database.prepare(`
      INSERT INTO sessions (sid, data, expires_at)
      VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at
    `);
    this.touchStatement = database.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?');
    this.deleteStatement = database.prepare('DELETE FROM sessions WHERE sid = ?');
    this.deleteExpiredStatement = database.prepare('DELETE FROM sessions WHERE expires_at <= ?');
    this.deleteExpiredStatement.run(Date.now());
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row) {
        callback(null, null);
        return;
      }

      if (row.expires_at <= Date.now()) {
        this.deleteStatement.run(sid);
        callback(null, null);
        return;
      }

      callback(null, JSON.parse(row.data));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, sessionData, callback) {
    try {
      this.setStatement.run(sid, JSON.stringify(sessionData), this.getExpiry(sessionData));
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sessionData, callback) {
    try {
      this.touchStatement.run(this.getExpiry(sessionData), sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback) {
    try {
      this.deleteStatement.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  getExpiry(sessionData) {
    const cookie = sessionData.cookie || {};
    if (cookie.expires) {
      return new Date(cookie.expires).getTime();
    }
    return Date.now() + (cookie.maxAge || 8 * 60 * 60 * 1000);
  }
}

module.exports = SQLiteSessionStore;
