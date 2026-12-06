// Tonight's twist, in words and a picture. One per day, cycling.
import type { EventId, Theme } from '../../shared/game';
import type { IconName } from './icons.gen';
import { slickName } from './draw';

export type EventInfo = { icon: IconName; title: string; text: string; color: string };

export function eventInfo(e: EventId | undefined, theme: Theme): EventInfo {
  switch (e ?? 'traps') {
    case 'traps':
      return {
        icon: 'wolfTrap',
        title: 'Mousetraps set',
        text: 'Three traps on the floor. Step on one and it is over. A Trickster pebble springs them.',
        color: '#c63a2b',
      };
    case 'sleepy':
      return {
        icon: 'sleepy',
        title: 'Sleepy cat night',
        text: 'Cats nap now and then and see nothing. Brush past a sleeping cat and it wakes up angry.',
        color: '#2c4f8f',
      };
    case 'slippery': {
      const what = slickName(theme);
      return {
        icon: 'dropletSplash',
        title: `Slippery night: ${what.toLowerCase()}`,
        text: `Step on the ${what.toLowerCase()} and you slide on until something stops you. Cats keep their footing.`,
        color: '#2c8fb0',
      };
    }
    case 'golden':
      return {
        icon: 'crown',
        title: 'Golden cheese',
        text: 'One crowned cheese worth 6, far from home, and heavy. Worth the risk?',
        color: '#b8860b',
      };
  }
}
