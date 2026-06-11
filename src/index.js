require('dotenv').config();
const db = require('./models/database');
const LunchPollBot = require('./services/bot');
const pollService = require('./services/pollService');

async function main() {
  console.log('🚀 Starting Lunch Poll Bot...');

  try {
    // Initialize PostgreSQL database
    console.log('📦 Initializing PostgreSQL database...');
    await db.initializeDatabase();

    // Start the bot
    console.log('🤖 Initializing bot...');
    const bot = new LunchPollBot();
    bot.start();

    // Set up periodic task to auto-close expired polls (backup)
    console.log('⏰ Setting up auto-close scheduler...');
    setInterval(async () => {
      try {
        const closedCount = await pollService.autoCloseExpiredPolls();
        if (closedCount > 0) {
          console.log(`✅ Auto-closed ${closedCount} expired poll(s)`);
        }
      } catch (error) {
        console.error('Error in auto-close scheduler:', error);
      }
    }, 60000); // Check every minute

    console.log('✅ Lunch Poll Bot is running successfully!');
    console.log('📅 Daily polls will be created at 9:00 AM and close at 11:00 AM');
    console.log('💰 Price per meal: 35,000 sums');
    console.log('Press Ctrl+C to stop the bot.');
  } catch (error) {
    console.error('❌ Failed to start bot:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  try {
    await db.pool.end();
    console.log('✅ Database connection closed');
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  try {
    await db.pool.end();
    console.log('✅ Database connection closed');
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
});

main();
