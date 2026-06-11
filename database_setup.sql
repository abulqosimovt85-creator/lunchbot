-- Database Setup Script for Lunch Poll Bot
-- Run this script to set up the PostgreSQL database

-- Create database (run as superuser)
-- CREATE DATABASE lunch_polls;

-- Connect to the database
-- \c lunch_polls;

-- Create polls table with cost tracking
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
);

-- Create votes table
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
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_votes_poll_id ON votes(poll_id);
CREATE INDEX IF NOT EXISTS idx_votes_user_id ON votes(user_id);
CREATE INDEX IF NOT EXISTS idx_polls_is_active ON polls(is_active);
CREATE INDEX IF NOT EXISTS idx_polls_deadline ON polls(deadline);
CREATE INDEX IF NOT EXISTS idx_polls_poll_date ON polls(poll_date);

-- Grant permissions (adjust as needed)
-- GRANT ALL PRIVILEGES ON TABLE polls TO your_username;
-- GRANT ALL PRIVILEGES ON TABLE votes TO your_username;
-- GRANT USAGE, SELECT ON SEQUENCE polls_id_seq TO your_username;
-- GRANT USAGE, SELECT ON SEQUENCE votes_id_seq TO your_username;

-- Sample data for testing (optional)
-- INSERT INTO polls (title, deadline, telegram_message_id, chat_id, poll_date) 
-- VALUES ('Test Lunch Poll', NOW() + INTERVAL '2 hours', 12345, 67890, CURRENT_DATE);

-- Verify tables created
-- \dt
-- \d polls
-- \d votes
