export const query = new URLSearchParams(location.search);
/**
 * Tests, benchmarks and links to a certain place lead straight into the game: no start page, and the player's settings for the
 * picture are left alone. The rule itself is in index.html, because it decides what the very first picture is: `menu=0` or any of
 * view, bench, mode, demo, life, fps, tier, sound; `menu=1` asks for the start page in spite of them.
 */
export const straight = document.documentElement.dataset.straight === '1';
