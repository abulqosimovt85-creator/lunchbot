require('dotenv').config();

module.exports = {
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN,
  },
  database: {
    postgresUrl: process.env.DATABASE_URL,
  },
  excel: {
    exportPath: process.env.EXCEL_EXPORT_PATH || './exports',
  },
  poll: {
    // Daily poll schedule: 9 AM every day
    scheduleHour: parseInt(process.env.POLL_SCHEDULE_HOUR, 10) || 9,
    scheduleMinute: parseInt(process.env.POLL_SCHEDULE_MINUTE, 10) || 0,
    // Poll closes at 11 AM (2 hours after opening)
    closeHour: parseInt(process.env.POLL_CLOSE_HOUR, 10) || 11,
    closeMinute: parseInt(process.env.POLL_CLOSE_MINUTE, 10) || 0,
    // Fixed: 4 regular sets + 1 special set = 5 options
    numOptions: 5,
    // Price per meal in sums
    pricePerMeal: parseInt(process.env.PRICE_PER_MEAL, 10) || 35000,
  },
  admin: {
    userIds: (process.env.ADMIN_USER_IDS || '').split(',').map(id => id.trim()).filter(Boolean),
  },
};
