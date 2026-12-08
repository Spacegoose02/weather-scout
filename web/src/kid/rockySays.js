import { round } from '../format.js';

// Rocky's one-line greeting on the kid page and the dashboard's Rocky card.
// Kept apart from KidMode so the dashboard doesn't load the whole kid view.
export function rockySays({ raccoon, playground, stormSafe }, c) {
  if (stormSafe?.active) return 'Grown-ups are keeping watch. Let\'s follow our storm steps together.';
  if (playground.rating === 'red') return `Uh-oh, inside day! ${playground.reasons[0]}`;
  if (raccoon.items.includes('raincoat')) return 'Splash time! Grab your raincoat and boots.';
  if (raccoon.items.includes('mittens')) return 'It is chilly! Hat and mittens on, please.';
  if (raccoon.items.includes('sunglasses')) return 'So sunny! Sunglasses and sunscreen for me.';
  return `It's ${round(c.temp)} degrees and ${c.kidLabel.toLowerCase()}. Let's go explore!`;
}
