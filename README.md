# Telegram Lunch Poll Bot

A professional Telegram bot for collecting daily lunch orders from employees with automatic poll creation, cost calculation, and comprehensive statistics.

## Features

- **Automatic Daily Polls**: Creates polls every day at 9:00 AM automatically
- **Auto-Close**: Polls close automatically at 11:00 AM
- **Fixed Menu Options**: 4 regular lunch sets + 1 special set (5 options total)
- **Cost Calculation**: Automatically calculates total cost (35,000 sums per meal)
- **Real-time Results**: Live vote counts and statistics
- **Admin Dashboard**: Comprehensive statistics for administrators
- **Excel Export**: Export poll results to Excel format
- **PostgreSQL Database**: Reliable data storage with cost tracking

## Configuration

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_here
DATABASE_URL=postgresql://username:password@localhost:5432/lunch_polls
EXCEL_EXPORT_PATH=./exports

# Poll Schedule - Opens at 9:00 AM every day
POLL_SCHEDULE_HOUR=9
POLL_SCHEDULE_MINUTE=0

# Poll Close Time - Closes at 11:00 AM every day
POLL_CLOSE_HOUR=11
POLL_CLOSE_MINUTE=0

# Price per meal in sums
PRICE_PER_MEAL=35000

# Admin User IDs (comma-separated)
ADMIN_USER_IDS=123456789,987654321
```

### Getting Your Telegram Bot Token

1. Open Telegram and search for @BotFather
2. Send `/newbot` command
3. Follow the instructions to create your bot
4. Copy the API token provided

### Finding Your Telegram User ID

1. Search for @userinfobot on Telegram
2. Start a chat and it will show your user ID
3. Add your ID to `ADMIN_USER_IDS`

## Installation

1. Install dependencies:
```bash
npm install
```

2. Set up PostgreSQL database:
```bash
psql -U postgres -f database_setup.sql
```

Or manually run the SQL commands in `database_setup.sql`

3. Configure environment variables (see above)

4. Start the bot:
```bash
npm start
```

## Usage

### For Employees

- **/start** or **/help** - Show help message
- **/vote** or **/currentpoll** - View current active poll
- **/myvote** - Check your current vote

### For Admins

All admin commands are available to users listed in `ADMIN_USER_IDS`:

- **/stats** - View today's statistics with costs
- **/stats [YYYY-MM-DD]** - View statistics for a specific date
- **/monthly [YYYY-MM]** - View monthly statistics
- **/results [poll_id]** - View detailed poll results
- **/export** - Export all polls to Excel
- **/closepoll [poll_id]** - Manually close a poll
- **/startpoll** - Manually create a poll (if needed)

## Statistics Features

### Daily Statistics (`/stats`)
- Total votes count
- Total amount (votes × 35,000 sums)
- Breakdown by option with vote counts and amounts
- Percentage distribution

### Monthly Statistics (`/monthly`)
- Total polls in month
- Total votes and amount
- Average votes per day
- Average amount per day
- Daily breakdown

### Automatic Reports
When the poll closes at 11:00 AM, admins automatically receive:
- Final vote count
- Total amount to collect
- Breakdown by lunch set option

## Database Schema

### polls table
- `id` - Primary key
- `title` - Poll title
- `poll_date` - Date of the poll
- `deadline` - Closing time
- `is_active` - Whether poll is accepting votes
- `is_closed` - Whether poll is closed
- `total_votes` - Cached vote count
- `total_amount` - Cached total amount

### votes table
- `id` - Primary key
- `poll_id` - Reference to poll
- `user_id` - Telegram user ID
- `option_number` - Selected lunch option (1-5)
- `voted_at` - Timestamp

## Project Structure

```
├── config/
│   ├── .env.example
│   └── index.js
├── models/
│   ├── database.js          # PostgreSQL setup
│   └── mongodb.js           # (optional, not used)
├── services/
│   ├── bot.js               # Telegram bot logic
│   ├── pollService.js       # Business logic & statistics
│   └── excelService.js      # Excel export
├── src/
│   └── index.js             # Application entry point
├── exports/                  # Excel export directory
├── database_setup.sql        # Database schema
├── package.json
└── README.md
```

## Requirements

- Node.js 14+
- PostgreSQL 12+
- Telegram Bot Token

## License

MIT
