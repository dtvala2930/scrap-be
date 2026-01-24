import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { Server } from 'socket.io';

@Injectable()
export class WebSocketService {
  private server?: Server;

  constructor(@Inject(WINSTON_MODULE_NEST_PROVIDER) private readonly logger: LoggerService) {}

  setServer(server: Server) {
    this.server = server;
  }

  emitJobStatus(
    jobId: string,
    status: {
      jobId: string;
      status: string;
      total: number;
      completed: number;
      failed: number;
      results: Array<{
        url: string;
        status: string;
        images: number;
        videos: number;
        error?: string;
      }>;
    },
  ) {
    if (!this.server) {
      this.logger.warn(`Cannot emitJobStatus: WebSocket server not initialized for job ${jobId}`);
      return;
    }
    this.logger.log(
      `[WebSocket] Emitting job:status event for job ${jobId} with status: ${status.status}`,
    );
    this.logger.log(`[WebSocket] Status details: ${JSON.stringify(status)}`);

    const roomName = `job:${jobId}`;

    try {
      const adapter = this.server.sockets?.adapter;
      if (adapter) {
        const room = adapter.rooms.get(roomName);
        const clientCount = room ? room.size : 0;

        if (clientCount > 0) {
          this.logger.log(
            `[WebSocket] Emitting to room ${roomName} with ${clientCount} client(s) for job ${jobId}`,
          );
          this.server.to(roomName).emit('job:status', status);
          return;
        }
      }
    } catch (error) {
      this.logger.warn(
        `[WebSocket] Error accessing rooms for job ${jobId}, falling back to broadcast: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }

    this.logger.warn(
      `[WebSocket] No clients in room ${roomName} for job ${jobId}, broadcasting to all clients`,
    );
    this.server.emit('job:status', status);
  }

  emitJobProgress(
    jobId: string,
    progress: {
      jobId: string;
      url: string;
      status: 'processing' | 'success' | 'failed';
      images?: number;
      videos?: number;
      error?: string;
    },
  ) {
    if (!this.server) {
      this.logger.warn(`Cannot emitJobProgress: WebSocket server not initialized for job ${jobId}`);
      return;
    }
    this.logger.log(
      `[WebSocket] Emitting job:progress event for job ${jobId}, URL: ${progress.url}`,
    );
    this.logger.log(`[WebSocket] Progress details: ${JSON.stringify(progress)}`);

    const roomName = `job:${jobId}`;

    try {
      const adapter = this.server.sockets?.adapter;
      if (adapter) {
        const room = adapter.rooms.get(roomName);
        const clientCount = room ? room.size : 0;

        if (clientCount > 0) {
          this.logger.log(
            `[WebSocket] Emitting progress to room ${roomName} with ${clientCount} client(s) for job ${jobId}`,
          );
          this.server.to(roomName).emit('job:progress', progress);
          return;
        }
      }
    } catch (error) {
      this.logger.warn(
        `[WebSocket] Error accessing rooms for job ${jobId}, falling back to broadcast: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }

    this.logger.warn(
      `[WebSocket] No clients in room ${roomName} for job ${jobId}, broadcasting progress to all clients`,
    );
    this.server.emit('job:progress', progress);
  }
}
