const TelegramBot = require('node-telegram-bot-api');
const config = require('../config');
const pollService = require('../services/pollService');
const excelService = require('../services/excelService');

class LunchPollBot {
  constructor() {
    this.bot = new TelegramBot(config.telegram.botToken, { polling: true });
    this.setupEventHandlers();
    this.setupScheduledTasks();
    console.log('Lunch Poll Bot initialized');
  }

  setupScheduledTasks() {
    // Check every minute for poll creation and closing
    setInterval(async () => {
      try {
        await this.checkAndCreateDailyPoll();
        await this.checkAndClosePoll();
      } catch (error) {
        console.error('Error in scheduled tasks:', error);
      }
    }, 60000); // Check every minute

    console.log('Scheduled tasks set up: Daily poll at 9 AM, Close at 11 AM');
  }

  async checkAndCreateDailyPoll() {
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    const currentDay = now.getDate();
    
    // Check if it's time to create poll (9:00 AM)
    if (currentHour === config.poll.scheduleHour && currentMinute === config.poll.scheduleMinute) {
      // Check if poll already exists for today
      const existingPoll = await pollService.getTodaysPoll();
      
      if (!existingPoll) {
        await this.createDailyPoll();
      }
    }
  }

  async checkAndClosePoll() {
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    
    // Check if it's time to close poll (11:00 AM)
    if (currentHour === config.poll.closeHour && currentMinute === config.poll.closeMinute) {
      const todaysPoll = await pollService.getTodaysPoll();
      
      if (todaysPoll && todaysPoll.is_active) {
        await this.closeTodaysPoll(todaysPoll);
      }
    }
  }

  async createDailyPoll() {
    try {
      // Get admin chat ID from config (use first admin)
      const adminChatId = config.admin.userIds[0];
      
      if (!adminChatId) {
        console.error('No admin chat ID configured for automatic poll creation');
        return;
      }

      // Set deadline to 11 AM today
      const deadline = new Date();
      deadline.setHours(config.poll.closeHour, config.poll.closeMinute, 0, 0);
      
      // If it's already past 11 AM, set deadline to 11 AM tomorrow
      if (deadline.getTime() < Date.now()) {
        deadline.setDate(deadline.getDate() + 1);
      }

      // Create inline keyboard with 5 options (4 sets + 1 special)
      const optionNames = [
        '🍽️ Set 1',
        '🍽️ Set 2', 
        '🍽️ Set 3',
        '🍽️ Set 4',
        '⭐ Special Set'
      ];

      const inlineKeyboard = optionNames.map((name, index) => [
        {
          text: name,
          callback_data: `vote:new:${index + 1}`,
        }
      ]);

      const dateStr = new Date().toLocaleDateString('en-US', { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      });

      // Send the poll message
      const pollMessage = await this.bot.sendMessage(
        adminChatId,
        `🍱 *Lunch Poll - ${dateStr}*\\n\\n` +
        `Please select your preferred lunch option.\\n` +
        `Each meal costs *${config.poll.pricePerMeal.toLocaleString()} sums*\\n\\n` +
        `⏰ Poll closes at 11:00 AM\\n` +
        `📊 Options: 4 Regular Sets + 1 Special Set\\n\\n` +
        `_Click an option below to vote._`,
        {
          reply_markup: {
            inline_keyboard: inlineKeyboard,
          },
          parse_mode: 'Markdown',
        }
      );

      // Create the poll in database
      const poll = await pollService.createPoll(
        `Lunch Poll - ${dateStr}`,
        adminChatId,
        pollMessage.message_id,
        deadline
      );

      // Update callback data with actual poll ID
      const updatedKeyboard = optionNames.map((name, index) => [
        {
          text: name,
          callback_data: `vote:${poll.id}:${index + 1}`,
        }
      ]);

      // Edit the message with updated callback data
      await this.bot.editMessageReplyMarkup(
        {
          inline_keyboard: updatedKeyboard,
        },
        {
          chat_id: adminChatId,
          message_id: pollMessage.message_id,
        }
      );

      console.log(`✅ Daily poll #${poll.id} created automatically for ${dateStr}`);
      
      // Notify admins
      for (const adminId of config.admin.userIds) {
        await this.bot.sendMessage(
          parseInt(adminId, 10),
          `✅ Today's lunch poll has been created!\\n` +
          `Poll ID: #${poll.id}\\n` +
          `Deadline: 11:00 AM\\n` +
          `Price per meal: ${config.poll.pricePerMeal.toLocaleString()} sums`,
          { parse_mode: 'Markdown' }
        );
      }
    } catch (error) {
      console.error('Error creating daily poll:', error);
    }
  }

  async closeTodaysPoll(poll) {
    try {
      await pollService.closePoll(poll.id);
      
      // Get final results
      const results = await pollService.getPollResults(poll.id);
      
      let message = `🔒 *Poll Closed - Final Results*\\n\\n`;
      message += `📊 Total Votes: *${results.totalVotes}*\\n`;
      message += `💰 Total Amount: *${results.totalAmount.toLocaleString()} sums*\\n\\n`;
      message += `*Breakdown by Option:*\\n`;

      const optionNames = ['Set 1', 'Set 2', 'Set 3', 'Set 4', 'Special Set'];
      
      for (let i = 1; i <= config.poll.numOptions; i++) {
        const count = results.voteCounts[i] || 0;
        const amount = count * config.poll.pricePerMeal;
        const percentage = results.totalVotes > 0 ? ((count / results.totalVotes) * 100).toFixed(1) : 0;
        
        if (count > 0) {
          message += `${optionNames[i-1]}: ${count} votes (${percentage}%) - ${amount.toLocaleString()} sums\\n`;
        }
      }

      // Send to all admins
      for (const adminId of config.admin.userIds) {
        await this.bot.sendMessage(
          parseInt(adminId, 10),
          message,
          { parse_mode: 'Markdown' }
        );
      }

      console.log(`🔒 Poll #${poll.id} closed automatically with ${results.totalVotes} votes`);
    } catch (error) {
      console.error('Error closing poll:', error);
    }
  }

  setupEventHandlers() {
    // Handle text messages
    this.bot.on('text', async (msg) => {
      try {
        await this.handleTextMessage(msg);
      } catch (error) {
        console.error('Error handling text message:', error);
      }
    });

    // Handle callback queries (inline button clicks)
    this.bot.on('callback_query', async (query) => {
      try {
        await this.handleCallbackQuery(query);
      } catch (error) {
        console.error('Error handling callback query:', error);
      }
    });

    // Handle new chat members (optional - removed MongoDB dependency)
    this.bot.on('new_chat_members', async (msg) => {
      const chatId = msg.chat.id;
      for (const member of msg.new_chat_members) {
        await this.bot.sendMessage(
          chatId,
          `👋 Welcome ${member.first_name}! Use /help to learn how to vote for lunch.`
        );
      }
    });

    console.log('Event handlers set up successfully');
  }

  async handleTextMessage(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const username = msg.from.username;
    const firstName = msg.from.first_name;
    const lastName = msg.from.last_name;
    const text = msg.text.trim().toLowerCase();

    // Check if admin command
    if (config.admin.userIds.includes(userId.toString())) {
      if (text === '/startpoll' || text.startsWith('/startpoll ')) {
        await this.handleStartPollCommand(msg);
        return;
      }

      if (text === '/closepoll') {
        await this.handleClosePollCommand(msg);
        return;
      }

      if (text === '/results') {
        await this.handleResultsCommand(msg);
        return;
      }

      if (text === '/export') {
        await this.handleExportCommand(msg);
        return;
      }

      if (text === '/help') {
        await this.handleHelpCommand(msg, true);
        return;
      }
    }

    // Regular user commands
    if (text === '/start' || text === '/help') {
      await this.handleHelpCommand(msg, false);
      return;
    }

    if (text === '/vote' || text === '/currentpoll') {
      await this.handleCurrentPollCommand(msg);
      return;
    }

    if (text === '/myvote') {
      await this.handleMyVoteCommand(msg);
      return;
    }
  }

  async handleCallbackQuery(query) {
    const chatId = query.message.chat.id;
    const userId = query.from.id;
    const data = query.data;

    // Parse callback data: vote:pollId:optionNumber
    if (data.startsWith('vote:')) {
      const [, pollIdStr, optionStr] = data.split(':');
      const pollId = parseInt(pollIdStr, 10);
      const optionNumber = parseInt(optionStr, 10);

      try {
        const vote = await pollService.submitVote(
          pollId,
          userId,
          query.from.username,
          query.from.first_name,
          query.from.last_name,
          optionNumber
        );

        // Answer callback query with success message
        await this.bot.answerCallbackQuery(query.id, {
          text: `✓ Your vote for Option ${optionNumber} has been recorded!`,
          show_alert: false,
        });

        // Update the poll message to show updated results
        await this.updatePollMessage(chatId, query.message.message_id, pollId);
      } catch (error) {
        await this.bot.answerCallbackQuery(query.id, {
          text: `Error: ${error.message}`,
          show_alert: true,
        });
      }
    }

    // Export result request
    if (data.startsWith('export:')) {
      const pollId = parseInt(data.split(':')[1], 10);
      
      try {
        const filePath = await excelService.exportPollToExcel(pollId);
        
        // Send the file to the admin
        const fileStream = require('fs').createReadStream(filePath);
        await this.bot.sendDocument(chatId, fileStream, {
          caption: `Poll #${pollId} Results Export`,
        });
        
        await this.bot.answerCallbackQuery(query.id, {
          text: 'Export successful!',
          show_alert: false,
        });
      } catch (error) {
        await this.bot.answerCallbackQuery(query.id, {
          text: `Export failed: ${error.message}`,
          show_alert: true,
        });
      }
    }
  }

  async handleStartPollCommand(msg) {
    const chatId = msg.chat.id;
    const args = msg.text.split(' ');
    
    // Default values
    let numOptions = 5; // Default number of lunch options
    let deadlineHours = config.poll.deadlineHours;

    // Parse arguments: /startpoll [numOptions] [deadlineHours]
    if (args.length >= 2) {
      numOptions = parseInt(args[1], 10);
      if (isNaN(numOptions) || numOptions < 2 || numOptions > 10) {
        await this.bot.sendMessage(chatId, 
          '❌ Invalid number of options. Please choose between 2 and 10.',
          { reply_to_message_id: msg.message_id }
        );
        return;
      }
    }

    if (args.length >= 3) {
      deadlineHours = parseInt(args[2], 10);
      if (isNaN(deadlineHours) || deadlineHours < 1 || deadlineHours > 24) {
        await this.bot.sendMessage(chatId, 
          '❌ Invalid deadline. Please choose between 1 and 24 hours.',
          { reply_to_message_id: msg.message_id }
        );
        return;
      }
    }

    try {
      // Create inline keyboard with options
      const inlineKeyboard = [];
      for (let i = 1; i <= numOptions; i++) {
        inlineKeyboard.push([
          {
            text: `🍽️ Option ${i}`,
            callback_data: `vote:new:${i}`,
          },
        ]);
      }

      // Send the poll message first to get message_id
      const pollMessage = await this.bot.sendMessage(
        chatId,
        `🍱 *Lunch Poll Created!*\n\n` +
        `Please select your preferred lunch option.\n\n` +
        `⏰ Deadline: ${deadlineHours} hour(s) from now\n` +
        `📊 Options: ${numOptions}\n\n` +
        `_Click an option below to vote._`,
        {
          reply_markup: {
            inline_keyboard: inlineKeyboard,
          },
          parse_mode: 'Markdown',
        }
      );

      // Now create the poll in database with actual message_id
      const poll = await pollService.createPoll(
        `Lunch Poll - ${new Date().toLocaleDateString()}`,
        numOptions,
        deadlineHours,
        chatId,
        pollMessage.message_id
      );

      // Update callback data with actual poll ID
      const updatedKeyboard = [];
      for (let i = 1; i <= numOptions; i++) {
        updatedKeyboard.push([
          {
            text: `🍽️ Option ${i}`,
            callback_data: `vote:${poll.id}:${i}`,
          },
        ]);
      }

      // Edit the message with updated callback data
      await this.bot.editMessageReplyMarkup(
        {
          inline_keyboard: updatedKeyboard,
        },
        {
          chat_id: chatId,
          message_id: pollMessage.message_id,
        }
      );

      await this.bot.sendMessage(
        chatId,
        `✅ Poll #${poll.id} created successfully!\n` +
        `Deadline: ${poll.deadline.toLocaleString()}`,
        { reply_to_message_id: msg.message_id }
      );
    } catch (error) {
      console.error('Error creating poll:', error);
      await this.bot.sendMessage(
        chatId,
        `❌ Error creating poll: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async handleClosePollCommand(msg) {
    const chatId = msg.chat.id;
    const args = msg.text.split(' ');

    if (args.length < 2) {
      await this.bot.sendMessage(
        chatId,
        '❌ Usage: /closepoll <poll_id>\nUse /results to see active polls.',
        { reply_to_message_id: msg.message_id }
      );
      return;
    }

    const pollId = parseInt(args[1], 10);
    
    try {
      const success = await pollService.closePoll(pollId);
      
      if (success) {
        await this.bot.sendMessage(
          chatId,
          `✅ Poll #${pollId} has been closed.`,
          { reply_to_message_id: msg.message_id }
        );
      } else {
        await this.bot.sendMessage(
          chatId,
          `❌ Poll #${pollId} not found or already closed.`,
          { reply_to_message_id: msg.message_id }
        );
      }
    } catch (error) {
      await this.bot.sendMessage(
        chatId,
        `❌ Error closing poll: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async handleResultsCommand(msg) {
    const chatId = msg.chat.id;
    const args = msg.text.split(' ');

    try {
      if (args.length >= 2) {
        // Show specific poll results
        const pollId = parseInt(args[1], 10);
        const results = await pollService.getPollResults(pollId);

        let message = `📊 *Poll Results: ${results.poll.title}*\n\n`;
        message += `Total Votes: ${results.totalVotes}\n\n`;
        message += '*Breakdown by Option:*\n';

        for (let i = 1; i <= 10; i++) {
          const count = results.voteCounts[i] || 0;
          if (count > 0) {
            const percentage = ((count / results.totalVotes) * 100).toFixed(1);
            message += `Option ${i}: ${count} votes (${percentage}%)\n`;
          }
        }

        // Add export button for admins
        const isAdmin = config.admin.userIds.includes(msg.from.id.toString());
        const replyMarkup = isAdmin ? {
          inline_keyboard: [[
            { text: '📥 Export to Excel', callback_data: `export:${pollId}` }
          ]]
        } : {};

        await this.bot.sendMessage(chatId, message, {
          parse_mode: 'Markdown',
          reply_markup: replyMarkup,
          reply_to_message_id: msg.message_id,
        });
      } else {
        // Show all active polls
        const activePolls = await pollService.getActivePolls();

        if (activePolls.length === 0) {
          await this.bot.sendMessage(
            chatId,
            '📭 No active polls at the moment.',
            { reply_to_message_id: msg.message_id }
          );
          return;
        }

        let message = '📊 *Active Polls:*\n\n';
        for (const poll of activePolls) {
          const voteCountResult = await pollService.query(
            'SELECT COUNT(*) FROM votes WHERE poll_id = $1',
            [poll.id]
          );
          const voteCount = parseInt(voteCountResult.rows[0].count, 10);
          
          message += `• Poll #${poll.id}: ${poll.title}\n`;
          message += `  Votes: ${voteCount} | Deadline: ${poll.deadline.toLocaleString()}\n\n`;
        }

        await this.bot.sendMessage(chatId, message, {
          parse_mode: 'Markdown',
          reply_to_message_id: msg.message_id,
        });
      }
    } catch (error) {
      await this.bot.sendMessage(
        chatId,
        `❌ Error fetching results: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async handleExportCommand(msg) {
    const chatId = msg.chat.id;

    try {
      const filePath = await excelService.exportAllPollsSummary();
      
      const fileStream = require('fs').createReadStream(filePath);
      await this.bot.sendDocument(chatId, fileStream, {
        caption: '📊 All Polls Summary Export',
      });
    } catch (error) {
      await this.bot.sendMessage(
        chatId,
        `❌ Error exporting data: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async handleHelpCommand(msg, isAdmin) {
    const chatId = msg.chat.id;
    
    let message = `🍱 *Lunch Poll Bot Help*\n\n` +
      `*Available Commands:*\n` +
      `/vote - View current active poll\n` +
      `/myvote - Check your current vote\n` +
      `/help - Show this help message\n\n`;

    if (isAdmin) {
      message += `*Admin Commands:*\n` +
        `/startpoll [options] [hours] - Create a new poll\n` +
        `  • options: Number of lunch options (2-10, default: 5)\n` +
        `  • hours: Poll duration in hours (1-24, default: ${config.poll.deadlineHours})\n` +
        `/closepoll <id> - Close a specific poll\n` +
        `/results [id] - View poll results (all active or specific poll)\n` +
        `/export - Export all polls summary to Excel\n\n` +
        `*Example:*\n` +
        `\`/startpoll 5 2\` - Create poll with 5 options, 2 hour deadline`;
    }

    await this.bot.sendMessage(chatId, message, {
      parse_mode: 'Markdown',
      reply_to_message_id: msg.message_id,
    });
  }

  async handleCurrentPollCommand(msg) {
    const chatId = msg.chat.id;

    try {
      const activePolls = await pollService.getActivePolls();

      if (activePolls.length === 0) {
        await this.bot.sendMessage(
          chatId,
          '📭 No active polls at the moment. Check back later!',
          { reply_to_message_id: msg.message_id }
        );
        return;
      }

      // Show the most recent active poll
      const poll = activePolls[0];
      const results = await pollService.getPollResults(poll.id);

      let message = `🍱 *Current Active Poll*\n\n` +
        `*${poll.title}*\n\n` +
        `Total Votes: ${results.totalVotes}\n` +
        `Deadline: ${poll.deadline.toLocaleString()}\n\n` +
        `*Current Standings:*\n`;

      for (let i = 1; i <= 10; i++) {
        const count = results.voteCounts[i] || 0;
        if (count > 0) {
          const bar = '█'.repeat(Math.round((count / results.totalVotes) * 10));
          message += `Option ${i}: ${bar} ${count}\n`;
        }
      }

      message += `\nUse /vote to cast your vote!`;

      await this.bot.sendMessage(chatId, message, {
        parse_mode: 'Markdown',
        reply_to_message_id: msg.message_id,
      });
    } catch (error) {
      await this.bot.sendMessage(
        chatId,
        `❌ Error: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async handleMyVoteCommand(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    try {
      const activePolls = await pollService.getActivePolls();

      if (activePolls.length === 0) {
        await this.bot.sendMessage(
          chatId,
          '📭 No active polls at the moment.',
          { reply_to_message_id: msg.message_id }
        );
        return;
      }

      const poll = activePolls[0];
      
      // Get user's vote for this poll
      const voteResult = await pollService.query(
        'SELECT * FROM votes WHERE poll_id = $1 AND user_id = $2',
        [poll.id, userId]
      );

      if (voteResult.rows.length === 0) {
        await this.bot.sendMessage(
          chatId,
          `You haven't voted in the current poll yet.\nUse /vote to cast your vote!`,
          { reply_to_message_id: msg.message_id }
        );
      } else {
        const vote = voteResult.rows[0];
        await this.bot.sendMessage(
          chatId,
          `✅ Your current vote: *Option ${vote.option_number}*\n` +
          `Voted at: ${new Date(vote.voted_at).toLocaleString()}\n\n` +
          `You can change your vote by voting again.`,
          { parse_mode: 'Markdown', reply_to_message_id: msg.message_id }
        );
      }
    } catch (error) {
      await this.bot.sendMessage(
        chatId,
        `❌ Error: ${error.message}`,
        { reply_to_message_id: msg.message_id }
      );
    }
  }

  async updatePollMessage(chatId, messageId, pollId) {
    try {
      const results = await pollService.getPollResults(pollId);
      
      let message = `🍱 *${results.poll.title}*\n\n` +
        `Total Votes: ${results.totalVotes}\n` +
        `Deadline: ${new Date(results.poll.deadline).toLocaleString()}\n\n` +
        `*Current Results:*\n`;

      for (let i = 1; i <= 10; i++) {
        const count = results.voteCounts[i] || 0;
        if (count > 0) {
          const percentage = ((count / results.totalVotes) * 100).toFixed(0);
          const bar = '█'.repeat(Math.round((count / results.totalVotes) * 10));
          message += `Option ${i}: ${bar} ${count} (${percentage}%)\n`;
        }
      }

      // Rebuild inline keyboard
      const numOptions = Object.keys(results.voteCounts).length || 5;
      const inlineKeyboard = [];
      for (let i = 1; i <= Math.max(numOptions, 5); i++) {
        const count = results.voteCounts[i] || 0;
        inlineKeyboard.push([
          {
            text: `🍽️ Option ${i} ${count > 0 ? `(${count})` : ''}`,
            callback_data: `vote:${pollId}:${i}`,
          },
        ]);
      }

      await this.bot.editMessageText(message, {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: inlineKeyboard,
        },
      });
    } catch (error) {
      console.error('Error updating poll message:', error);
    }
  }

  start() {
    console.log('Starting Lunch Poll Bot...');
    this.bot.on('polling_error', (error) => {
      console.error('Polling error:', error);
    });
  }
}

module.exports = LunchPollBot;
