import { useEffect, useState, type FormEvent } from 'react';
import { Smartphone, Users, ArrowRight } from 'lucide-react';
import type { JoinCredentials, RoomPreview } from '../types/uno';

interface HomeSetupProps {
  initialRoomCode: string;
  onEnterRoom: (creds: JoinCredentials) => void;
}

const PLAYER_COUNTS = [2, 3, 4, 5, 6] as const;

export function HomeSetup({ initialRoomCode, onEnterRoom }: HomeSetupProps) {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [name, setName] = useState('');
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [roomPreview, setRoomPreview] = useState<RoomPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cleaned = roomCode.trim().toUpperCase();
    if (mode !== 'join' || cleaned.length < 4) {
      setRoomPreview(null);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}`);
        if (cancelled) return;
        if (!res.ok) {
          setRoomPreview(null);
          setPreviewError('No active table found with that code yet.');
          return;
        }
        const data = (await res.json()) as RoomPreview;
        setRoomPreview(data);
        setPreviewError(null);
      } catch {
        if (!cancelled) {
          setRoomPreview(null);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, roomCode]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter your display name.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, targetPlayerCount: playerCount }),
      });
      const data = (await res.json()) as JoinCredentials & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not create room.');
        return;
      }
      onEnterRoom({
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerSecret: data.playerSecret,
      });
    } catch {
      setError('Network error while creating table.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const cleanedCode = roomCode.trim().toUpperCase();
    if (!cleanedCode) {
      setError('Please enter the room code.');
      return;
    }
    if (!trimmedName) {
      setError('Please enter your display name.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanedCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName }),
      });
      const data = (await res.json()) as JoinCredentials & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not join room.');
        return;
      }
      onEnterRoom({
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerSecret: data.playerSecret,
      });
    } catch {
      setError('Network error while joining table.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Intro */}
        <div className="lg:col-span-6 space-y-5 text-center lg:text-left">
          <div className="text-xs sm:text-sm font-medium text-emerald-200/90 flex items-center justify-center lg:justify-start gap-2">
            <span>2 to 6 Players</span>
            <span aria-hidden="true">·</span>
            <span>Private Hands</span>
            <span aria-hidden="true">·</span>
            <span>Phone Ready</span>
          </div>

          <h1
            className="font-display font-black tracking-tight text-white leading-[1.06]"
            style={{ fontSize: 'clamp(2.25rem, 4.5vw, 3.5rem)', textWrap: 'balance' }}
          >
            UNO Card Game
          </h1>

          <p className="text-base sm:text-lg text-emerald-50/85 leading-relaxed max-w-lg mx-auto lg:mx-0">
            Choose how many players are at the table, share the code or QR link, and everyone plays from their own
            phone or computer without anyone seeing each other&apos;s cards.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-left max-w-lg mx-auto lg:mx-0">
            <div className="bg-emerald-950/55 border border-white/15 rounded-xl p-4">
              <div className="flex items-center gap-2 font-semibold text-white mb-1">
                <Users className="w-4 h-4 text-yellow-300 shrink-0" />
                <span>Pick 2 to 6 Players</span>
              </div>
              <p className="text-sm text-emerald-100/75 leading-snug">
                Play with friends on phones or fill open seats with smart bots anytime.
              </p>
            </div>

            <div className="bg-emerald-950/55 border border-white/15 rounded-xl p-4">
              <div className="flex items-center gap-2 font-semibold text-white mb-1">
                <Smartphone className="w-4 h-4 text-yellow-300 shrink-0" />
                <span>Private on Your Screen</span>
              </div>
              <p className="text-sm text-emerald-100/75 leading-snug">
                Only your cards are sent to your device; opponents only see your card count.
              </p>
            </div>
          </div>
        </div>

        {/* Right Interactive Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto">
          <div className="bg-emerald-950/80 backdrop-blur-md border border-white/15 rounded-2xl p-6 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-black/30 rounded-xl mb-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                onClick={() => {
                  setMode('create');
                  setError(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  mode === 'create'
                    ? 'bg-yellow-400 text-stone-900 shadow-sm'
                    : 'text-emerald-100/80 hover:text-white'
                }`}
              >
                Create Table
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'join'}
                onClick={() => {
                  setMode('join');
                  setError(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  mode === 'join'
                    ? 'bg-yellow-400 text-stone-900 shadow-sm'
                    : 'text-emerald-100/80 hover:text-white'
                }`}
              >
                Join Table
              </button>
            </div>

            {mode === 'create' ? (
              <form onSubmit={handleCreate} className="space-y-5">
                <div>
                  <label htmlFor="createNameInput" className="block text-sm font-semibold text-white mb-2">
                    Your Name
                  </label>
                  <input
                    id="createNameInput"
                    type="text"
                    maxLength={18}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your nickname"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-black/35 border border-white/20 text-white placeholder:text-emerald-200/45 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  />
                </div>

                <div>
                  <span className="block text-sm font-semibold text-white mb-2">Number of Players</span>
                  <div className="grid grid-cols-5 gap-2">
                    {PLAYER_COUNTS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setPlayerCount(count)}
                        aria-pressed={playerCount === count}
                        className={`min-h-[46px] rounded-xl font-display font-bold text-base transition-all border ${
                          playerCount === count
                            ? 'bg-yellow-400 text-stone-900 border-yellow-300 shadow-md scale-[1.02]'
                            : 'bg-black/30 text-white border-white/15 hover:bg-white/10'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-emerald-100/70 mt-2">
                    {playerCount} seats at the table. Friends can join on phones or you can fill seats with bots.
                  </p>
                </div>

                {error && (
                  <p role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-400/30 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <span>{submitting ? 'Creating Table...' : `Create ${playerCount}-Player Table`}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleJoin} className="space-y-5">
                <div>
                  <label htmlFor="joinCodeInput" className="block text-sm font-semibold text-white mb-2">
                    Room Code
                  </label>
                  <input
                    id="joinCodeInput"
                    type="text"
                    maxLength={6}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="e.g. 4K8M"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-black/35 border border-white/20 text-white font-mono-tabular text-lg tracking-widest uppercase placeholder:text-emerald-200/45 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  />
                  {roomPreview && (
                    <p className="text-xs text-emerald-200 mt-2">
                      {roomPreview.hostName}&apos;s Table · {roomPreview.humanCount}/{roomPreview.targetPlayerCount} players ·{' '}
                      {roomPreview.phase === 'LOBBY' ? 'Open to join' : 'Game in progress'}
                    </p>
                  )}
                  {previewError && !roomPreview && (
                    <p className="text-xs text-amber-200/85 mt-2">{previewError}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="joinNameInput" className="block text-sm font-semibold text-white mb-2">
                    Your Name
                  </label>
                  <input
                    id="joinNameInput"
                    type="text"
                    maxLength={18}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your nickname"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-black/35 border border-white/20 text-white placeholder:text-emerald-200/45 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-400/30 rounded-xl px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <span>{submitting ? 'Joining...' : 'Join Table'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
