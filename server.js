const app = require('./app');
const database = require('./config/database');

async function start() {
  await database.initialize();
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`Course portal listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('Unable to start the course portal:', error);
  database.close().catch((closeError) => console.error('Unable to close the database:', closeError));
  process.exitCode = 1;
});
