const axios = require('axios');
const fs = require('fs');

const API_URL = process.env.API_URL || 'http://localhost:5005';
const TOTAL_REQUESTS = parseInt(process.env.TOTAL_REQUESTS || '5000', 10);
const CONCURRENT_REQUESTS = parseInt(process.env.CONCURRENT_REQUESTS || '50', 10);
const TEST_URLS = [
  'https://unsplash.com',
  'https://www.pexels.com',
  'https://picsum.photos',
  'https://books.toscrape.com',
  'https://www.pexels.com/videos',
];
const JOB_IDS_FILE = process.env.JOB_IDS_FILE || 'job-ids.json';

function getRandomUrl() {
  return TEST_URLS[Math.floor(Math.random() * TEST_URLS.length)];
}

function createScrapeJob(urls) {
  return axios.post(`${API_URL}/api/scrape`, { urls }, { timeout: 30000 });
}

async function runLoadTest() {
  console.log('='.repeat(60));
  console.log('Load Test Configuration:');
  console.log(`  API URL: ${API_URL}`);
  console.log(`  Total Requests: ${TOTAL_REQUESTS}`);
  console.log(`  Concurrent Requests: ${CONCURRENT_REQUESTS}`);
  console.log(`  URLs per Request: 1`);
  console.log('='.repeat(60));
  console.log('\nStarting load test...\n');

  const startTime = Date.now();
  const results = {
    total: 0,
    success: 0,
    failed: 0,
    errors: [],
    responseTimes: [],
    jobIds: [],
  };

  const batches = Math.ceil(TOTAL_REQUESTS / CONCURRENT_REQUESTS);

  for (let batch = 0; batch < batches; batch++) {
    const batchStart = batch * CONCURRENT_REQUESTS;
    const batchEnd = Math.min(batchStart + CONCURRENT_REQUESTS, TOTAL_REQUESTS);
    const batchSize = batchEnd - batchStart;

    console.log(`Batch ${batch + 1}/${batches}: Sending ${batchSize} requests...`);

    const promises = [];
    for (let i = 0; i < batchSize; i++) {
      const requestStart = Date.now();
      const promise = createScrapeJob([getRandomUrl()])
        .then((response) => {
          const responseTime = Date.now() - requestStart;
          results.success++;
          results.responseTimes.push(responseTime);
          if (response.data?.jobId) {
            results.jobIds.push(response.data.jobId);
          }
          return { success: true, responseTime, jobId: response.data?.jobId };
        })
        .catch((error) => {
          const responseTime = Date.now() - requestStart;
          results.failed++;
          const errorMsg = error.response?.data || error.message;
          results.errors.push({
            error: errorMsg,
            responseTime,
          });
          return { success: false, responseTime, error: errorMsg };
        })
        .finally(() => {
          results.total++;
        });

      promises.push(promise);
    }

    const batchResults = await Promise.all(promises);
    const batchSuccess = batchResults.filter((r) => r.success).length;
    const batchFailed = batchResults.filter((r) => !r.success).length;
    const avgResponseTime =
      batchResults.reduce((sum, r) => sum + r.responseTime, 0) / batchResults.length;

    console.log(
      `  ✓ Success: ${batchSuccess}, ✗ Failed: ${batchFailed}, Avg Response Time: ${avgResponseTime.toFixed(2)}ms`,
    );

    if (batch < batches - 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  const endTime = Date.now();
  const totalTime = endTime - startTime;
  const avgResponseTime = results.responseTimes.reduce((a, b) => a + b, 0) / results.responseTimes.length || 0;
  const minResponseTime = Math.min(...results.responseTimes, 0);
  const maxResponseTime = Math.max(...results.responseTimes, 0);
  const p95ResponseTime = results.responseTimes.sort((a, b) => a - b)[
    Math.floor(results.responseTimes.length * 0.95)
  ] || 0;
  const p99ResponseTime = results.responseTimes.sort((a, b) => a - b)[
    Math.floor(results.responseTimes.length * 0.99)
  ] || 0;

  console.log('\n' + '='.repeat(60));
  console.log('Load Test Results:');
  console.log('='.repeat(60));
  console.log(`Total Requests: ${results.total}`);
  console.log(`Successful: ${results.success} (${((results.success / results.total) * 100).toFixed(2)}%)`);
  console.log(`Failed: ${results.failed} (${((results.failed / results.total) * 100).toFixed(2)}%)`);
  console.log(`Total Time: ${(totalTime / 1000).toFixed(2)}s`);
  console.log(`Requests per Second: ${(results.total / (totalTime / 1000)).toFixed(2)}`);
  console.log('\nResponse Time Statistics:');
  console.log(`  Average: ${avgResponseTime.toFixed(2)}ms`);
  console.log(`  Min: ${minResponseTime}ms`);
  console.log(`  Max: ${maxResponseTime}ms`);
  console.log(`  P95: ${p95ResponseTime}ms`);
  console.log(`  P99: ${p99ResponseTime}ms`);

  if (results.errors.length > 0) {
    console.log(`\nErrors (showing first 10):`);
    results.errors.slice(0, 10).forEach((err, idx) => {
      console.log(`  ${idx + 1}. ${JSON.stringify(err.error)} (${err.responseTime}ms)`);
    });
  }

  console.log(`\nJob IDs created: ${results.jobIds.length}`);
  
  if (results.jobIds.length > 0) {
    fs.writeFileSync(JOB_IDS_FILE, JSON.stringify(results.jobIds, null, 2));
    console.log(`Job IDs saved to ${JOB_IDS_FILE}`);
    console.log(`Run 'yarn load-test:monitor' to monitor job completion`);
  }
  
  console.log('='.repeat(60));

  const successRate = (results.success / results.total) * 100;
  if (successRate >= 95) {
    console.log('\n✅ Load test PASSED: Success rate >= 95%');
    process.exit(0);
  } else {
    console.log('\n❌ Load test FAILED: Success rate < 95%');
    process.exit(1);
  }
}

runLoadTest().catch((error) => {
  console.error('Load test error:', error);
  process.exit(1);
});
