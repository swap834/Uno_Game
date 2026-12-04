import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CardColor,
  ClientWsMessage,
  JoinCredentials,
  PublicGameState,
  ServerWsMessage,
} from './types/uno';
import { HomeSetup } from './components/HomeSetup';
import { LobbyRoom } from './components/LobbyRoom';
import { GameTable } from './components/GameTable';

function getInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') || '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export default function App() {
  const [credentials, setCredentials] = useState<JoinCredentials | null>(null);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCredsRef = useRef<JoinCredentials | null>(null);

  const sendMessage = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    activeCredsRef.current = credentials;
    if (!credentials) {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close(1000, 'Left room');
        wsRef.current = null;
      }
      setGameState(null);
      return;
    }

    let intentionallyClosed = false;
    let attempt = 0;

    function connect() {
      const creds = activeCredsRef.current;
      if (!creds || intentionallyClosed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setErrorMsg(null);
        ws.send(
          JSON.stringify({
            type: 'auth',
            roomCode: creds.roomCode,
            playerId: creds.playerId,
            playerSecret: creds.playerSecret,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerWsMessage;
          if (msg.type === 'state') {
            setGameState(msg.state);
            setErrorMsg(null);
          } else if (msg.type === 'error') {
            setErrorMsg(msg.message);
          } else if (msg.type === 'kicked') {
            intentionallyClosed = true;
            setErrorMsg(msg.message);
            setCredentials(null);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (intentionallyClosed || !activeCredsRef.current) return;
        const delay = Math.min(4000, 600 * Math.pow(1.5, attempt));
        attempt += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      intentionallyClosed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close(1000, 'Cleanup');
        wsRef.current = null;
      }
    };
  }, [credentials]);

  function handleLeaveRoom() {
    sendMessage({ type: 'leave_room' });
    setCredentials(null);
    setGameState(null);
    setErrorMsg(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }

  if (!credentials) {
    return (
      <HomeSetup
        initialRoomCode={initialRoomCode}
        onEnterRoom={(creds) => {
          setErrorMsg(null);
          setCredentials(creds);
        }}
      />
    );
  }

  if (!gameState) {
    return (
      <div className="relative z-10 min-h-screen flex items-center justify-center px-4">
        <div className="bg-emerald-950/80 border border-white/15 rounded-2xl p-6 text-center max-w-sm w-full space-y-4">
          <h2 className="font-display text-xl font-bold text-white">Connecting to Room {credentials.roomCode}...</h2>
          <p className="text-sm text-emerald-100/75">Syncing your private seat at the table.</p>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="min-h-[44px] px-5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-sm font-semibold text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (gameState.phase === 'LOBBY') {
    return (
      <LobbyRoom
        game={gameState}
        errorMsg={errorMsg}
        onSetPlayerCount={(count) => sendMessage({ type: 'set_player_count', count })}
        onStartGame={(fillWithBots) => sendMessage({ type: 'start_game', fillWithBots })}
        onLeave={handleLeaveRoom}
      />
    );
  }

  return (
    <GameTable
      game={gameState}
      errorMsg={errorMsg}
      onPlayCard={(cardId: string, chosenColor?: CardColor) =>
        sendMessage({ type: 'play_card', cardId, chosenColor })
      }
      onDrawCard={() => sendMessage({ type: 'draw_card' })}
      onPassTurn={() => sendMessage({ type: 'pass_turn' })}
      onCallUno={() => sendMessage({ type: 'call_uno' })}
      onPlayAgain={() => sendMessage({ type: 'play_again' })}
      onResetScores={() => sendMessage({ type: 'reset_scores' })}
      onLeave={handleLeaveRoom}
    />
  );
}
