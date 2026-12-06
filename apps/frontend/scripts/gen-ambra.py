#!/usr/bin/env python3
"""
Genera src/theme-ambra-auto.css: per ogni regola dei fogli di stile che dipinge una superficie chiara
o un testo scuro con colori scritti a mano, la stessa regola sotto html.theme-ambra con i colori della notte.
Le variabili (--ink, --surface…) le cambia già theme-ambra.css: qui si coprono solo i colori scritti a mano.

Uso: python3 scripts/gen-ambra.py   (serve tinycss2: pip install tinycss2)
Rigeneralo quando cambi i colori nei fogli di stile.
"""
import pathlib, re, sys
import tinycss2

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'src'
OUT = ROOT / 'theme-ambra-auto.css'
SKIP_FILES = {'theme-ambra.css', 'theme-ambra-auto.css', 'guest.css', 'fairy-os.css', 'pathGames.css', 'chest.css'}
# Parti già scure, o carta che resta carta (il diario è un quaderno vero).
SKIP_SELECTORS = re.compile(r'fairy|guest|pergamena|path-game|diary-book|diary-page|diary-spread|chest|crisis-card|tarot-card-face|theme-crema|home-medal|fountain')
# L'ordine in cui il browser li carica (main.tsx), poi quelli dei componenti.
ORDER = ['styles.css', 'styles-journal.css', 'theme.css', 'os.css']

BG_PROPS = {'background', 'background-color', 'background-image'}
TEXT_PROPS = {'color', 'fill', 'caret-color'}
LINE_PROPS = {'border', 'border-color', 'border-top', 'border-bottom', 'border-left', 'border-right', 'border-top-color', 'border-bottom-color', 'outline-color', 'stroke'}

COLOR = re.compile(r'#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\(\s*[\d.]+\s*[, ]\s*[\d.]+\s*[, ]\s*[\d.]+\s*(?:[,/]\s*[\d.]+%?\s*)?\)|\bwhite\b')

def parse(c):
    c = c.strip().lower()
    if c == 'white':
        return 255, 255, 255, 1.0
    if c.startswith('#'):
        h = c[1:]
        if len(h) in (3, 4):
            h = ''.join(ch * 2 for ch in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return r, g, b, a
    nums = re.findall(r'[\d.]+%?', c)
    r, g, b = (float(n) for n in nums[:3])
    a = 1.0
    if len(nums) > 3:
        a = float(nums[3][:-1]) / 100 if nums[3].endswith('%') else float(nums[3])
    return r, g, b, a

def lum(r, g, b):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)

def fmt(r, g, b, a):
    return f'rgba({round(r)}, {round(g)}, {round(b)}, {round(a, 3)})' if a < 1 else f'#{round(r):02x}{round(g):02x}{round(b):02x}'

def dark_surface(c):
    r, g, b, a = parse(c)
    L = lum(r, g, b)
    if L < 0.55:
        return None
    chroma = max(r, g, b) - min(r, g, b)
    if chroma > 45 and L < 0.75:
        # Un oro vero (accenti, punti accesi): sul buio brilla così com'è.
        return None
    if chroma > 45:
        # Un chiaro dorato (evidenziatori, oro pallido): diventa un velo d'oro sul buio.
        return fmt(243, 216, 149, max(0.06, min(0.22, 0.2 * a)))
    # Carta, vetro, bianco: la stessa trasparenza, ma di notte.
    return fmt(38, 29, 19, a)

def light_text(c):
    r, g, b, a = parse(c)
    L = lum(r, g, b)
    if L > 0.35:
        return None
    if L < 0.06:
        return fmt(246, 231, 196, a)
    return fmt(201, 180, 143, a)

def light_line(c):
    r, g, b, a = parse(c)
    L = lum(r, g, b)
    if L > 0.25:
        if L > 0.8 and a > 0.4:
            return fmt(243, 216, 149, 0.14)
        return None
    return fmt(243, 216, 149, min(0.35, max(0.1, a * 1.4)))

def convert(prop, value):
    fn = dark_surface if prop in BG_PROPS else light_text if prop in TEXT_PROPS else light_line if prop in LINE_PROPS else None
    if not fn or 'var(' in value or 'url(' in value:
        return None
    changed = False
    def sub(m):
        nonlocal changed
        out = fn(m.group(0))
        if out is None:
            return m.group(0)
        changed = True
        return out
    new = COLOR.sub(sub, value)
    return new if changed else None

def scope(selector):
    out = []
    for part in selector.split(','):
        s = part.strip()
        if not s or SKIP_SELECTORS.search(s):
            continue
        if s.startswith(':root'):
            s = 'html.theme-ambra' + s[5:]
        elif re.match(r'html\b', s):
            s = 'html.theme-ambra' + s[4:]
        else:
            s = 'html.theme-ambra ' + s
        out.append(s)
    return ',\n'.join(out)

GROUP = {p: 'background' for p in BG_PROPS}

def rules(nodes, sink, media=None):
    for node in nodes:
        if node.type == 'qualified-rule':
            sel = tinycss2.serialize(node.prelude).strip()
            if sel.startswith(('from', 'to')) or re.match(r'^[\d.]+%', sel):
                continue
            decls = tinycss2.parse_declaration_list(node.content, skip_whitespace=True, skip_comments=True)
            for part in sel.split(','):
                part = ' '.join(part.split())
                scoped = scope(part)
                if not scoped:
                    continue
                for d in decls:
                    if d.type != 'declaration':
                        continue
                    prop = d.lower_name
                    val = tinycss2.serialize(d.value).strip()
                    # Vale l'ultima dichiarazione per selettore e proprietà: se non è da convertire, non si scrive niente.
                    sink[(media, part, GROUP.get(prop, prop))] = (scoped, prop, convert(prop, val), d.important)
        elif node.type == 'at-rule' and node.lower_at_keyword == 'media' and node.content:
            inner = tinycss2.parse_rule_list(node.content, skip_whitespace=True, skip_comments=True)
            rules(inner, sink, tinycss2.serialize(node.prelude).strip())

def main():
    sink = {}
    files = [f for f in ROOT.rglob('*.css') if f.name not in SKIP_FILES]
    files.sort(key=lambda f: (ORDER.index(f.name) if f.name in ORDER and f.parent == ROOT else len(ORDER), str(f)))
    for f in files:
        rules(tinycss2.parse_stylesheet(f.read_text(), skip_whitespace=True, skip_comments=True), sink)
    blocks = {}
    for (media, _part, _g), (scoped, prop, new, important) in sink.items():
        if new:
            blocks.setdefault((media, scoped), []).append(f'  {prop}: {new}{" !important" if important else ""};')
    lines = ['/* Generato da scripts/gen-ambra.py: non modificarlo a mano. Le correzioni vanno in theme-ambra.css. */', '']
    for (media, scoped), body in blocks.items():
        block = f'{scoped} {{\n' + '\n'.join(body) + '\n}'
        lines.append(f'@media {media} {{\n{block}\n}}' if media else block)
    OUT.write_text('\n'.join(lines) + '\n')
    print(f'{OUT.name}: {len(blocks)} regole')

main()
