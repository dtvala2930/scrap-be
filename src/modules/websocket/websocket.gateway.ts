import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
  WebSocketGateway as WSGateway,
} from '@nestjs/websockets';
import { Model } from 'mongoose';
import { Server, Socket } from 'socket.io';
import { ScrapeJob, ScrapeJobDocument } from '../scraper/schemas/scrape-job.schema';
import { WebSocketService } from './websocket.service';

@WSGateway({
  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || '*',
    credentials: true,
  },
  namespace: '/scrape',
  allowEIO3: true,
})
export class WebSocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(WebSocketGateway.name);
  private readonly connectedClients = new Map<string, { socket: Socket; connectedAt: number }>();
  private readonly jobSubscriptions = new Map<string, Set<string>>();

  constructor(
    private readonly webSocketService: WebSocketService,
    @InjectModel(ScrapeJob.name)
    private scrapeJobModel: Model<ScrapeJobDocument>,
  ) {}

  afterInit(server: Server) {
    this.webSocketService.setServer(server);
    this.logger.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket) {
    const existingClient = this.connectedClients.get(client.id);

    if (existingClient) {
      this.logger.warn(
        `Duplicate connection attempt from ${client.id}, disconnecting old connection`,
      );
      existingClient.socket.disconnect(true);
    }

    this.connectedClients.set(client.id, {
      socket: client,
      connectedAt: Date.now(),
    });

    this.logger.log(
      `[WebSocket] Client connected: ${client.id} on namespace /scrape (Total: ${this.connectedClients.size})`,
    );

    client.on('subscribe', async (data: { jobId: string }) => {
      if (data?.jobId) {
        this.logger.log(`[WebSocket] Client ${client.id} subscribing to job: ${data.jobId}`);

        const roomName = `job:${data.jobId}`;
        await client.join(roomName);
        this.logger.log(`[WebSocket] Client ${client.id} joined room: ${roomName}`);

        if (!this.jobSubscriptions.has(data.jobId)) {
          this.jobSubscriptions.set(data.jobId, new Set());
        }
        const subscriptions = this.jobSubscriptions.get(data.jobId);
        if (subscriptions) {
          subscriptions.add(client.id);
        }

        const job = await this.scrapeJobModel.findOne({ jobId: data.jobId }).exec();
        if (job) {
          const totalProcessed = job.completedUrls + job.failedUrls;
          let status = job.status;

          if (status === 'processing' && totalProcessed >= job.totalUrls) {
            const updatedJob = await this.scrapeJobModel.findOneAndUpdate(
              { jobId: data.jobId, status: 'processing' },
              { $set: { status: 'completed' } },
              { new: true },
            );
            if (updatedJob) {
              status = 'completed';
              this.logger.log(
                `[WebSocket] Updated job ${data.jobId} status from processing to completed in subscribe handler`,
              );
            }
          }

          if (status === 'queued' && totalProcessed >= job.totalUrls) {
            const updatedJob = await this.scrapeJobModel.findOneAndUpdate(
              { jobId: data.jobId, status: 'queued' },
              { $set: { status: 'completed' } },
              { new: true },
            );
            if (updatedJob) {
              status = 'completed';
              this.logger.log(
                `[WebSocket] Updated job ${data.jobId} status from queued to completed in subscribe handler`,
              );
            }
          }

          if (status === 'queued' && totalProcessed > 0) {
            status = 'processing';
            this.logger.log(
              `[WebSocket] Job ${data.jobId} is queued but has processed URLs (${totalProcessed}/${job.totalUrls}), updating status to processing`,
            );
          }

          const statusData = {
            jobId: job.jobId,
            status,
            total: job.totalUrls,
            completed: job.completedUrls,
            failed: job.failedUrls,
            results: job.results,
          };

          this.logger.log(
            `[WebSocket] Sending status to client ${client.id} for job ${data.jobId}: ${status} (totalProcessed: ${totalProcessed}/${job.totalUrls})`,
          );
          client.emit('job:status', statusData);
          this.logger.log(
            `[WebSocket] Sent current status to client ${client.id} for job ${data.jobId}: ${status}`,
          );
          this.logger.log(`[WebSocket] Status details: ${JSON.stringify(statusData)}`);
        } else {
          this.logger.warn(`[WebSocket] Job ${data.jobId} not found for client ${client.id}`);
        }
      }
    });

    client.on('disconnect', () => {
      this.connectedClients.delete(client.id);
      for (const [jobId, clients] of this.jobSubscriptions.entries()) {
        clients.delete(client.id);
        if (clients.size === 0) {
          this.jobSubscriptions.delete(jobId);
        }
      }
      this.logger.log(
        `[WebSocket] Client disconnected: ${client.id} (Total: ${this.connectedClients.size})`,
      );
    });

    client.on('unsubscribe', async (data: { jobId: string }) => {
      if (data?.jobId) {
        const roomName = `job:${data.jobId}`;
        await client.leave(roomName);
        this.logger.log(`[WebSocket] Client ${client.id} left room: ${roomName}`);

        const subscriptions = this.jobSubscriptions.get(data.jobId);
        if (subscriptions) {
          subscriptions.delete(client.id);
          if (subscriptions.size === 0) {
            this.jobSubscriptions.delete(data.jobId);
          }
        }
      }
    });

    client.on('error', (error) => {
      this.logger.error(`[WebSocket] Client ${client.id} error: ${error.message}`);
    });
  }

  handleDisconnect(client: Socket) {
    this.connectedClients.delete(client.id);
    for (const [jobId, clients] of this.jobSubscriptions.entries()) {
      clients.delete(client.id);
      if (clients.size === 0) {
        this.jobSubscriptions.delete(jobId);
      }
    }
    this.logger.log(`Client disconnected: ${client.id} (Total: ${this.connectedClients.size})`);
  }

  getSubscribedClients(jobId: string): Set<string> {
    return this.jobSubscriptions.get(jobId) || new Set();
  }
}
