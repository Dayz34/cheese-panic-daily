import { ICONS, type IconName } from '../lib/icons.gen';

/** A game-icons.net glyph in the current text colour, sized to the text by default. */
export function Icon({ name, className = '', title }: { name: IconName; className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={`inline-block align-[-0.15em] shrink-0 ${/(^|\s)w-/.test(className) ? '' : 'w-[1.1em] h-[1.1em]'} ${className}`}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

/** The game's own cheese render, inline with text. */
export function Cheese({ className = 'w-[1.15em] h-[1.15em]' }: { className?: string }) {
  return <img src="/img/food_cheese.webp" alt="cheese" className={`inline-block align-[-0.2em] ${className}`} />;
}
