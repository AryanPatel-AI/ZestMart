import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    credentials: true,
  },
})
export class RealtimeGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('join:order')
  handleJoinOrder(@ConnectedSocket() client: Socket, @MessageBody() orderId: string) {
    if (orderId) client.join(`order:${orderId}`);
  }

  @SubscribeMessage('join:admin')
  handleJoinAdmin(@ConnectedSocket() client: Socket) {
    client.join('admin:orders');
  }

  @SubscribeMessage('join:delivery')
  handleJoinDelivery(@ConnectedSocket() client: Socket, @MessageBody() partnerId: string) {
    if (partnerId) client.join(`delivery:${partnerId}`);
  }

  emitOrderEvent(orderId: string, event: string, payload: unknown) {
    this.server.to(`order:${orderId}`).emit(event, payload);
    this.server.to('admin:orders').emit(event, payload);
  }

  emitDeliveryAssignment(partnerId: string, payload: unknown) {
    this.server.to(`delivery:${partnerId}`).emit('delivery.assigned', payload);
  }

  emitInventoryUpdate(storeId: string, payload: unknown) {
    this.server.emit('inventory.updated', { storeId, ...(payload as object) });
  }
}
