"""Builds SUBMISSION-PACKET.md from DEVPOST.md and the git log. Run from the app root: python3 tools/packet.py [texas_url]"""
import re, subprocess, sys

texas = sys.argv[1] if len(sys.argv) > 1 else None
dev = open('DEVPOST.md').read()
story = dev[dev.index('## Inspiration'):dev.index('## Built with')].strip()
imgs = re.findall(r'!\[([^\]]*)\]\(([^)]+)\)', story)
n = [0]
def rep(m):
    n[0] += 1
    return f'**[Image {n[0]}: upload `games/mental-map/{m.group(2)}` here]**'
story_paste = re.sub(r'!\[([^\]]*)\]\(([^)]+)\)', rep, story)
log = subprocess.run(['git', 'log', '--reverse', '--date=format:%d %b %H:%M', '--pretty=%ad|%h|%s'], capture_output=True, text=True).stdout.strip().splitlines()
first, last = log[0].split('|'), log[-1].split('|')
MILESTONES = ['Scaffold', 'Geometry pipeline', 'Full loop', 'Registered', 'Save logged-out', 'Cut-Paper Coast v2', 'Capture per-stroke timing',
              'Country card of the day', 'Senses pass', 'Daily-post safety net', 'Judge round 2', 'Final Devpost story', 'Judge round 3:', 'Judge round 3 notes', 'Judge round 4']
rows = []
for l in log:
    d, h, s = l.split('|', 2)
    if any(s.startswith(m) for m in MILESTONES):
        rows.append(f'| {d} | `{h}` | {s[:120]}{"…" if len(s) > 120 else ""} |')
texas_row = f'| Today\'s post (No. 3 Texas, posted by the scheduler) | {texas} |' if texas else '| Today\'s post (No. 3 Texas) | TBD: the scheduler posts it at 05:31 IST (00:01 UTC); add the URL after the check |'

out = f"""# Doodle Atlas: Devpost submission packet

Paste-ready fields for the Devpost form. Every number here is real: player counts come from Redis on r/DoodleAtlas; commit, place and version counts come from the repo and `devvit` output. Times are IST (UTC+5:30). The deadline is 2026-12-08 21:00 EST, which is 2026-12-09 07:30 IST.

---

## Project name

Doodle Atlas

## Tagline (≤ 200 characters; this one is 145)

Draw today's country or US state from memory, then see Reddit's version: every drawing stacked like tracing paper, replayed at real pencil speed.

## Links

| Field | Value |
|---|---|
| App listing (developers.reddit.com) | https://developers.reddit.com/apps/doodle-atlas |
| Subreddit | https://www.reddit.com/r/DoodleAtlas/ |
| Demo post (pinned, No. 2 Italy) | https://www.reddit.com/r/DoodleAtlas/comments/1yg0r5q/ |
| Earlier day (No. 1 France, archive plate) | https://www.reddit.com/r/DoodleAtlas/comments/1yg0s83/ |
{texas_row}
| Development subreddit | https://www.reddit.com/r/doodle_atlas_dev/ |
| Public repository | TBD (placeholder: not pushed yet) |
| Video | TBD |

## Thumbnail and gallery images (upload order)

1. `games/mental-map/devpost/banner.png`: thumbnail and cover (it is also the r/DoodleAtlas banner)
2. `games/mental-map/devpost/screens-draw.png`
3. `games/mental-map/devpost/paper-lift.gif`
4. `games/mental-map/devpost/screens-atlas.png`
5. `games/mental-map/devpost/screens-daily.png`
6. `games/mental-map/media/390-contact-sheet.png`: every screen at 390 px

## Story ("About the project")

This uses the chosen Steam-style cut-paper section headers. Paste the text below into the story field, then upload each image at its marker. The images, in order:

""" + '\n'.join(f'{i + 1}. `games/mental-map/{p}`: {alt}' for i, (alt, p) in enumerate(imgs)) + f"""

---

{story_paste}

---

## Built with (tags)

devvit, reddit, react, typescript, hono, redis, vite, natural-earth, world-atlas, us-atlas, topojson, canvas, webaudio, css

## Built during the submission period

The submission period ran from 11 Nov 2026 12:00 PST to 8 Dec 2026 18:00 PST. The repository's first commit is `{first[1]}` on {first[0]} IST (8 Dec 2026), scaffolded from Reddit's Devvit React template. All of the game was written after that, in {len(log)} commits up to `{last[1]}` on {last[0]} IST, and shipped as versions 0.0.1 to 0.0.21. The full history is in the repo. The milestones (IST):

| When | Commit | What |
|---|---|---|
""" + '\n'.join(rows) + """

The sound engine (`src/client/senses.ts`, `sfx.ts`) is shared with the team's other hackathon entries and was also written during the submission period.

## AI-assistance disclosure

This project was built during the hackathon with an AI coding assistant (Claude, by Anthropic) working under the team's direction. The assistant wrote most of the code, the design document and these docs. The team set the concept, reviewed the work and made the decisions. No AI runs inside the app, and the sound is synthesised in code.

Image-model art (FLUX.2-pro): the cut-paper coast scene on the feed card, the pencil mascot sticker and the collectible country-card paintings. The score and plate number on each card are drawn in code from real data. The UI is hand-built in code (canvas, SVG, CSS), and every outline is Natural Earth data. The Devpost section headers are cut-paper letters set in Fraunces by a script (`devpost/tools/build.py`), not generated images.

## Real numbers, for reference

- 63 hand-ordered days (9 weeks) of countries and US states. A new one is posted daily at 00:01 UTC.
- Players so far: one drawing each on No. 1 France (69%) and No. 2 Italy (32%), both by the team's test account. The app shows these counts honestly ("Yours is the first drawing").
- 10 unit tests (scoring, verdicts, calendar).
- Four rounds of cold-judge review. The last one scored 9/9/9/9 (UX, polish, Reddit-native, daily fit).

## Optional: Developer Platform feedback

Survey: https://forms.gle/dW45UgK6SctevE756. Our notes are in `feedback/mental-map.md`.
"""
open('SUBMISSION-PACKET.md', 'w').write(out)
print('ok', len(log), 'commits')
