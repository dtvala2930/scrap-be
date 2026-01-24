export const SCRAPE_QUEUE = {
  name: 'scrape',
  config: {
    removeOnComplete: {
      age: 3600,
      count: 1000,
    },
    removeOnFail: {
      age: 24 * 3600,
    },
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      timeout: 120000,
      removeOnComplete: true,
      removeOnFail: false,
    },
  },
  job: {
    scrapeUrl: 'scrape-url',
  },
  concurrency: Number.parseInt(process.env.SCRAPE_CONCURRENCY || '30', 10),
};
