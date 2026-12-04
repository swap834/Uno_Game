import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, LogOut, Play, Bot, User } from 'lucide-react';
import type { PublicGameState } from '../types/uno';

interface LobbyRoomProps {
  game: PublicGameState;
  errorMsg: string | null;
  onSetPlayerCount: (count: number) => void;
  onStartGame: (fillWithBots: boolean) => void;
  onLeave: () => void;
}

const PLAYER_COUNTS = [2, 3, 4, 5, 6] as const;

export function LobbyRoom({ game, errorMsg, onSetPlayerCount, onStartGame, onLeave }: LobbyRoomProps) {
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState<string>('');

  const me = game.players.find((p) => p.id === game.myId);
  const isHost = Boolean(me?.isHost);
  const humanCount = game.players.filter((p) => !p.isBot).length;
  const openSeats = Math.max(0, game.targetPlayerCount - humanCount);

  const inviteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${encodeURIComponent(game.roomCode)}` : '';

  useEffect(() => {
    if (!inviteUrl) return;
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: 180,
      margin: 2,
      color: { dark: '#052e16', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [inviteUrl]);

  async function handleCopy() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <div className="relative z-10 min-h-screen flex flex-col justify-between max-w-5xl mx-auto px-4 py-5 sm:px-6 sm:py-6 gap-5">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-4 bg-emerald-950/75 border border-white/15 rounded-2xl px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display font-black text-xl text-white whitespace-nowrap">UNO Card Game</span>
          <span className="text-emerald-200/45" aria-hidden="true">
            ·
          </span>
          <span className="text-sm text-emerald-100/85 truncate">Waiting Lobby</span>
        </div>
        <button
          type="button"
          onClick={onLeave}
          className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-sm font-semibold text-white flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Leave</span>
        </button>
      </header>

      {/* Main Lobby Grid */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start my-auto">
        {/* Invite & QR Panel */}
        <section className="lg:col-span-5 bg-emerald-950/75 border border-white/15 rounded-2xl p-6 text-center space-y-5 shadow-xl">
          <div>
            <div className="text-xs font-medium text-emerald-200/80 mb-1">Share Room Code</div>
            <div className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-[0.18em] text-yellow-300">
              {game.roomCode}
            </div>
          </div>

          {qrUrl && (
            <div className="inline-block bg-white p-2.5 rounded-2xl shadow-md">
              <img
                src={qrUrl}
                alt={`Scan to join UNO room ${game.roomCode}`}
                className="w-40 h-40 block"
                referrerPolicy="no-referrer"
              />
            </div>
          )}

          <p className="text-sm text-emerald-100/80 leading-relaxed">
            Scan the QR code from any phone camera or copy the invite link below so players can join privately.
          </p>

          <button
            type="button"
            onClick={handleCopy}
            className="w-full min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
          </button>
        </section>

        {/* Seats & Start Controls */}
        <section className="lg:col-span-7 bg-emerald-950/75 border border-white/15 rounded-2xl p-6 space-y-6 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                Table Seats ({humanCount}/{game.targetPlayerCount})
              </h2>
              <p className="text-sm text-emerald-100/75 mt-0.5">
                {openSeats === 0
                  ? 'All seats are filled and ready to deal!'
                  : `Waiting for ${openSeats} more ${openSeats === 1 ? 'player' : 'players'} — or fill empty seats with bots.`}
              </p>
            </div>
          </div>

          {/* Host Player Count Selector */}
          {isHost && (
            <div>
              <span className="block text-xs font-semibold text-emerald-100/80 mb-2">
                Adjust Player Count (2–6)
              </span>
              <div className="grid grid-cols-5 gap-2">
                {PLAYER_COUNTS.map((count) => {
                  const disabled = count < humanCount;
                  const active = game.targetPlayerCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSetPlayerCount(count)}
                      className={`min-h-[44px] rounded-xl font-display font-bold text-base border transition-colors ${
                        active
                          ? 'bg-yellow-400 text-stone-900 border-yellow-300'
                          : 'bg-black/30 text-white border-white/15 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed'
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Seat List */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: game.targetPlayerCount }).map((_, seatIdx) => {
              const player = game.players[seatIdx];
              if (player) {
                return (
                  <div
                    key={player.id}
                    className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border ${
                      player.id === game.myId
                        ? 'bg-emerald-900/70 border-yellow-300/60'
                        : 'bg-black/25 border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                        <User className="w-4 h-4 text-yellow-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {player.name}
                          {player.id === game.myId ? ' (You)' : ''}
                        </div>
                        <div className="text-xs text-emerald-200/75">
                          {player.isHost ? 'Host' : 'Player'} · {player.connected ? 'Connected' : 'Connecting...'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={`empty_${seatIdx}`}
                  className="flex items-center gap-3 px-4 py-3.5 rounded-xl border border-dashed border-white/20 bg-black/15 text-emerald-100/60"
                >
                  <div className="w-9 h-9 rounded-full bg-white/5 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 opacity-60" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">Seat {seatIdx + 1} Open</div>
                    <div className="text-xs opacity-75">Phone join or Bot</div>
                  </div>
                </div>
              );
            })}
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-400/30 rounded-xl px-4 py-2.5">
              {errorMsg}
            </p>
          )}

          {isHost ? (
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {openSeats === 0 ? (
                <button
                  type="button"
                  onClick={() => onStartGame(false)}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start {game.targetPlayerCount}-Player Game</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartGame(true)}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    Start Game ({humanCount} {humanCount === 1 ? 'Player' : 'Players'} + {openSeats}{' '}
                    {openSeats === 1 ? 'Bot' : 'Bots'})
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-center py-3 px-4 rounded-xl bg-black/25 border border-white/10 text-sm text-emerald-100/85">
              Waiting for the host to start the game...
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
