import clsx from 'clsx';

/** Fit N Track brand logo mark. */
export function BrandMark({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex h-8 w-8 flex-none items-center justify-center overflow-hidden rounded-[9px] bg-white ring-1',
        dark ? 'ring-white/15' : 'ring-black/10',
        className,
      )}
    >
      <img
        src="/icons/brand-logo.jpg"
        alt=""
        className="h-full w-full object-contain"
      />
    </span>
  );
}
