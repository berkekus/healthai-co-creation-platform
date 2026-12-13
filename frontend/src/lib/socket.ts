import { io, Socket } from 'socket.io-client'
import { API_BASE_URL } from './apiBase'

const SOCKET_URL = API_BASE_URL.replace(/\/api$/, '') || undefined

let socket: Socket | null = null

export function connectSocket(token: string): Socket {
  if (socket?.active && typeof socket.auth === 'object' && socket.auth.token === token) return socket
  disconnectSocket()

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
  })

  return socket
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}

export function getSocket(): Socket | null {
  return socket
}
