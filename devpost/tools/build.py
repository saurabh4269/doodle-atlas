# Doodle Atlas Devpost images: Steam-style cut-paper section headers (A5/A6), real-screen strips,
# a 4-frame GIF, and the r/DoodleAtlas banner + icon. Adapted from explore/devpost-tryout/_tools/da_build.py.
# Every phone screen used here is a real Reddit screenshot (v0.0.17–0.0.20) (see devpost/src/README.txt).
# Run: python3 devpost/tools/build.py   (from games/mental-map) -> devpost/src/*.html, then render.sh -> devpost/*.png
import os, random, html, subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'src')
OUT = ROOT
RENDER = os.path.join(ROOT, 'tools', 'render.sh')
FONT = '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,800;9..144,900&family=DM+Sans:wght@500;700&display=swap" rel="stylesheet">'
PAPERS = [('#FBF1E1', '#1F3B33'), ('#5E8B6E', '#FBF1E1'), ('#CFE5E0', '#1F3B33'), ('#B0332A', '#FBF1E1'), ('#E9C46A', '#1F3B33'), ('#1F3B33', '#FBF1E1')]
BG = "background:#F3E7D3;background-image:radial-gradient(#e6d6bb 1px,transparent 1px);background-size:6px 6px"


def torn(r):
    pts = []
    for x in range(0, 101, 12): pts.append(f'{x}% {r.uniform(0,6):.1f}%')
    for y in range(0, 101, 14): pts.append(f'{100-r.uniform(0,5):.1f}% {y}%')
    for x in range(100, -1, -12): pts.append(f'{x}% {100-r.uniform(0,6):.1f}%')
    for y in range(100, -1, -14): pts.append(f'{r.uniform(0,5):.1f}% {y}%')
    return 'polygon(' + ','.join(pts) + ')'


def letters(text, seed, w):
    r = random.Random(seed); out = []
    for i, ch in enumerate(text):
        if ch == ' ': out.append('<span class="sp"></span>'); continue
        bg, fg = PAPERS[(i * 5 + seed) % len(PAPERS)]
        out.append(f'<span class="L" style="background:{bg};color:{fg};transform:rotate({r.uniform(-7,7):.1f}deg) translateY({r.uniform(-5,5):.0f}px);clip-path:{torn(r)};font-size:{int(w*r.choice([1.0,1.06,1.12]))}px;width:{w}px;height:{int(w*1.3)}px">{html.escape(ch)}</span>')
    return ''.join(out)


STYLE = """*{margin:0;box-sizing:border-box}
.row{display:flex;align-items:center;filter:drop-shadow(3px 4px 0 rgba(31,59,51,.35))}
.L{display:inline-flex;align-items:center;justify-content:center;font-weight:900;margin:0 1px;line-height:1;font-family:'Fraunces'}
.sp{width:20px}
.sub{font-family:'DM Sans';font-weight:700;color:#1F3B33;text-transform:uppercase}"""


def page(name, body, css):
    p = os.path.join(SRC, f'{name}.html')
    open(p, 'w').write(f'<!doctype html><html><head><meta charset="utf-8">{FONT}<style>{STYLE}{css}</style></head><body>{body}</body></html>')
    return p


def render(name, w, h, scale=2):
    subprocess.run(['zsh', RENDER, os.path.join(SRC, f'{name}.html'), os.path.join(OUT, f'{name}.png'), str(w), str(h)], env={**os.environ, 'SCALE': str(scale)}, check=True)


def header(name, text, sub, seed):
    w = min(52, int(650 / len(text)) - 2)
    page(f'h-{name}', f'<div class="row">{letters(text, seed, w)}</div><div class="sub">{sub}</div>',
         f"body{{width:700px;height:170px;{BG};display:flex;flex-direction:column;align-items:center;justify-content:center}}.sub{{font-size:15px;letter-spacing:3px;margin-top:14px}}")
    render(f'h-{name}', 700, 170)


def strip(name, title, items):
    """items: (src image in devpost/src, crop top %, caption)"""
    n = len(items); w = (700 - 36 - (n - 1) * 14) // n
    cells = ''.join(f'<figure><div class="ph"><img src="{i}" style="margin-top:-{c}%"></div><figcaption>{html.escape(cap)}</figcaption></figure>' for i, c, cap in items)
    page(name, (f'<h2>{html.escape(title)}</h2>' if title else '') + f'<div class="r">{cells}</div>',
         f"body{{{BG};color:#1F3B33;font-family:'DM Sans';width:700px;padding:16px 18px 18px}}h2{{font-size:18px;margin:0 0 12px}}.r{{display:flex;gap:14px}}figure{{width:{w}px}}"
         f".ph{{width:{w}px;height:{int(w*1.78)}px;overflow:hidden;border:3px solid #1F3B33;border-radius:14px;background:#fff;box-shadow:4px 4px 0 rgba(31,59,51,.25)}}.ph img{{width:100%;display:block}}"
         "figcaption{font-size:12.5px;line-height:1.3;margin-top:8px;font-weight:700}")
    render(name, 700, int(w * 1.78) + 90)


def gif_frames(frames):
    for i, (img, crop, cap) in enumerate(frames):
        dots = ''.join('<i class="on"></i>' if j <= i else '<i></i>' for j in range(len(frames)))
        page(f'gif{i}', f'<div class="ph"><img src="{img}" style="margin-top:-{crop}%"></div><div><h3>{html.escape(cap)}</h3><div class="dots">{dots}</div><p>Real screens from r/DoodleAtlas.</p></div>',
             f"body{{width:700px;height:440px;{BG};display:flex;align-items:center;gap:26px;padding:0 34px;font-family:'Fraunces';color:#1F3B33}}"
             ".ph{flex:none;width:250px;height:400px;overflow:hidden;border:3px solid #1F3B33;border-radius:16px;background:#fff;box-shadow:5px 5px 0 rgba(31,59,51,.3)}.ph img{width:100%;display:block}"
             "h3{font-size:32px;font-weight:900;line-height:1.08}.dots{display:flex;gap:8px;margin-top:18px}.dots i{width:34px;height:6px;background:#cdbfa6}.dots i.on{background:#B0332A}"
             "p{font-family:'DM Sans';font-size:15px;margin-top:14px;opacity:.8}")
        render(f'gif{i}', 700, 440, 1)
    # 1.6 s per frame, 700 px wide, shared palette: small enough for Devpost (<5 MB)
    ins = sum([['-loop', '1', '-t', '1.6', '-i', os.path.join(OUT, f'gif{i}.png')] for i in range(len(frames))], [])
    fc = ''.join(f'[{i}:v]' for i in range(len(frames))) + f'concat=n={len(frames)}:v=1:a=0,fps=5,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *ins, '-filter_complex', fc, '-loop', '0', os.path.join(OUT, 'paper-lift.gif')], check=True)
    for i in range(len(frames)): os.remove(os.path.join(OUT, f'gif{i}.png'))


def banner():
    # Reddit community banner: 1920x384 (desktop); the middle stays readable when cropped on mobile
    pieces = ''.join(f'<img class="pc" src="cards/{c}.webp" style="left:{x}px;top:{y}px;transform:rotate({r}deg)">' for c, x, y, r in
                     [('france', 70, 40, -8), ('italy', 250, 70, 6)])  # only plates already played: no spoilers
    pieces += '<img class="mas" src="pencil-mascot-sticker.png">'
    page('banner', f'{pieces}<div class="mid"><div class="row">{letters("DOODLE ATLAS", 9, 78)}</div><div class="sub">a new place every day · draw it from memory</div></div>',
         f"body{{width:1920px;height:384px;{BG};position:relative;overflow:hidden}}.mas{{position:absolute;right:120px;top:52px;width:280px;transform:rotate(5deg);filter:drop-shadow(6px 8px 0 rgba(31,59,51,.25))}}.pc{{position:absolute;width:150px;border-radius:8px;box-shadow:6px 8px 0 rgba(31,59,51,.25)}}"
         ".mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.sub{font-size:24px;letter-spacing:5px;margin-top:22px}")
    render('banner', 1920, 384, 1)


def icon():
    page('icon', '<img src="pencil-mascot-sticker.png">',
         f"body{{width:256px;height:256px;background:#B0332A;display:grid;place-items:center}}img{{width:220px;height:220px;object-fit:contain;filter:drop-shadow(3px 4px 0 rgba(31,59,51,.35))}}")
    render('icon', 256, 256, 1)


if __name__ == '__main__':
    import sys
    what = sys.argv[1:] or ['headers', 'strips', 'gif', 'reddit']
    if 'headers' in what:
        header('draw', 'DRAW FROM MEMORY', 'one place a day · one try that counts', 3)
        header('lift', 'THE PAPER LIFT', 'your shape lifts, the real coast inks in', 7)
        header('crowd', "REDDIT'S ITALY", 'every drawing, stacked like tracing paper', 11)
        header('atlas', 'YOUR ATLAS', 'one country card for every day you draw', 5)
        header('daily', 'EVERY DAY', 'numbered plates · a post at 00:01 utc · streaks', 13)
    if 'strips' in what:
        strip('screens-draw', '', [('r-feed-italy.png', 0, 'The feed card: today is Italy, art from the day’s card.'), ('390-02-drawing.png', 0, 'Draw it in the gap. Lift to close the shape.'), ('r-crowd-italy.png', 0, 'Reddit’s Italy: every drawing stacked. ▶ Watch Reddit draw.')])
        strip('screens-atlas', '', [('r-hero-france.png', 0, 'The card is the hero of the result: your real %.'), ('r-atlas.png', 0, 'Your atlas: a hand of cards, one per day drawn.'), ('r-archive-hub.png', 0, 'Archive plates earn a card and point to today’s live plate.')])
        daily = [('r-feed-france.png', 0, 'No. 1 France, archive: its own card art.'), ('r-feed-italy.png', 0, 'No. 2 Italy, with yesterday’s crowd France.')]
        if os.path.exists(os.path.join(SRC, 'r-feed-texas.png')): daily.append(('r-feed-texas.png', 0, 'No. 3 Texas, posted by the scheduler at 00:01 UTC.'))
        strip('screens-daily', '', daily)
    if 'gif' in what:
        gif_frames([('r-practice-draw.png', 0, '1 · Draw Italy in the gap. One stroke.'), ('r-practice-lift.png', 0, '2 · Check it. Your shape lifts off the page.'),
                    ('r-practice-italy.png', 0, '3 · The real coast inks in: 33%, and what went wrong.'), ('r-hero-italy.png', 0, '4 · The Italy card is yours.')])
    if 'reddit' in what:
        banner(); icon()
