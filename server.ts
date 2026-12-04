import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  CardColor,
  CardValue,
  ClientWsMessage,
  PublicGameState,
  PublicPlayer,
  RoomPhase,
  ServerWsMessage,
  UnoCard,
} from './src/types/uno.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const COLORS: CardColor[] = ['red', 'blue', 'green', 'yellow'];
const COLOR_LABELS: Record<CardColor | 'wild', string> = {
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  yellow: 'Yellow',
  wild: 'Wild',
};
const BOT_NAMES = ['Bot Sam', 'Bot Maya', 'Bot Leo', 'Bot Zara', 'Bot Kai'];
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 500;
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;

interface ServerPlayer {
  id: string;
  name: string;
  secretHash: string;
  isBot: boolean;
  isHost: boolean;
  seatIndex: number;
  hand: UnoCard[];
  score: number;
  connected: boolean;
  calledUno: boolean;
  ws: WebSocket | null;
}

interface GameRoom {
  code: string;
  phase: RoomPhase;
  targetPlayerCount: number;
  round: number;
  players: ServerPlayer[];
  deck: UnoCard[];
  discardPile: UnoCard[];
  activeColor: CardColor;
  direction: 1 | -1;
  currentTurnIndex: number;
  hasDrawnThisTurn: boolean;
  lastDrawnCardId: string | null;
  statusMessage: string;
  winnerId: string | null;
  winnerName: string | null;
  roundPointsEarned: number;
  botTimer: ReturnType<typeof setTimeout> | null;
  unoPenaltyTimer: ReturnType<typeof setTimeout> | null;
  lastActivity: number;
}

const rooms = new Map<string, GameRoom>();

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function verifySecret(provided: string, expectedHash: string): boolean {
  const providedHash = hashSecret(provided);
  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 18);
}

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CHARS[crypto.randomInt(0, ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function shuffle<T>(arr: T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function createDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let seq = 0;
  const pushCard = (color: CardColor | 'wild', value: CardValue, type: 'number' | 'action' | 'wild') => {
    seq += 1;
    deck.push({ id: `c_${seq}_${crypto.randomBytes(3).toString('hex')}`, color, value, type });
  };

  for (const color of COLORS) {
    pushCard(color, '0', 'number');
    for (let n = 1; n <= 9; n++) {
      const val = String(n) as CardValue;
      pushCard(color, val, 'number');
      pushCard(color, val, 'number');
    }
    for (let i = 0; i < 2; i++) {
      pushCard(color, 'Skip', 'action');
      pushCard(color, 'Reverse', 'action');
      pushCard(color, '+2', 'action');
    }
  }
  for (let i = 0; i < 4; i++) {
    pushCard('wild', 'Wild', 'wild');
    pushCard('wild', 'Wild+4', 'wild');
  }
  return shuffle(deck);
}

function drawOneFromDeck(room: GameRoom): UnoCard | null {
  if (room.deck.length === 0) {
    if (room.discardPile.length <= 1) {
      return null;
    }
    const top = room.discardPile.pop()!;
    room.deck = shuffle(room.discardPile);
    room.discardPile = [top];
  }
  return room.deck.pop() ?? null;
}

function isCardPlayable(card: UnoCard, topCard: UnoCard | null, activeColor: CardColor): boolean {
  if (!topCard) return false;
  if (card.type === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function getCardPoints(card: UnoCard): number {
  if (card.type === 'wild') return 50;
  if (card.type === 'action') return 20;
  return Number(card.value) || 0;
}

function clearRoomTimers(room: GameRoom): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.unoPenaltyTimer) {
    clearTimeout(room.unoPenaltyTimer);
    room.unoPenaltyTimer = null;
  }
}

function reindexSeats(room: GameRoom): void {
  room.players.forEach((p, idx) => {
    p.seatIndex = idx;
  });
}

function ensureHostExists(room: GameRoom): void {
  if (room.players.some((p) => !p.isBot && p.isHost)) return;
  const firstHuman = room.players.find((p) => !p.isBot);
  if (firstHuman) {
    room.players.forEach((p) => {
      p.isHost = p.id === firstHuman.id;
    });
  }
}

function buildPublicState(room: GameRoom, viewerId: string): PublicGameState {
  const viewer = room.players.find((p) => p.id === viewerId);
  const publicPlayers: PublicPlayer[] = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    isHost: p.isHost,
    seatIndex: p.seatIndex,
    cardCount: p.hand.length,
    score: p.score,
    connected: p.connected,
    calledUno: p.calledUno,
  }));

  const topCard = room.discardPile.length > 0 ? room.discardPile[room.discardPile.length - 1] : null;
  const previousCard = room.discardPile.length > 1 ? room.discardPile[room.discardPile.length - 2] : null;
  const currentPlayer = room.players[room.currentTurnIndex] ?? null;
  const isViewerTurn = currentPlayer?.id === viewerId;

  return {
    roomCode: room.code,
    phase: room.phase,
    targetPlayerCount: room.targetPlayerCount,
    round: room.round,
    players: publicPlayers,
    myId: viewerId,
    // Strict privacy: ONLY send the viewer's own cards
    myHand: viewer ? viewer.hand.slice() : [],
    topCard,
    previousCard,
    activeColor: room.activeColor,
    direction: room.direction,
    currentTurnPlayerId: room.phase === 'PLAYING' && currentPlayer ? currentPlayer.id : null,
    deckCount: room.deck.length,
    hasDrawnThisTurn: isViewerTurn ? room.hasDrawnThisTurn : false,
    lastDrawnCardId: isViewerTurn ? room.lastDrawnCardId : null,
    statusMessage: room.statusMessage,
    winnerId: room.winnerId,
    winnerName: room.winnerName,
    roundPointsEarned: room.roundPointsEarned,
  };
}

function sendWs(ws: WebSocket | null, msg: ServerWsMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(msg));
}

function broadcastRoomState(room: GameRoom): void {
  room.lastActivity = Date.now();
  for (const player of room.players) {
    if (!player.isBot && player.ws) {
      sendWs(player.ws, {
        type: 'state',
        state: buildPublicState(room, player.id),
      });
    }
  }
}

function nextIndex(room: GameRoom, fromIndex: number, steps = 1): number {
  const n = room.players.length;
  return (((fromIndex + room.direction * steps) % n) + n) % n;
}

function startRoundInRoom(room: GameRoom, resetScores: boolean): void {
  clearRoomTimers(room);
  if (resetScores) {
    room.round = 1;
    room.players.forEach((p) => {
      p.score = 0;
    });
  }

  room.phase = 'PLAYING';
  room.deck = createDeck();
  room.discardPile = [];
  room.direction = 1;
  room.currentTurnIndex = 0;
  room.hasDrawnThisTurn = false;
  room.lastDrawnCardId = null;
  room.winnerId = null;
  room.winnerName = null;
  room.roundPointsEarned = 0;

  for (const p of room.players) {
    p.hand = [];
    p.calledUno = false;
    for (let i = 0; i < 7; i++) {
      const card = drawOneFromDeck(room);
      if (card) p.hand.push(card);
    }
  }

  let startIdx = room.deck.findIndex((c) => c.type === 'number');
  if (startIdx === -1) startIdx = room.deck.length - 1;
  const [startCard] = room.deck.splice(startIdx, 1);
  room.discardPile.push(startCard);
  room.activeColor = startCard.color === 'wild' ? 'red' : startCard.color;

  const firstPlayer = room.players[room.currentTurnIndex];
  room.statusMessage = `${firstPlayer.name}'s turn — match ${COLOR_LABELS[room.activeColor]} or ${startCard.value}.`;
  broadcastRoomState(room);
  scheduleBotIfNeeded(room);
}

function finishRound(room: GameRoom, winner: ServerPlayer): void {
  clearRoomTimers(room);
  room.phase = 'ROUND_OVER';
  let points = 0;
  for (const p of room.players) {
    if (p.id !== winner.id) {
      for (const c of p.hand) {
        points += getCardPoints(c);
      }
    }
  }
  winner.score += points;
  room.winnerId = winner.id;
  room.winnerName = winner.name;
  room.roundPointsEarned = points;
  room.hasDrawnThisTurn = false;
  room.lastDrawnCardId = null;
  room.statusMessage = `${winner.name} wins Round ${room.round} (+${points} pts)!`;
  broadcastRoomState(room);
}

function startUnoPenaltyWindow(room: GameRoom, targetPlayerId: string): void {
  if (room.unoPenaltyTimer) {
    clearTimeout(room.unoPenaltyTimer);
    room.unoPenaltyTimer = null;
  }
  room.unoPenaltyTimer = setTimeout(() => {
    if (room.phase !== 'PLAYING') return;
    const p = room.players.find((pl) => pl.id === targetPlayerId);
    if (!p || p.hand.length !== 1 || p.calledUno) return;
    for (let i = 0; i < 2; i++) {
      const c = drawOneFromDeck(room);
      if (c) p.hand.push(c);
    }
    room.statusMessage = `${p.name} forgot to press UNO! Drew 2 penalty cards.`;
    broadcastRoomState(room);
  }, 3500);
}

function applyCardPlay(room: GameRoom, player: ServerPlayer, cardIndex: number, chosenColor?: CardColor): void {
  const [card] = player.hand.splice(cardIndex, 1);
  room.discardPile.push(card);
  room.hasDrawnThisTurn = false;
  room.lastDrawnCardId = null;

  const resolvedColor: CardColor =
    card.type === 'wild' ? (chosenColor && COLORS.includes(chosenColor) ? chosenColor : 'red') : (card.color as CardColor);
  room.activeColor = resolvedColor;

  if (player.hand.length > 1) {
    player.calledUno = false;
  }

  if (player.hand.length === 0) {
    finishRound(room, player);
    return;
  }

  if (player.hand.length === 1 && !player.calledUno) {
    if (player.isBot) {
      player.calledUno = true;
    } else {
      startUnoPenaltyWindow(room, player.id);
    }
  }

  const unoText = player.hand.length === 1 && player.calledUno ? ` ${player.name} shouts UNO!` : '';
  const n = room.players.length;

  if (card.value === 'Reverse') {
    if (n === 2) {
      // In 2-player UNO, Reverse acts like Skip
      const sameIdx = room.currentTurnIndex;
      room.currentTurnIndex = sameIdx;
      room.statusMessage = `${player.name} played Reverse!${unoText} ${player.name} plays again.`;
    } else {
      room.direction = room.direction === 1 ? -1 : 1;
      room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
      const nextP = room.players[room.currentTurnIndex];
      room.statusMessage = `${player.name} played Reverse! Direction flipped.${unoText} ${nextP.name}'s turn.`;
    }
  } else if (card.value === 'Skip') {
    const skipped = room.players[nextIndex(room, room.currentTurnIndex, 1)];
    room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 2);
    const nextP = room.players[room.currentTurnIndex];
    room.statusMessage = `${player.name} skipped ${skipped.name}!${unoText} ${nextP.name}'s turn.`;
  } else if (card.value === '+2') {
    const target = room.players[nextIndex(room, room.currentTurnIndex, 1)];
    for (let i = 0; i < 2; i++) {
      const drawn = drawOneFromDeck(room);
      if (drawn) target.hand.push(drawn);
    }
    target.calledUno = false;
    room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 2);
    const nextP = room.players[room.currentTurnIndex];
    room.statusMessage = `${player.name} played +2! ${target.name} draws 2.${unoText} ${nextP.name}'s turn.`;
  } else if (card.value === 'Wild+4') {
    const target = room.players[nextIndex(room, room.currentTurnIndex, 1)];
    for (let i = 0; i < 4; i++) {
      const drawn = drawOneFromDeck(room);
      if (drawn) target.hand.push(drawn);
    }
    target.calledUno = false;
    room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 2);
    const nextP = room.players[room.currentTurnIndex];
    room.statusMessage = `${player.name} played Wild +4 (${COLOR_LABELS[resolvedColor]})! ${target.name} draws 4.${unoText} ${nextP.name}'s turn.`;
  } else if (card.value === 'Wild') {
    room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
    const nextP = room.players[room.currentTurnIndex];
    room.statusMessage = `${player.name} played Wild & chose ${COLOR_LABELS[resolvedColor]}.${unoText} ${nextP.name}'s turn.`;
  } else {
    room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
    const nextP = room.players[room.currentTurnIndex];
    room.statusMessage = `${player.name} played ${COLOR_LABELS[resolvedColor]} ${card.value}.${unoText} ${nextP.name}'s turn.`;
  }

  broadcastRoomState(room);
  scheduleBotIfNeeded(room);
}

function scheduleBotIfNeeded(room: GameRoom): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.phase !== 'PLAYING') return;
  const current = room.players[room.currentTurnIndex];
  if (!current || !current.isBot) return;

  room.botTimer = setTimeout(() => {
    runBotTurn(room);
  }, 950);
}

function chooseBotColor(hand: UnoCard[]): CardColor {
  const counts: Record<CardColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') counts[c.color] += 1;
  }
  return COLORS.reduce((best, col) => (counts[col] > counts[best] ? col : best), 'red');
}

function runBotTurn(room: GameRoom): void {
  if (room.phase !== 'PLAYING') return;
  const bot = room.players[room.currentTurnIndex];
  if (!bot || !bot.isBot) return;

  const topCard = room.discardPile[room.discardPile.length - 1] ?? null;

  // Prefer colored cards before spending Wild/Wild+4
  let idx = bot.hand.findIndex((c) => c.type !== 'wild' && isCardPlayable(c, topCard, room.activeColor));
  if (idx === -1) {
    idx = bot.hand.findIndex((c) => isCardPlayable(c, topCard, room.activeColor));
  }

  if (idx !== -1) {
    const card = bot.hand[idx];
    const color = card.type === 'wild' ? chooseBotColor(bot.hand) : undefined;
    applyCardPlay(room, bot, idx, color);
    return;
  }

  // Draw 1 card
  const drawn = drawOneFromDeck(room);
  if (drawn) {
    bot.hand.push(drawn);
    bot.calledUno = false;
    if (isCardPlayable(drawn, topCard, room.activeColor)) {
      const drawnIdx = bot.hand.length - 1;
      const color = drawn.type === 'wild' ? chooseBotColor(bot.hand) : undefined;
      applyCardPlay(room, bot, drawnIdx, color);
      return;
    }
  }

  room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
  const nextP = room.players[room.currentTurnIndex];
  room.statusMessage = `${bot.name} drew 1 card. ${nextP.name}'s turn.`;
  broadcastRoomState(room);
  scheduleBotIfNeeded(room);
}

function handlePlayerLeave(room: GameRoom, player: ServerPlayer): void {
  if (room.phase === 'LOBBY') {
    room.players = room.players.filter((p) => p.id !== player.id);
    if (room.players.filter((p) => !p.isBot).length === 0) {
      clearRoomTimers(room);
      rooms.delete(room.code);
      return;
    }
    reindexSeats(room);
    ensureHostExists(room);
    room.statusMessage = `${player.name} left the lobby.`;
    broadcastRoomState(room);
    return;
  }

  // Mid-game: if other humans remain, convert leaving seat to a Bot so the game continues cleanly
  const remainingHumans = room.players.filter((p) => !p.isBot && p.id !== player.id);
  if (remainingHumans.length === 0) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    return;
  }

  player.isBot = true;
  player.isHost = false;
  player.ws = null;
  player.connected = true;
  player.name = `${player.name} (Bot)`;
  ensureHostExists(room);
  room.statusMessage = `${player.name} took over the seat.`;
  broadcastRoomState(room);
  scheduleBotIfNeeded(room);
}

function cleanupOldRooms(): void {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > ROOM_IDLE_MS) {
      clearRoomTimers(room);
      rooms.delete(code);
    }
  }
}

setInterval(cleanupOldRooms, 15 * 60 * 1000);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Preview room info for invite links
  app.get('/api/rooms/:code', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the code and try again.' });
      return;
    }
    const host = room.players.find((p) => p.isHost) ?? room.players[0];
    res.json({
      roomCode: room.code,
      phase: room.phase,
      targetPlayerCount: room.targetPlayerCount,
      humanCount: room.players.filter((p) => !p.isBot).length,
      hostName: host ? host.name : 'Host',
    });
  });

  // Create new room
  app.post('/api/rooms', (req, res) => {
    cleanupOldRooms();
    if (rooms.size >= MAX_ROOMS) {
      res.status(503).json({ error: 'Server is busy. Please try again in a moment.' });
      return;
    }

    const name = sanitizeName(req.body?.name);
    const rawCount = Number(req.body?.targetPlayerCount);
    const targetPlayerCount = Number.isInteger(rawCount) && rawCount >= 2 && rawCount <= 6 ? rawCount : 4;

    if (!name) {
      res.status(400).json({ error: 'Please enter your name (1 to 18 characters).' });
      return;
    }

    const code = generateRoomCode();
    const playerId = crypto.randomUUID();
    const playerSecret = crypto.randomBytes(24).toString('hex');

    const hostPlayer: ServerPlayer = {
      id: playerId,
      name,
      secretHash: hashSecret(playerSecret),
      isBot: false,
      isHost: true,
      seatIndex: 0,
      hand: [],
      score: 0,
      connected: false,
      calledUno: false,
      ws: null,
    };

    const room: GameRoom = {
      code,
      phase: 'LOBBY',
      targetPlayerCount,
      round: 1,
      players: [hostPlayer],
      deck: [],
      discardPile: [],
      activeColor: 'red',
      direction: 1,
      currentTurnIndex: 0,
      hasDrawnThisTurn: false,
      lastDrawnCardId: null,
      statusMessage: `Waiting for players (${1}/${targetPlayerCount})...`,
      winnerId: null,
      winnerName: null,
      roundPointsEarned: 0,
      botTimer: null,
      unoPenaltyTimer: null,
      lastActivity: Date.now(),
    };

    rooms.set(code, room);
    res.status(201).json({ roomCode: code, playerId, playerSecret });
  });

  // Join existing room
  app.post('/api/rooms/:code/join', (req, res) => {
    const code = normalizeRoomCode(req.params.code);
    const name = sanitizeName(req.body?.name);

    if (!code) {
      res.status(400).json({ error: 'Please enter a valid room code.' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Please enter your name (1 to 18 characters).' });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Double-check the room code.' });
      return;
    }

    if (room.phase !== 'LOBBY') {
      res.status(409).json({ error: 'This game has already started.' });
      return;
    }

    const humanPlayers = room.players.filter((p) => !p.isBot);
    if (humanPlayers.length >= room.targetPlayerCount) {
      res.status(409).json({ error: `Room is full (${room.targetPlayerCount}/${room.targetPlayerCount} players).` });
      return;
    }

    const duplicate = room.players.some((p) => p.name.toLowerCase() === name.toLowerCase());
    const finalName = duplicate ? `${name.slice(0, 14)} ${humanPlayers.length + 1}` : name;

    const playerId = crypto.randomUUID();
    const playerSecret = crypto.randomBytes(24).toString('hex');

    const newPlayer: ServerPlayer = {
      id: playerId,
      name: finalName,
      secretHash: hashSecret(playerSecret),
      isBot: false,
      isHost: false,
      seatIndex: room.players.length,
      hand: [],
      score: 0,
      connected: false,
      calledUno: false,
      ws: null,
    };

    room.players.push(newPlayer);
    room.statusMessage = `${finalName} joined the table (${room.players.length}/${room.targetPlayerCount}).`;
    broadcastRoomState(room);

    res.status(201).json({ roomCode: room.code, playerId, playerSecret });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let boundRoom: GameRoom | null = null;
    let boundPlayer: ServerPlayer | null = null;

    ws.on('message', (rawData) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientWsMessage;
      } catch {
        sendWs(ws, { type: 'error', message: 'Invalid message format.' });
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'auth') {
        const code = normalizeRoomCode(msg.roomCode);
        const room = rooms.get(code);
        if (!room) {
          sendWs(ws, { type: 'kicked', message: 'Room no longer exists.' });
          return;
        }
        const player = room.players.find((p) => !p.isBot && p.id === msg.playerId);
        if (!player || typeof msg.playerSecret !== 'string' || !verifySecret(msg.playerSecret, player.secretHash)) {
          sendWs(ws, { type: 'kicked', message: 'Invalid session for this room.' });
          return;
        }

        if (player.ws && player.ws !== ws && player.ws.readyState === WebSocket.OPEN) {
          player.ws.close(1000, 'Reconnected from another connection');
        }

        boundRoom = room;
        boundPlayer = player;
        player.ws = ws;
        player.connected = true;
        broadcastRoomState(room);
        return;
      }

      if (!boundRoom || !boundPlayer) {
        sendWs(ws, { type: 'error', message: 'Not authenticated in a room.' });
        return;
      }

      const room = boundRoom;
      const player = boundPlayer;
      room.lastActivity = Date.now();

      switch (msg.type) {
        case 'set_player_count': {
          if (!player.isHost || room.phase !== 'LOBBY') return;
          const count = Number(msg.count);
          const minAllowed = Math.max(2, room.players.filter((p) => !p.isBot).length);
          if (!Number.isInteger(count) || count < minAllowed || count > 6) {
            sendWs(ws, { type: 'error', message: `Player count must be between ${minAllowed} and 6.` });
            return;
          }
          room.targetPlayerCount = count;
          room.statusMessage = `Table size set to ${count} players.`;
          broadcastRoomState(room);
          break;
        }

        case 'start_game': {
          if (!player.isHost || room.phase !== 'LOBBY') return;
          const humanCount = room.players.filter((p) => !p.isBot).length;
          if (!msg.fillWithBots && humanCount < room.targetPlayerCount) {
            sendWs(ws, {
              type: 'error',
              message: `Waiting for ${room.targetPlayerCount - humanCount} more player(s), or start with Bots.`,
            });
            return;
          }

          // Remove any stale bots and fill remaining seats up to targetPlayerCount
          room.players = room.players.filter((p) => !p.isBot);
          const botsNeeded = room.targetPlayerCount - room.players.length;
          for (let i = 0; i < botsNeeded; i++) {
            const botName = BOT_NAMES[i] || `Bot ${i + 1}`;
            room.players.push({
              id: `bot_${crypto.randomUUID()}`,
              name: botName,
              secretHash: '',
              isBot: true,
              isHost: false,
              seatIndex: room.players.length,
              hand: [],
              score: 0,
              connected: true,
              calledUno: false,
              ws: null,
            });
          }
          reindexSeats(room);
          startRoundInRoom(room, true);
          break;
        }

        case 'play_card': {
          if (room.phase !== 'PLAYING') return;
          const activePlayer = room.players[room.currentTurnIndex];
          if (!activePlayer || activePlayer.id !== player.id) {
            sendWs(ws, { type: 'error', message: 'Please wait for your turn.' });
            return;
          }
          const cardIdx = player.hand.findIndex((c) => c.id === msg.cardId);
          if (cardIdx === -1) return;

          const card = player.hand[cardIdx];
          const topCard = room.discardPile[room.discardPile.length - 1] ?? null;
          if (!isCardPlayable(card, topCard, room.activeColor)) {
            sendWs(ws, { type: 'error', message: 'That card does not match the top card.' });
            return;
          }
          if (card.type === 'wild' && player.hand.length > 1) {
            if (!msg.chosenColor || !COLORS.includes(msg.chosenColor)) {
              sendWs(ws, { type: 'error', message: 'Please select a valid next color.' });
              return;
            }
          }
          applyCardPlay(room, player, cardIdx, msg.chosenColor);
          break;
        }

        case 'draw_card': {
          if (room.phase !== 'PLAYING') return;
          const activePlayer = room.players[room.currentTurnIndex];
          if (!activePlayer || activePlayer.id !== player.id) return;
          if (room.hasDrawnThisTurn) return;

          const drawn = drawOneFromDeck(room);
          if (!drawn) {
            room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
            const nextP = room.players[room.currentTurnIndex];
            room.statusMessage = `Deck is empty. ${nextP.name}'s turn.`;
            broadcastRoomState(room);
            scheduleBotIfNeeded(room);
            return;
          }

          player.hand.push(drawn);
          player.calledUno = false;

          const topCard = room.discardPile[room.discardPile.length - 1] ?? null;
          if (isCardPlayable(drawn, topCard, room.activeColor)) {
            room.hasDrawnThisTurn = true;
            room.lastDrawnCardId = drawn.id;
            room.statusMessage = `${player.name} drew 1 card — it matches! Play it or pass.`;
            broadcastRoomState(room);
          } else {
            room.hasDrawnThisTurn = false;
            room.lastDrawnCardId = null;
            room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
            const nextP = room.players[room.currentTurnIndex];
            room.statusMessage = `${player.name} drew 1 card. ${nextP.name}'s turn.`;
            broadcastRoomState(room);
            scheduleBotIfNeeded(room);
          }
          break;
        }

        case 'pass_turn': {
          if (room.phase !== 'PLAYING') return;
          const activePlayer = room.players[room.currentTurnIndex];
          if (!activePlayer || activePlayer.id !== player.id || !room.hasDrawnThisTurn) return;

          room.hasDrawnThisTurn = false;
          room.lastDrawnCardId = null;
          room.currentTurnIndex = nextIndex(room, room.currentTurnIndex, 1);
          const nextP = room.players[room.currentTurnIndex];
          room.statusMessage = `${player.name} passed. ${nextP.name}'s turn.`;
          broadcastRoomState(room);
          scheduleBotIfNeeded(room);
          break;
        }

        case 'call_uno': {
          if (room.phase !== 'PLAYING') return;
          if (player.hand.length <= 2 && !player.calledUno) {
            player.calledUno = true;
            if (room.unoPenaltyTimer) {
              clearTimeout(room.unoPenaltyTimer);
              room.unoPenaltyTimer = null;
            }
            room.statusMessage = `${player.name} shouted UNO!`;
            broadcastRoomState(room);
          }
          break;
        }

        case 'play_again': {
          if (!player.isHost || room.phase !== 'ROUND_OVER') return;
          room.round += 1;
          startRoundInRoom(room, false);
          break;
        }

        case 'reset_scores': {
          if (!player.isHost || room.phase !== 'ROUND_OVER') return;
          startRoundInRoom(room, true);
          break;
        }

        case 'leave_room': {
          handlePlayerLeave(room, player);
          boundRoom = null;
          boundPlayer = null;
          break;
        }
      }
    });

    ws.on('close', () => {
      if (boundRoom && boundPlayer) {
        if (boundPlayer.ws === ws) {
          boundPlayer.ws = null;
          boundPlayer.connected = false;
          broadcastRoomState(boundRoom);
        }
      }
    });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('/{*splat}', async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(htmlPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        next(err);
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`UNO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
