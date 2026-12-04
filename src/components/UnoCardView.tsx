import type { UnoCard } from '../types/uno';

interface UnoCardViewProps {
  card: UnoCard;
  size?: 'sm' | 'md' | 'lg';
}

const BG_MAP: Record<UnoCard['color'], string> = {
  red: 'bg-gradient-to-br from-red-500 via-red-600 to-red-800 text-white',
  blue: 'bg-gradient-to-br from-blue-500 via-blue-700 to-blue-900 text-white',
  green: 'bg-gradient-to-br from-emerald-500 via-green-700 to-green-900 text-white',
  yellow: 'bg-gradient-to-br from-yellow-200 via-yellow-400 to-amber-500 text-stone-900',
  wild: 'bg-gradient-to-br from-zinc-700 via-zinc-900 to-black text-white',
};

function getCornerText(card: UnoCard): string {
  if (card.value === 'Skip') return '⊘';
  if (card.value === 'Reverse') return '⇄';
  if (card.value === 'Wild') return 'W';
  if (card.value === 'Wild+4') return '+4';
  return card.value;
}

function getCenterText(card: UnoCard): string {
  if (card.value === 'Reverse') return '⇄';
  if (card.value === 'Wild+4') return '+4';
  return card.value;
}

export function UnoCardView({ card, size = 'md' }: UnoCardViewProps) {
  const sizeClasses =
    size === 'sm'
      ? 'w-[74px] h-[108px] p-[4px] rounded-[11px]'
      : size === 'lg'
        ? 'w-[92px] h-[134px] sm:w-[106px] sm:h-[152px] p-[5px] sm:p-[6px] rounded-[14px]'
        : 'w-[78px] h-[116px] sm:w-[96px] sm:h-[140px] p-[4px] sm:p-[5px] rounded-[12px] sm:rounded-[14px]';

  const cornerSize = size === 'sm' ? 'text-[11px]' : 'text-xs sm:text-sm';
  const centerSize =
    card.type === 'action'
      ? size === 'sm'
        ? 'text-lg'
        : 'text-xl sm:text-2xl'
      : size === 'sm'
        ? 'text-2xl'
        : 'text-3xl sm:text-4xl';

  const corner = getCornerText(card);
  const isYellow = card.color === 'yellow';

  return (
    <div
      className={`relative bg-white shadow-[0_8px_18px_rgba(0,0,0,0.35)] border border-black/15 select-none shrink-0 ${sizeClasses}`}
    >
      <div
        className={`relative w-full h-full rounded-[8px] sm:rounded-[9px] overflow-hidden flex items-center justify-center ${BG_MAP[card.color]}`}
      >
        {/* Classic angled UNO inner oval */}
        <div
          aria-hidden="true"
          className={`absolute w-[82%] h-[62%] rounded-full -rotate-[22deg] border-[2.5px] pointer-events-none ${
            isYellow ? 'border-stone-900/75 bg-white/35' : 'border-white/80 bg-white/10'
          }`}
        />

        <span className={`font-display font-black leading-none absolute top-1.5 left-2 z-10 ${cornerSize}`}>
          {corner}
        </span>

        <span
          className={`font-display font-black leading-none absolute bottom-1.5 right-2 rotate-180 z-10 ${cornerSize}`}
        >
          {corner}
        </span>

        {card.type === 'wild' ? (
          <div className="relative z-10 flex flex-col items-center justify-center">
            <div
              className="w-10 h-10 sm:w-12 sm:h-12 rounded-full border-[2.5px] border-white shadow-md flex items-center justify-center"
              style={{
                background:
                  'conic-gradient(#dc2626 0deg 90deg, #1d4ed8 90deg 180deg, #eab308 180deg 270deg, #15803d 270deg 360deg)',
              }}
            >
              {card.value === 'Wild+4' && (
                <span className="font-display font-black text-sm sm:text-base text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  +4
                </span>
              )}
            </div>
          </div>
        ) : (
          <span
            className={`relative z-10 font-display font-black tracking-tight leading-none ${centerSize} ${
              isYellow ? 'drop-shadow-[0_1px_0_rgba(255,255,255,0.45)]' : 'drop-shadow-[0_2px_3px_rgba(0,0,0,0.3)]'
            }`}
          >
            {getCenterText(card)}
          </span>
        )}
      </div>
    </div>
  );
}

export function UnoCardBack({ size = 'md' }: { size?: 'xs' | 'md' | 'lg' }) {
  if (size === 'xs') {
    return (
      <div className="w-6 h-9 rounded-[4px] bg-white p-[2px] shadow border border-black/20 shrink-0">
        <div className="w-full h-full rounded-[2px] bg-zinc-900 flex items-center justify-center">
          <div className="w-4 h-2.5 rounded-full bg-red-600 -rotate-[20deg]" />
        </div>
      </div>
    );
  }

  const sizeClasses =
    size === 'lg'
      ? 'w-[92px] h-[134px] sm:w-[106px] sm:h-[152px] p-[5px] sm:p-[6px] rounded-[14px]'
      : 'w-[78px] h-[116px] sm:w-[96px] sm:h-[140px] p-[4px] sm:p-[5px] rounded-[12px]';

  return (
    <div className={`bg-white shadow-[0_8px_18px_rgba(0,0,0,0.35)] border border-black/15 shrink-0 ${sizeClasses}`}>
      <div className="w-full h-full rounded-[8px] sm:rounded-[9px] bg-gradient-to-br from-zinc-800 to-zinc-950 flex items-center justify-center overflow-hidden">
        <div className="w-[82%] h-[56%] rounded-full bg-red-600 border-2 border-white/85 -rotate-[22deg] flex items-center justify-center">
          <span className="font-display font-black italic text-yellow-300 text-base sm:text-xl tracking-wide drop-shadow-[1.5px_1.5px_0_#1c1917]">
            UNO
          </span>
        </div>
      </div>
    </div>
  );
}
