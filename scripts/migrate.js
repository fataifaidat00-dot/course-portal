const database = require('../config/database');

async function migrate() {
  await database.migrateSchema();
  await database.seedCourses();
  await database.ensureBootstrapAdmin();
  console.log('Neon database schema is ready.');
}

migrate().catch((error) => {
  console.error('Unable to migrate the Neon database:', error);
  process.exitCode = 1;
});
