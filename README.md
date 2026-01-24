# Media Scraper Backend

A high-performance NestJS backend service for scraping images and videos from websites. The system supports concurrent scraping, real-time progress updates via WebSocket, and efficient job queue management using Redis and Bull.

## Features

- **Web Scraping**: Extract images and videos from websites using Cheerio and Puppeteer
- **Concurrent Processing**: Process multiple URLs simultaneously with configurable concurrency
- **Real-time Updates**: WebSocket-based real-time job status and progress notifications
- **Job Queue Management**: Redis-backed job queue with retry logic and timeout handling
- **Media Storage**: MongoDB storage for scraped media with metadata
- **Advanced Filtering**: Query media by type, date range, job ID, source URL, and text search
- **Cursor-based Pagination**: Efficient pagination for large datasets
- **Bot Detection Evasion**: Stealth mode with Puppeteer to bypass bot detection
- **Error Handling**: Robust error handling with automatic retries and failure tracking
- **Duplicate URL Detection**: Automatic filtering of duplicate URLs within a job

## Architecture

The application follows a modular architecture with clear separation of concerns:

- **API Layer**: RESTful endpoints for job creation and status checking
- **WebSocket Layer**: Real-time bidirectional communication for job progress
- **Queue Layer**: Redis/Bull queue for background job processing
- **Data Layer**: MongoDB for persistent storage of jobs and media
- **Worker Process**: Separate worker process for processing scraping jobs

## Project Structure

```
src/
├── modules/
│   ├── configuration/     # Environment configuration management
│   ├── database/         # Database connection and providers
│   ├── logger/            # Winston-based logging module
│   ├── media/            # Media CRUD operations and queries
│   ├── redis/            # Redis connection and job processors
│   ├── scraper/          # Scraping job management
│   └── websocket/        # WebSocket gateway and service
├── shares/
│   ├── constants/        # Application constants
│   ├── filters/          # Exception filters
│   ├── helpers/          # Utility functions
│   ├── interceptors/     # HTTP interceptors
│   └── middlewares/      # Request middlewares
├── app.module.ts         # Root application module
├── main.ts              # Application entry point
└── worker.ts            # Worker process entry point
```

## Technology Stack

- **Framework**: NestJS (Node.js)
- **Database**: MongoDB with Mongoose ODM
- **Queue**: Redis with Bull queue
- **WebSocket**: Socket.IO
- **Scraping**: Cheerio (HTML parsing) and Puppeteer (headless browser)
- **Validation**: class-validator and class-transformer
- **Logging**: Winston
- **Code Quality**: Biome (linting and formatting)
- **Containerization**: Docker and Docker Compose

## Environment Setup

The application requires the following environment variables:

- **Server Configuration**: `NODE_ENV`, `PORT`, `API_ENV`
- **Database**: `DB_TYPE`, `MONGODB_URI`
- **Redis**: `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`
- **CORS**: `CORS_ORIGIN`
- **Scraping**: `MAX_CONCURRENT_SCRAPES`, `SCRAPE_TIMEOUT`, `USER_AGENT`, `SCRAPE_CONCURRENCY`
- **Puppeteer**: `PUPPETEER_EXECUTABLE_PATH`
- **Logging**: `LOG_LEVEL`

## Running the Project

### Development Mode

Start the API server:
```sh
   cp .env.example .env
   # Edit .env.local with your local configuration
```

npm start:dev
```

Start the worker process:
```bash
npm worker:dev
```

### Production Mode

Build the project:
```bash
npm build
```

Start the API server:
```bash
npm start
```

### Docker

Start all services (API, Worker, MongoDB, Redis):
```bash
docker-compose up
```

## API Endpoints

### Scraping

- **POST** `/api/scrape` - Create a new scraping job
- **GET** `/api/scrape/status/:jobId` - Get job status

### Media

- **GET** `/api/media` - List all media with filtering and pagination
- **GET** `/api/media/job/:jobId` - Get media by job ID
- **GET** `/api/media/:id` - Get media by ID
- **POST** `/api/media` - Create media entry
- **DELETE** `/api/media/:id` - Delete media entry

### Query Parameters

Media endpoints support the following query parameters:
- `limit`: Number of items per page (default: 20)
- `cursor`: Cursor for pagination
- `type`: Filter by media type (`image` or `video`)
- `search`: Text search in media metadata
- `jobId`: Filter by job ID
- `fromDate`: Filter by creation date (ISO date string)
- `toDate`: Filter by creation date (ISO date string)

## WebSocket Events

The WebSocket server runs on namespace `/scrape` and supports the following events:

### Client to Server

- **subscribe**: Subscribe to job status updates (payload: `{ jobId: string }`)
- **unsubscribe**: Unsubscribe from job status updates (payload: `{ jobId: string }`)

### Server to Client

- **job:status**: Job status update (queued, processing, completed, failed)
- **job:progress**: Individual URL progress update (deprecated, kept for backward compatibility)

## Database Schema

### ScrapeJob

Tracks scraping jobs with the following fields:
- `jobId`: Unique job identifier (UUID)
- `status`: Job status (queued, processing, completed, failed)
- `totalUrls`: Total number of URLs to scrape
- `completedUrls`: Number of successfully scraped URLs
- `failedUrls`: Number of failed URLs
- `results`: Array of results for each URL

### Media

Stores scraped media items with the following fields:
- `url`: Media URL
- `type`: Media type (image or video)
- `sourceUrl`: Original source URL
- `jobId`: Associated job ID
- `metadata`: Additional metadata (alt text, title, dimensions, etc.)
- `createdAt`: Creation timestamp

## Job Processing Flow

1. **Job Creation**: Client creates a scraping job via REST API
2. **Queue Addition**: URLs are added to Redis queue with unique job IDs
3. **Worker Processing**: Worker processes jobs concurrently
4. **Scraping**: Each URL is scraped using Cheerio (fast) or Puppeteer (for JavaScript-rendered sites)
5. **Media Storage**: Scraped media is stored in MongoDB
6. **Status Updates**: Job status is updated and broadcasted via WebSocket
7. **Completion**: Job is marked as completed or failed when all URLs are processed

## Error Handling

- **Single URL Jobs**: If a single URL job fails after all retries, the entire job is marked as failed
- **Multiple URL Jobs**: If one URL fails, other URLs continue processing; the job is marked as failed only if all URLs fail
- **Retry Logic**: Failed jobs are retried up to 3 times with exponential backoff
- **Timeout**: Jobs timeout after 2 minutes of processing

## Performance Optimizations

- **Concurrent Processing**: Configurable concurrency (default: 30 jobs simultaneously)
- **URL Normalization**: Duplicate URLs are filtered before processing
- **Cursor-based Pagination**: Efficient pagination for large result sets
- **Database Indexing**: Indexes on frequently queried fields (jobId, type, createdAt, etc.)
- **Puppeteer Optimization**: Reduced delays and timeouts for faster scraping
- **Redis Caching**: URL results cached for 2 hours to avoid redundant scraping

## Development Workflow

1. **Code Quality**: Biome is used for linting and formatting
2. **Git Hooks**: Husky and lint-staged ensure code quality before commits
3. **Commit Messages**: Commitlint enforces conventional commit messages
4. **Hot Reload**: Development mode supports hot reload for faster iteration
5. **Logging**: Comprehensive logging with Winston for debugging

## Docker Services

- **api**: NestJS API server
- **worker**: Background job processor
- **db**: MongoDB database
- **redis**: Redis server for job queue

All services are configured with hot-reload in development mode and use volume mounts for source code.

## Load Testing

Run load test to verify system can handle ~5000 concurrent scraping requests:

```bash
yarn load-test
```

Monitor job completion:

```bash
yarn load-test:monitor
```

Custom configuration:

```bash
TOTAL_REQUESTS=5000 yarn load-test
TOTAL_REQUESTS=5000 CONCURRENT_REQUESTS=100 yarn load-test
API_URL=http://localhost:5005 TOTAL_REQUESTS=2000 yarn load-test
```

Environment variables:
- `SCRAPE_CONCURRENCY`: Worker concurrency for actual scraping (default: 30, recommended: 20-30 for 1 CPU/1GB RAM)
- `API_URL`: API endpoint (default: http://localhost:5005)
- `TOTAL_REQUESTS`: Total requests to send (default: 5000)
- `CONCURRENT_REQUESTS`: Concurrent HTTP requests per batch for load test (default: 100, recommended: 50-100 for 1 CPU/1GB RAM)

Recommended settings for 5000 requests on 1 CPU / 1GB RAM:
```bash
SCRAPE_CONCURRENCY=25 CONCURRENT_REQUESTS=50 TOTAL_REQUESTS=5000 yarn load-test
```

## License

See LICENSE file for details.
