import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, RotateCcw, Volume2, VolumeX, HelpCircle, LogOut, Trophy } from 'lucide-react';
import type { CardColor, PublicGameState, UnoCard } from '../types/uno';
import { UnoCardBack, UnoCardView } from './UnoCardView';
import { soundFx } from '../utils/sound';

interface GameTableProps {
  game: PublicGameState;
  errorMsg: string | null;
  onPlayCard: (cardId: string, chosenColor?: CardColor) => void;
  onDrawCard: () => void;
  onPassTurn: () => void;
  onCallUno: () => void;
  onPlayAgain: () => void;
  onResetScores: () => void;
  onLeave: () => void;
}

const COLOR_LABEL: Record<CardColor, string> = {
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  yellow: 'Yellow',
};

const SWATCH_CLASS: Record<CardColor, string> = {
  red: 'bg-red-600',
  blue: 'bg-blue-700',
  green: 'bg-green-700',
  yellow: 'bg-yellow-400',
};

function isCardPlayable(card: UnoCard, topCard: UnoCard | null, activeColor: CardColor): boolean {
  if (!topCard) return false;
  if (card.type === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

export function GameTable({
  game,
  errorMsg,
  onPlayCard,
  onDrawCard,
  onPassTurn,
  onCallUno,
  onPlayAgain,
  onResetScores,
  onLeave,
}: GameTableProps) {
  const [soundOn, setSoundOn] = useState(soundFx.enabled);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [pendingWildCardId, setPendingWildCardId] = useState<string | null>(null);

  const prevTopCardIdRef = useRef<string | null>(null);
  const prevPhaseRef = useRef(game.phase);

  const me = useMemo(() => game.players.find((p) => p.id === game.myId) ?? null, [game.players, game.myId]);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = game.phase === 'PLAYING' && game.currentTurnPlayerId === game.myId;

  // Arrange opponents in seat order starting after me
  const opponents = useMemo(() => {
    const myIndex = game.players.findIndex((p) => p.id === game.myId);
    if (myIndex === -1) return game.players;
    const ordered = [];
    for (let offset = 1; offset < game.players.length; offset++) {
      ordered.push(game.players[(myIndex + offset) % game.players.length]);
    }
    return ordered;
  }, [game.players, game.myId]);

  const playableIds = useMemo(() => {
    const set = new Set<string>();
    if (!isMyTurn) return set;
    for (const card of game.myHand) {
      if (game.hasDrawnThisTurn && game.lastDrawnCardId) {
        if (card.id === game.lastDrawnCardId && isCardPlayable(card, game.topCard, game.activeColor)) {
          set.add(card.id);
        }
      } else if (isCardPlayable(card, game.topCard, game.activeColor)) {
        set.add(card.id);
      }
    }
    return set;
  }, [isMyTurn, game.myHand, game.hasDrawnThisTurn, game.lastDrawnCardId, game.topCard, game.activeColor]);

  const hasPlayableCard = playableIds.size > 0;

  // Play sound effects on card changes / round end
  useEffect(() => {
    const topId = game.topCard?.id ?? null;
    if (prevTopCardIdRef.current && topId && prevTopCardIdRef.current !== topId) {
      soundFx.playCard();
    }
    prevTopCardIdRef.current = topId;
  }, [game.topCard?.id]);

  useEffect(() => {
    if (prevPhaseRef.current !== 'ROUND_OVER' && game.phase === 'ROUND_OVER') {
      soundFx.roundOver(game.winnerId === game.myId);
      setPendingWildCardId(null);
    }
    prevPhaseRef.current = game.phase;
  }, [game.phase, game.winnerId, game.myId]);

  // Close rules with Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && rulesOpen) setRulesOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen]);

  function handleCardTap(card: UnoCard) {
    if (!isMyTurn || !playableIds.has(card.id)) return;
    if (card.type === 'wild') {
      if (game.myHand.length === 1) {
        onPlayCard(card.id, game.activeColor);
      } else {
        setPendingWildCardId(card.id);
      }
      return;
    }
    onPlayCard(card.id);
  }

  function handleWildColorPick(color: CardColor) {
    if (!pendingWildCardId) return;
    const cardId = pendingWildCardId;
    setPendingWildCardId(null);
    onPlayCard(cardId, color);
  }

  function handleToggleSound() {
    const next = !soundOn;
    soundFx.enabled = next;
    setSoundOn(next);
  }

  const canCallUno =
    game.phase === 'PLAYING' &&
    Boolean(me) &&
    !me?.calledUno &&
    ((game.myHand.length === 2 && isMyTurn && hasPlayableCard) || game.myHand.length === 1);

  const sortedStandings = useMemo(
    () => [...game.players].sort((a, b) => b.score - a.score),
    [game.players]
  );

  return (
    <div className="relative z-10 min-h-screen flex flex-col justify-between max-w-6xl mx-auto px-3 py-2.5 sm:px-6 sm:py-4 gap-2.5 sm:gap-4">
      {/* Compact Top Bar */}
      <header className="flex items-center justify-between gap-2 bg-emerald-950/75 border border-white/15 rounded-2xl px-3.5 py-2 sm:px-5 sm:py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display font-black text-base sm:text-xl text-white whitespace-nowrap">UNO</span>
          <span className="text-emerald-200/40" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-tabular text-xs sm:text-sm text-yellow-300 font-bold whitespace-nowrap">
            Room {game.roomCode}
          </span>
          <span className="hidden sm:inline text-emerald-200/40" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs sm:text-sm text-emerald-100/80 whitespace-nowrap font-mono-tabular">
            Round {game.round}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
            className="min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span className="hidden md:inline">{soundOn ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            aria-label="Open game rules"
            className="min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden md:inline">Rules</span>
          </button>

          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave game"
            className="min-w-[40px] min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-white/10 hover:bg-red-500/30 border border-white/15 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Opponents Row (Never reveals opponent card faces) */}
      <section aria-label="Other players" className="w-full">
        <div
          className={`grid gap-2 sm:gap-3 ${
            opponents.length === 1
              ? 'grid-cols-1 max-w-sm mx-auto'
              : opponents.length === 2
                ? 'grid-cols-2 max-w-2xl mx-auto'
                : opponents.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
          }`}
        >
          {opponents.map((opp) => {
            const isTurn = game.phase === 'PLAYING' && game.currentTurnPlayerId === opp.id;
            const visibleMiniCards = Math.min(opp.cardCount, 5);
            return (
              <div
                key={opp.id}
                className={`rounded-xl px-3 py-2.5 border transition-colors ${
                  isTurn
                    ? 'bg-emerald-900/85 border-yellow-400 shadow-[0_0_0_1px_#facc15]'
                    : 'bg-emerald-950/65 border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-semibold text-xs sm:text-sm text-white truncate">
                    {opp.name}
                  </span>
                  <span className="font-mono-tabular text-[11px] sm:text-xs text-emerald-200/80 shrink-0">
                    {opp.score} pts
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center -space-x-3" aria-hidden="true">
                    {Array.from({ length: visibleMiniCards }).map((_, i) => (
                      <UnoCardBack key={i} size="xs" />
                    ))}
                  </div>

                  <div className="text-right">
                    <div className="font-mono-tabular text-xs font-bold text-white">
                      {opp.cardCount} {opp.cardCount === 1 ? 'card' : 'cards'}
                    </div>
                    <div className="text-[11px] text-emerald-200/80">
                      {opp.cardCount === 1 && opp.calledUno
                        ? 'UNO!'
                        : isTurn
                          ? 'Playing...'
                          : !opp.connected && !opp.isBot
                            ? 'Reconnecting'
                            : opp.isBot
                              ? 'Bot'
                              : 'Waiting'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Center Table Arena */}
      <main className="flex-1 flex flex-col items-center justify-center gap-3 sm:gap-4 py-1">
        {/* Status + Active Color + Direction */}
        <div
          aria-live="polite"
          className="w-full max-w-2xl bg-emerald-950/75 border border-white/15 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center"
        >
          <span className="inline-flex items-center gap-2 font-semibold text-xs sm:text-sm text-white">
            <span className={`w-4 h-4 rounded border border-white shrink-0 ${SWATCH_CLASS[game.activeColor]}`} />
            <span>{COLOR_LABEL[game.activeColor]}</span>
          </span>
          <span className="text-emerald-200/40" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-emerald-100/85">
            {game.direction === 1 ? <RotateCw className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>{game.direction === 1 ? 'Clockwise' : 'Reverse'}</span>
          </span>
          <span className="text-emerald-200/40 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-xs sm:text-sm font-medium text-yellow-200 w-full sm:w-auto">
            {game.statusMessage}
          </span>
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs sm:text-sm text-red-200 bg-red-950/75 border border-red-400/35 rounded-xl px-4 py-2">
            {errorMsg}
          </p>
        )}

        {/* Piles & UNO Button */}
        <div className="flex items-center justify-center gap-4 sm:gap-8 flex-wrap">
          {/* Draw Pile */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundFx.drawCard();
                onDrawCard();
              }}
              disabled={!isMyTurn || game.hasDrawnThisTurn}
              aria-label={`Draw 1 card (${game.deckCount} left)`}
              className={`relative rounded-[14px] transition-transform cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-400 ${
                isMyTurn && !hasPlayableCard && !game.hasDrawnThisTurn
                  ? 'ring-4 ring-yellow-400 shadow-[0_0_25px_rgba(250,204,21,0.45)] hover:-translate-y-1'
                  : isMyTurn && !game.hasDrawnThisTurn
                    ? 'hover:-translate-y-1'
                    : ''
              }`}
            >
              <UnoCardBack size="lg" />
            </button>
            <span className="font-mono-tabular text-xs font-semibold text-emerald-100/85">
              Draw ({game.deckCount})
            </span>
          </div>

          {/* Discard Pile */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="relative">
              {game.previousCard && (
                <div className="absolute inset-0 -rotate-6 opacity-60 pointer-events-none" aria-hidden="true">
                  <UnoCardView card={game.previousCard} size="lg" />
                </div>
              )}
              {game.topCard && (
                <div key={game.topCard.id} className="relative z-10 animate-card-drop">
                  <UnoCardView card={game.topCard} size="lg" />
                </div>
              )}
            </div>
            <span className="text-xs font-semibold text-emerald-100/85">
              Top: {COLOR_LABEL[game.activeColor]} {game.topCard?.value ?? ''}
            </span>
          </div>

          {/* UNO & Optional Pass Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundFx.shoutUno();
                onCallUno();
              }}
              disabled={!canCallUno}
              className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-white font-display font-black tracking-wide shadow-xl transition-transform cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-400 ${
                me?.calledUno
                  ? 'bg-gradient-to-br from-emerald-500 to-green-700 text-white text-sm sm:text-base'
                  : canCallUno
                    ? 'bg-gradient-to-br from-red-500 to-red-700 text-yellow-300 italic text-xl sm:text-2xl ring-4 ring-yellow-400 animate-pulse hover:scale-105'
                    : 'bg-gradient-to-br from-red-500 to-red-800 text-yellow-300 italic text-xl sm:text-2xl'
              }`}
            >
              {me?.calledUno ? 'CALLED!' : 'UNO!'}
            </button>

            {isMyTurn && game.hasDrawnThisTurn ? (
              <button
                type="button"
                onClick={onPassTurn}
                className="min-h-[40px] px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs sm:text-sm font-bold text-white cursor-pointer"
              >
                Pass Turn
              </button>
            ) : (
              <span className="text-xs font-medium text-emerald-100/75">
                {me?.calledUno ? 'UNO safe!' : game.myHand.length === 1 ? 'Tap UNO now!' : 'Press at 1-2 cards'}
              </span>
            )}
          </div>
        </div>
      </main>

      {/* Player Hand (Bottom Thumb Zone) */}
      <section
        aria-label="Your private hand"
        className={`rounded-2xl border px-3 pt-3 pb-3 sm:px-5 sm:py-4 transition-colors ${
          isMyTurn
            ? 'bg-emerald-950/85 border-yellow-400/70 shadow-[0_-4px_24px_rgba(0,0,0,0.3)]'
            : 'bg-emerald-950/70 border-white/15'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display font-bold text-sm sm:text-base text-white">
              {me?.name ?? 'You'} · Your Private Hand
            </h2>
            <span className="text-emerald-200/45" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-xs sm:text-sm text-yellow-300 font-semibold">
              {me?.score ?? 0} pts
            </span>
          </div>

          <span className="text-xs sm:text-sm text-emerald-100/80 font-mono-tabular">
            {game.myHand.length} {game.myHand.length === 1 ? 'card' : 'cards'}
            {isMyTurn
              ? hasPlayableCard
                ? ' · Tap a highlighted card'
                : ' · Draw 1 card'
              : ' · Wait for turn'}
          </span>
        </div>

        <div
          className={`flex items-center gap-2 sm:gap-2.5 overflow-x-auto pt-3 pb-2 px-1 ${
            game.myHand.length <= 7 ? 'sm:justify-center' : 'justify-start'
          }`}
        >
          {game.myHand.map((card) => {
            const playable = playableIds.has(card.id);
            return (
              <button
                key={card.id}
                type="button"
                disabled={!playable}
                onClick={() => handleCardTap(card)}
                aria-label={`${card.color} ${card.value}${playable ? ', playable' : ''}`}
                className={`rounded-[13px] transition-all shrink-0 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-yellow-400 ${
                  playable
                    ? '-translate-y-2 ring-3 ring-yellow-400 shadow-[0_10px_22px_rgba(0,0,0,0.45)] hover:-translate-y-3.5 cursor-pointer'
                    : 'opacity-55 cursor-not-allowed'
                }`}
              >
                <UnoCardView card={card} size="md" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Wild Color Picker Modal */}
      {pendingWildCardId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wildColorTitle"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-emerald-950 border border-white/20 rounded-2xl p-6 text-center shadow-2xl">
            <h2 id="wildColorTitle" className="font-display text-2xl font-bold text-white mb-2">
              Choose Next Color
            </h2>
            <p className="text-sm text-emerald-100/80 mb-5">Pick the active color for the next player.</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleWildColorPick('red')}
                className="min-h-[56px] rounded-xl bg-red-600 hover:bg-red-500 border-2 border-white/80 font-display font-bold text-lg text-white cursor-pointer"
              >
                Red
              </button>
              <button
                type="button"
                onClick={() => handleWildColorPick('blue')}
                className="min-h-[56px] rounded-xl bg-blue-700 hover:bg-blue-600 border-2 border-white/80 font-display font-bold text-lg text-white cursor-pointer"
              >
                Blue
              </button>
              <button
                type="button"
                onClick={() => handleWildColorPick('green')}
                className="min-h-[56px] rounded-xl bg-green-700 hover:bg-green-600 border-2 border-white/80 font-display font-bold text-lg text-white cursor-pointer"
              >
                Green
              </button>
              <button
                type="button"
                onClick={() => handleWildColorPick('yellow')}
                className="min-h-[56px] rounded-xl bg-yellow-400 hover:bg-yellow-300 border-2 border-stone-900 font-display font-bold text-lg text-stone-900 cursor-pointer"
              >
                Yellow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {rulesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rulesTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRulesOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-emerald-950 border border-white/20 rounded-2xl p-6 shadow-2xl">
            <h2 id="rulesTitle" className="font-display text-2xl font-bold text-white mb-4 text-center">
              UNO Rules
            </h2>
            <ol className="space-y-2.5 text-sm text-emerald-100/85 leading-relaxed list-decimal pl-5 mb-6">
              <li>
                <strong className="text-white">7 Starting Cards:</strong> Each player gets 7 private cards only visible
                on their own screen.
              </li>
              <li>
                <strong className="text-white">Match Color or Number:</strong> Play a card matching the top card&apos;s
                color, number, or symbol, or play a Wild card anytime.
              </li>
              <li>
                <strong className="text-white">Draw 1 Card:</strong> If you cannot play, tap the Draw Pile to draw 1
                card. If it matches, you can play it right away or tap Pass Turn.
              </li>
              <li>
                <strong className="text-white">Action Cards:</strong> Skip skips the next player, Reverse flips turn
                direction, +2 and Wild+4 add cards and skip the next player.
              </li>
              <li>
                <strong className="text-white">Press UNO!:</strong> Tap UNO! when down to 1–2 cards before getting
                caught!
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setRulesOpen(false)}
              className="w-full min-h-[46px] rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-sm cursor-pointer"
            >
              Back to Table
            </button>
          </div>
        </div>
      )}

      {/* Winner / Round Over Modal */}
      {game.phase === 'ROUND_OVER' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="winnerTitle"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-emerald-950 border border-white/20 rounded-2xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-yellow-400/20 border border-yellow-300/40 flex items-center justify-center mx-auto mb-3">
              <Trophy className="w-6 h-6 text-yellow-300" />
            </div>
            <h2 id="winnerTitle" className="font-display text-2xl sm:text-3xl font-black text-white mb-1.5">
              {game.winnerId === game.myId ? 'You Win!' : `${game.winnerName ?? 'Player'} Wins!`}
            </h2>
            <p className="text-sm text-emerald-100/80 mb-5">
              Earned <strong className="text-yellow-300">+{game.roundPointsEarned} points</strong> from remaining cards.
            </p>

            <div className="bg-black/30 border border-white/10 rounded-xl p-3.5 mb-5 space-y-2 text-left">
              {sortedStandings.map((p, rank) => (
                <div key={p.id} className="flex items-center justify-between text-sm">
                  <span className="text-white font-medium truncate">
                    {rank + 1}. {p.name}
                    {p.id === game.myId ? ' (You)' : ''}
                  </span>
                  <span className="font-mono-tabular font-bold text-yellow-300 shrink-0">{p.score} pts</span>
                </div>
              ))}
            </div>

            {isHost ? (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-900 font-bold text-sm cursor-pointer"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onResetScores}
                  className="min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-semibold text-sm cursor-pointer"
                >
                  Reset Scores
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs sm:text-sm text-emerald-100/80">
                  Waiting for the host to start the next round...
                </p>
                <button
                  type="button"
                  onClick={onLeave}
                  className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-semibold text-sm cursor-pointer"
                >
                  Leave Table
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
