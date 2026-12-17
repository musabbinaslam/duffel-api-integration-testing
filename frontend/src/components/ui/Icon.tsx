import { ICONS, type IconName } from './icons';

/** A decorative icon. It inherits the text colour and is hidden from screen readers. */
export function Icon({ name, size = 18, className }: { name: IconName; size?: number | string; className?: string }) {
  return (
    <svg
      className={className ? `ic ${className}` : 'ic'}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="currentColor"
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
