# Cheese Panic Daily

A daily stealth-puzzle heist on Reddit, ported from the Steam game **Cheese Panic**.
Every day at midnight UTC a new heist is posted to [r/CheesePanicDaily](https://www.reddit.com/r/CheesePanicDaily/):
the same map for everyone, a theme and a nightly twist (traps, sleepy cats, slippery floors, golden cheese).
Sneak a mouse past the cats' patrols, carry the food home and beat the par.

- Turn-based grid: cats move after you, their sight is shown on the board
- Three thieves: Scout, Hauler and Trickster, each with their own move
- Daily leaderboard, streaks, subreddit flair for top thieves
- Race the ghost of today's #1 route, then watch its replay
- The server replays every move log, so scores can't be faked

Built for Reddit's *Game of the Day* hackathon with [Devvit Web](https://developers.reddit.com/):
React, Tailwind, Hono and Redis.

## Run it

Needs Node 24.

```sh
npm install
npm run local        # offline preview with a mock server: http://localhost:5199/dev/game.html
npm run dev          # playtest on a Reddit test subreddit (needs `npm run login`)
npm run build
```

Checks:

```sh
npm run test:types
npm run lint
node --no-warnings tools/sim-check.ts   # every generated day must be solvable (bad = 0)
```

## Layout

- `src/shared/game.ts`: the deterministic level generator, rules and solver (par)
- `src/server`: Hono routes, Redis storage, the daily post scheduler
- `src/client`: the splash card and the game (React + canvas)
- `dev/`: the local preview and its mock API
- `SubredditArt/`: icon and banner for the subreddit
