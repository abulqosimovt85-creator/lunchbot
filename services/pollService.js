const db = require('../models/database');
const config = require('../config');

/**
 * Create a new daily poll
 * @param {string} title - Poll title
 * @param {number} chatId - Telegram chat ID
 * @param {number} messageId - Telegram message ID
 * @param {Date} deadline - Poll deadline
 * @returns {Promise<object>} - Created poll
 */
async function createPoll(title, chatId, messageId, deadline) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `INSERT INTO polls (title, deadline, telegram_message_id, chat_id, poll_date) 
       VALUES ($1, $2, $3, $4, CURRENT_DATE) 
       RETURNING *`,
      [title, deadline, messageId, chatId]
    );

    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Submit or update a vote with cost calculation
 * @param {number} pollId - Poll ID
 * @param {number} userId - Telegram user ID
 * @param {string} username - Telegram username
 * @param {string} firstName - User's first name
 * @param {string} lastName - User's last name
 * @param {number} optionNumber - Selected option number
 * @returns {Promise<object>} - Vote record
 */
async function submitVote(pollId, userId, username, firstName, lastName, optionNumber) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // Check if poll exists and is active
    const pollCheck = await client.query(
      'SELECT * FROM polls WHERE id = $1 AND is_active = TRUE',
      [pollId]
    );

    if (pollCheck.rows.length === 0) {
      throw new Error('Poll not found or closed');
    }

    // Check if deadline has passed
    const poll = pollCheck.rows[0];
    if (new Date() > new Date(poll.deadline)) {
      await client.query('UPDATE polls SET is_active = FALSE WHERE id = $1', [pollId]);
      throw new Error('Poll deadline has passed');
    }

    // Check if this is an update (user changing vote)
    const existingVote = await client.query(
      'SELECT option_number FROM votes WHERE poll_id = $1 AND user_id = $2',
      [pollId, userId]
    );

    let isNewVote = false;
    if (existingVote.rows.length === 0) {
      isNewVote = true;
    }

    // Upsert vote (insert or update on conflict)
    const result = await client.query(
      `INSERT INTO votes (poll_id, user_id, username, first_name, last_name, option_number)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (poll_id, user_id) 
       DO UPDATE SET 
         option_number = EXCLUDED.option_number,
         voted_at = CURRENT_TIMESTAMP,
         username = EXCLUDED.username,
         first_name = EXCLUDED.first_name,
         last_name = EXCLUDED.last_name
       RETURNING *`,
      [pollId, userId, username, firstName, lastName, optionNumber]
    );

    // Update poll totals
    await updatePollTotals(client, pollId);

    await client.query('COMMIT');
    
    const vote = result.rows[0];
    vote.isNewVote = isNewVote;
    return vote;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Update poll total votes and amount
 */
async function updatePollTotals(client, pollId) {
  const pricePerMeal = config.poll.pricePerMeal;
  
  const result = await client.query(
    `UPDATE polls 
     SET total_votes = (SELECT COUNT(*) FROM votes WHERE poll_id = $1),
         total_amount = (SELECT COUNT(*) FROM votes WHERE poll_id = $1) * $2
     WHERE id = $1
     RETURNING *`,
    [pollId, pricePerMeal]
  );
  
  return result.rows[0];
}

/**
 * Get poll results with vote counts and statistics
 * @param {number} pollId - Poll ID
 * @returns {Promise<object>} - Poll results with statistics
 */
async function getPollResults(pollId) {
  const client = await db.pool.connect();
  try {
    // Get poll details
    const pollResult = await client.query(
      'SELECT * FROM polls WHERE id = $1',
      [pollId]
    );

    if (pollResult.rows.length === 0) {
      throw new Error('Poll not found');
    }

    const poll = pollResult.rows[0];
    const pricePerMeal = config.poll.pricePerMeal;

    // Get vote counts per option
    const voteCountsResult = await client.query(
      `SELECT option_number, COUNT(*) as count
       FROM votes
       WHERE poll_id = $1
       GROUP BY option_number
       ORDER BY option_number`,
      [pollId]
    );

    // Get total votes
    const totalVotesResult = await client.query(
      'SELECT COUNT(*) as total FROM votes WHERE poll_id = $1',
      [pollId]
    );

    // Get individual votes
    const votesResult = await client.query(
      `SELECT user_id, username, first_name, last_name, option_number, voted_at
       FROM votes
       WHERE poll_id = $1
       ORDER BY voted_at DESC`,
      [pollId]
    );

    const voteCounts = {};
    voteCountsResult.rows.forEach((row) => {
      voteCounts[row.option_number] = parseInt(row.count, 10);
    });

    const totalVotes = parseInt(totalVotesResult.rows[0].total, 10);
    const totalAmount = totalVotes * pricePerMeal;

    return {
      poll,
      voteCounts,
      totalVotes,
      totalAmount,
      pricePerMeal,
      votes: votesResult.rows,
    };
  } finally {
    client.release();
  }
}

/**
 * Close a poll manually
 * @param {number} pollId - Poll ID
 * @returns {Promise<boolean>} - Success status
 */
async function closePoll(pollId) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    await client.query(
      'UPDATE polls SET is_active = FALSE, is_closed = TRUE WHERE id = $1 RETURNING *',
      [pollId]
    );
    
    // Update totals before closing
    await updatePollTotals(client, pollId);
    
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Get all active polls
 * @returns {Promise<Array>} - Array of active polls
 */
async function getActivePolls() {
  const result = await db.query(
    'SELECT * FROM polls WHERE is_active = TRUE AND deadline > NOW() ORDER BY created_at DESC'
  );
  return result.rows;
}

/**
 * Get today's poll
 * @returns {Promise<object|null>} - Today's poll or null
 */
async function getTodaysPoll() {
  const result = await db.query(
    'SELECT * FROM polls WHERE poll_date = CURRENT_DATE ORDER BY created_at DESC LIMIT 1'
  );
  return result.rows.length > 0 ? result.rows[0] : null;
}

/**
 * Get polls that have expired but not yet closed
 * @returns {Promise<Array>} - Array of expired polls
 */
async function getExpiredPolls() {
  const result = await db.query(
    'SELECT * FROM polls WHERE is_active = TRUE AND deadline <= NOW()'
  );
  return result.rows;
}

/**
 * Auto-close expired polls
 * @returns {Promise<number>} - Number of polls closed
 */
async function autoCloseExpiredPolls() {
  const expiredPolls = await getExpiredPolls();
  
  for (const poll of expiredPolls) {
    await closePoll(poll.id);
    console.log(`Auto-closed poll ${poll.id}: ${poll.title}`);
  }

  return expiredPolls.length;
}

/**
 * Get daily statistics for admin
 * @param {Date} date - Date to get statistics for
 * @returns {Promise<object>} - Statistics object
 */
async function getDailyStatistics(date = new Date()) {
  const client = await db.pool.connect();
  try {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    
    // Get poll for specific date
    const pollResult = await client.query(
      `SELECT * FROM polls 
       WHERE EXTRACT(YEAR FROM poll_date) = $1 
         AND EXTRACT(MONTH FROM poll_date) = $2 
         AND EXTRACT(DAY FROM poll_date) = $3
       ORDER BY created_at DESC LIMIT 1`,
      [year, month, day]
    );

    if (pollResult.rows.length === 0) {
      return null;
    }

    const poll = pollResult.rows[0];
    const results = await getPollResults(poll.id);

    // Get breakdown by option with amounts
    const optionBreakdown = [];
    for (let i = 1; i <= config.poll.numOptions; i++) {
      const count = results.voteCounts[i] || 0;
      const amount = count * config.poll.pricePerMeal;
      optionBreakdown.push({
        option: i,
        votes: count,
        amount: amount,
        percentage: results.totalVotes > 0 ? ((count / results.totalVotes) * 100).toFixed(1) : 0
      });
    }

    return {
      poll,
      totalVotes: results.totalVotes,
      totalAmount: results.totalAmount,
      pricePerMeal: config.poll.pricePerMeal,
      optionBreakdown,
      voters: results.votes
    };
  } finally {
    client.release();
  }
}

/**
 * Get monthly statistics
 * @param {number} year - Year
 * @param {number} month - Month (1-12)
 * @returns {Promise<object>} - Monthly statistics
 */
async function getMonthlyStatistics(year, month) {
  const client = await db.pool.connect();
  try {
    // Get all polls for the month
    const pollsResult = await client.query(
      `SELECT * FROM polls 
       WHERE EXTRACT(YEAR FROM poll_date) = $1 
         AND EXTRACT(MONTH FROM poll_date) = $2
       ORDER BY poll_date DESC`,
      [year, month]
    );

    if (pollsResult.rows.length === 0) {
      return null;
    }

    let totalVotes = 0;
    let totalAmount = 0;
    const dailyStats = [];

    for (const poll of pollsResult.rows) {
      const results = await getPollResults(poll.id);
      totalVotes += results.totalVotes;
      totalAmount += results.totalAmount;
      
      dailyStats.push({
        date: poll.poll_date,
        votes: results.totalVotes,
        amount: results.totalAmount
      });
    }

    return {
      year,
      month,
      totalPolls: pollsResult.rows.length,
      totalVotes,
      totalAmount,
      averageVotesPerDay: (totalVotes / pollsResult.rows.length).toFixed(1),
      averageAmountPerDay: (totalAmount / pollsResult.rows.length).toFixed(2),
      dailyStats
    };
  } finally {
    client.release();
  }
}

module.exports = {
  createPoll,
  submitVote,
  getPollResults,
  closePoll,
  getActivePolls,
  getTodaysPoll,
  getExpiredPolls,
  autoCloseExpiredPolls,
  getDailyStatistics,
  getMonthlyStatistics,
  updatePollTotals,
};
