const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs').promises;
const config = require('../config');
const db = require('../models/database');

/**
 * Export poll results to Excel file
 * @param {number} pollId - The ID of the poll to export
 * @returns {Promise<string>} - Path to the exported file
 */
async function exportPollToExcel(pollId) {
  try {
    // Ensure export directory exists
    await fs.mkdir(config.excel.exportPath, { recursive: true });

    // Fetch poll details
    const pollResult = await db.query(
      'SELECT * FROM polls WHERE id = $1',
      [pollId]
    );

    if (pollResult.rows.length === 0) {
      throw new Error('Poll not found');
    }

    const poll = pollResult.rows[0];

    // Fetch all votes for this poll
    const votesResult = await db.query(
      `SELECT v.*, p.title as poll_title 
       FROM votes v 
       JOIN polls p ON v.poll_id = p.id 
       WHERE v.poll_id = $1 
       ORDER BY v.voted_at`,
      [pollId]
    );

    const votes = votesResult.rows;

    // Create workbook and worksheet
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Poll Results');

    // Set column headers
    worksheet.columns = [
      { header: 'ID', key: 'id', width: 10 },
      { header: 'Poll Title', key: 'poll_title', width: 30 },
      { header: 'User ID', key: 'user_id', width: 15 },
      { header: 'Username', key: 'username', width: 20 },
      { header: 'First Name', key: 'first_name', width: 20 },
      { header: 'Last Name', key: 'last_name', width: 20 },
      { header: 'Option Number', key: 'option_number', width: 15 },
      { header: 'Voted At', key: 'voted_at', width: 25 },
    ];

    // Style header row
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFD3D3D3' },
    };

    // Add data rows
    votes.forEach((vote) => {
      worksheet.addRow({
        id: vote.id,
        poll_title: vote.poll_title,
        user_id: vote.user_id,
        username: vote.username || 'N/A',
        first_name: vote.first_name || 'N/A',
        last_name: vote.last_name || 'N/A',
        option_number: vote.option_number,
        voted_at: vote.voted_at.toISOString(),
      });
    });

    // Add summary section
    const summaryRow = votes.length + 3;
    worksheet.getCell(`A${summaryRow}`).value = 'Summary Statistics';
    worksheet.getCell(`A${summaryRow}`).font = { bold: true };

    // Count votes per option
    const optionCounts = {};
    votes.forEach((vote) => {
      const option = vote.option_number;
      optionCounts[option] = (optionCounts[option] || 0) + 1;
    });

    let rowIdx = summaryRow + 1;
    Object.entries(optionCounts).forEach(([option, count]) => {
      worksheet.getCell(`A${rowIdx}`).value = `Option ${option}`;
      worksheet.getCell(`B${rowIdx}`).value = count;
      rowIdx++;
    });

    // Total votes
    worksheet.getCell(`A${rowIdx}`).value = 'Total Votes';
    worksheet.getCell(`B${rowIdx}`).value = votes.length;
    worksheet.getCell(`A${rowIdx}`).font = { bold: true };

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `poll_${pollId}_results_${timestamp}.xlsx`;
    const filePath = path.join(config.excel.exportPath, filename);

    // Write file
    await workbook.xlsx.writeFile(filePath);

    console.log(`Excel file exported successfully: ${filePath}`);
    return filePath;
  } catch (error) {
    console.error('Error exporting to Excel:', error);
    throw error;
  }
}

/**
 * Export all active polls summary
 */
async function exportAllPollsSummary() {
  try {
    await fs.mkdir(config.excel.exportPath, { recursive: true });

    const pollsResult = await db.query(
      'SELECT p.*, COUNT(v.id) as vote_count FROM polls p LEFT JOIN votes v ON p.id = v.poll_id GROUP BY p.id ORDER BY p.created_at DESC'
    );

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('All Polls Summary');

    worksheet.columns = [
      { header: 'Poll ID', key: 'id', width: 10 },
      { header: 'Title', key: 'title', width: 40 },
      { header: 'Created At', key: 'created_at', width: 25 },
      { header: 'Deadline', key: 'deadline', width: 25 },
      { header: 'Is Active', key: 'is_active', width: 15 },
      { header: 'Total Votes', key: 'vote_count', width: 15 },
    ];

    worksheet.getRow(1).font = { bold: true };

    pollsResult.rows.forEach((poll) => {
      worksheet.addRow({
        id: poll.id,
        title: poll.title,
        created_at: poll.created_at.toISOString(),
        deadline: poll.deadline.toISOString(),
        is_active: poll.is_active ? 'Yes' : 'No',
        vote_count: parseInt(poll.vote_count, 10),
      });
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `all_polls_summary_${timestamp}.xlsx`;
    const filePath = path.join(config.excel.exportPath, filename);

    await workbook.xlsx.writeFile(filePath);

    console.log(`All polls summary exported: ${filePath}`);
    return filePath;
  } catch (error) {
    console.error('Error exporting all polls summary:', error);
    throw error;
  }
}

module.exports = {
  exportPollToExcel,
  exportAllPollsSummary,
};
