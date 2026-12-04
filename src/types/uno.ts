export type CardColor = 'red' | 'blue' | 'green' | 'yellow';
export type WildColor = CardColor | 'wild';
export type CardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'Skip'
  | 'Reverse'
  | '+2'
  | 'Wild'
  | 'Wild+4';

export type CardType = 'number' | 'action' | 'wild';

export interface UnoCard {
  id: string;
  color: WildColor;
  value: CardValue;
  type: CardType;
}

export interface PublicPlayer {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  seatIndex: number;
  cardCount: number;
  score: number;
  connected: boolean;
  calledUno: boolean;
}

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ROUND_OVER';

export interface PublicGameState {
  roomCode: string;
  phase: RoomPhase;
  targetPlayerCount: number;
  round: number;
  players: PublicPlayer[];
  myId: string;
  myHand: UnoCard[];
  topCard: UnoCard | null;
  previousCard: UnoCard | null;
  activeColor: CardColor;
  direction: 1 | -1;
  currentTurnPlayerId: string | null;
  deckCount: number;
  hasDrawnThisTurn: boolean;
  lastDrawnCardId: string | null;
  statusMessage: string;
  winnerId: string | null;
  winnerName: string | null;
  roundPointsEarned: number;
}

export interface RoomPreview {
  roomCode: string;
  phase: RoomPhase;
  targetPlayerCount: number;
  humanCount: number;
  hostName: string;
}

export interface JoinCredentials {
  roomCode: string;
  playerId: string;
  playerSecret: string;
}

export type ClientWsMessage =
  | { type: 'auth'; roomCode: string; playerId: string; playerSecret: string }
  | { type: 'set_player_count'; count: number }
  | { type: 'start_game'; fillWithBots: boolean }
  | { type: 'play_card'; cardId: string; chosenColor?: CardColor }
  | { type: 'draw_card' }
  | { type: 'pass_turn' }
  | { type: 'call_uno' }
  | { type: 'play_again' }
  | { type: 'reset_scores' }
  | { type: 'leave_room' };

export type ServerWsMessage =
  | { type: 'state'; state: PublicGameState }
  | { type: 'error'; message: string }
  | { type: 'kicked'; message: string };
