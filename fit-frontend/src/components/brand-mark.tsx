import clsx from 'clsx';

/** Fit N Track brand logo mark: bold "F" whose crossbar becomes a live progress pulse. */
export function BrandMark({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex h-8 w-8 flex-none items-center justify-center ',
        
        className,
      )}
    >
      <img src="/icons/logo.png" alt="" className="h-full w-full" />
    </span>
  );
}
