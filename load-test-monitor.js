const axios = require('axios');

const API_URL = process.env.API_URL || 'http://localhost:5005';
const JOB_IDS_FILE = process.env.JOB_IDS_FILE || 'job-ids.json';
const fs = require('fs');

async function monitorJobs(jobIds) {
  console.log(`Monitoring ${jobIds.length} jobs...\n`);

  const results = {
    total: jobIds.length,
    queued: 0,
    processing: 0,
    completed: 0,
    failed: 0,
    unknown: 0,
    startTime: Date.now(),
  };

  const checkJobStatus = async (jobId) => {
    try {
      const response = await axios.get(`${API_URL}/api/scrape/status/${jobId}`, {
        timeout: 5000,
      });
      return response.data?.status || 'unknown';
    } catch (error) {
      return 'unknown';
    }
  };

  let allCompleted = false;
  const checkInterval = 5000;
  let iteration = 0;

  while (!allCompleted && iteration < 120) {
    iteration++;
    const statusCounts = {
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      unknown: 0,
    };

    const statusPromises = jobIds.map((jobId) => checkJobStatus(jobId));
    const statuses = await Promise.all(statusPromises);

    statuses.forEach((status) => {
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    });

    results.queued = statusCounts.queued;
    results.processing = statusCounts.processing;
    results.completed = statusCounts.completed;
    results.failed = statusCounts.failed;
    results.unknown = statusCounts.unknown;

    const elapsed = ((Date.now() - results.startTime) / 1000).toFixed(0);
    console.log(
      `[${elapsed}s] Queued: ${results.queued}, Processing: ${results.processing}, Completed: ${results.completed}, Failed: ${results.failed}, Unknown: ${results.unknown}`,
    );

    allCompleted = results.completed + results.failed === results.total;

    if (!allCompleted) {
      await new Promise((resolve) => setTimeout(resolve, checkInterval));
    }
  }

  const totalTime = ((Date.now() - results.startTime) / 1000).toFixed(2);
  console.log('\n' + '='.repeat(60));
  console.log('Final Results:');
  console.log('='.repeat(60));
  console.log(`Total Jobs: ${results.total}`);
  console.log(`Completed: ${results.completed} (${((results.completed / results.total) * 100).toFixed(2)}%)`);
  console.log(`Failed: ${results.failed} (${((results.failed / results.total) * 100).toFixed(2)}%)`);
  console.log(`Total Time: ${totalTime}s`);
  console.log(`Average Time per Job: ${(totalTime / results.total).toFixed(2)}s`);
  console.log('='.repeat(60));

  return results;
}

async function main() {
  let jobIds = [];

  if (fs.existsSync(JOB_IDS_FILE)) {
    const data = fs.readFileSync(JOB_IDS_FILE, 'utf8');
    jobIds = JSON.parse(data);
    console.log(`Loaded ${jobIds.length} job IDs from ${JOB_IDS_FILE}`);
  } else {
    console.log('No job IDs file found. Please run load-test.js first.');
    process.exit(1);
  }

  await monitorJobs(jobIds);
}

main().catch((error) => {
  console.error('Monitor error:', error);
  process.exit(1);
});
