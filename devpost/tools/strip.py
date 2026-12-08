# Generic "real screenshots" strip: python3 strip.py out.html bg ink font-css title 'img|caption' ...
import sys,html
out,bg,ink,fontlink,fontfam,title,*items=sys.argv[1:]
n=len(items); w=(700-36-(n-1)*14)//n
cells=''.join(f'''<figure><div class="ph"><img src="{i.split('|')[0]}" style="margin-top:-{(i.split('|')+['0'])[2]}%"></div><figcaption>{html.escape(i.split('|')[1])}</figcaption></figure>''' for i in items)
open(out,'w').write(f'''<!doctype html><html><head><meta charset="utf-8"><link href="{fontlink}" rel="stylesheet"><style>
*{{box-sizing:border-box;margin:0}}body{{background:{bg};color:{ink};font-family:{fontfam};width:700px;padding:16px 18px 18px}}
h2{{font-size:18px;margin:0 0 12px;letter-spacing:.5px}}
.row{{display:flex;gap:14px}}figure{{width:{w}px}}
.ph{{width:{w}px;height:{int(w*1.78)}px;overflow:hidden;border:3px solid {ink};border-radius:14px;background:#fff}}
.ph img{{width:100%;display:block}}
figcaption{{font-size:12px;line-height:1.3;margin-top:8px;font-weight:700}}
</style></head><body><h2>{title}</h2><div class="row">{cells}</div></body></html>''')
