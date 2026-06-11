const { Pool } = require('pg');
const config = require('../config');

const pool = new Pool({
  connectionString: config.database.postgresUrl,
});

pool.on('connect', () => {
  console.log('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
  process.exit(-1);
});

// Initialize database tables
async function initializeDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS polls (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        poll_date DATE NOT NULL DEFAULT CURRENT_DATE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        deadline TIMESTAMP NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        is_closed BOOLEAN DEFAULT FALSE,
        telegram_message_id INTEGER,
        chat_id BIGINT,
        total_votes INTEGER DEFAULT 0,
        total_amount NUMERIC(15, 2) DEFAULT 0
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS votes (
        id SERIAL PRIMARY KEY,
        poll_id INTEGER REFERENCES polls(id) ON DELETE CASCADE,
        user_id BIGINT NOT NULL,
        username VARCHAR(255),
        first_name VARCHAR(255),
        last_name VARCHAR(255),
        option_number INTEGER NOT NULL,
        voted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(poll_id, user_id)
      )
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_votes_poll_id ON votes(poll_id);
      CREATE INDEX IF NOT EXISTS idx_votes_user_id ON votes(user_id);
      CREATE INDEX IF NOT EXISTS idx_polls_is_active ON polls(is_active);
      CREATE INDEX IF NOT EXISTS idx_polls_poll_date ON polls(poll_date);
    `);

    console.log('Database tables initialized successfully');
  } catch (error) {
    console.error('Error initializing database:', error);
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
  initializeDatabase,
};
