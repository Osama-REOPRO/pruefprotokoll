#!/usr/bin/env python3
"""Baut das Feldhandbuch (Markdown) in die Web-App ein – auf Deutsch und Englisch.

Aufruf:  python3 tools/build-guide.py

Quellen (Obsidian-Markdown, Dateinamen in beiden Ordnern gleich):
- guide/src/     deutsche Fassung
- guide/src-en/  englische Fassung, gleicher Aufbau (gleiche Überschriften an gleicher Stelle)

Ergebnis:
- guide/data.js     PAGES + INDEX (deutsch)
- guide/data-en.js  PAGES + INDEX (englisch)

Die englischen Überschriften bekommen dieselben IDs wie die deutschen (nach Reihenfolge), damit
Sprungziele (#/handbuch/<seite>/<id>) und die 📖-Links der Checkliste in beiden Sprachen gleich sind.
Bilder liegen fertig in guide/img/*.webp.

Benötigt: pip install markdown
"""
import html
import json
import re
import struct
import sys
import unicodedata
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'guide'

# Nummer, Seiten-ID (#/handbuch/<id>), Kurzname DE / EN, Kurzbeschreibung DE / EN
PAGES = [
    ('00', 'start', 'Übersicht', 'Overview', '', ''),
    ('01', 'grundlagen', 'Grundlagen', 'Basics',
     'Formular ausfüllen, Sicherheit, Vorschriften, Kraftgrenzen',
     'Filling in the form, safety, rules, force limits'),
    ('02', 'tortypen', 'Tortypen', 'Gate types',
     'Roll-, Sektional-, Schiebe- und Feuerschutztore mit Zeichnungen',
     'Rolling, sectional, sliding and fire gates with drawings'),
    ('03', 'tore', 'Formular 1 – Tore', 'Form 1 – Gates',
     'Jeder Prüfpunkt von Formular 1', 'Every item of Form 1'),
    ('04', 'tueren', 'Formular 2 – Türen', 'Form 2 – Doors',
     'Jeder Prüfpunkt von Formular 2', 'Every item of Form 2'),
    ('05', 'beispiele', 'Beispiele', 'Examples',
     'Echte ausgefüllte Formulare erklärt', 'Real filled-in forms decoded'),
    ('06', 'maengel', 'Mängel-Formulierungen', 'Defect wording',
     'Fertige Sätze für die Bemerkungen', 'Ready-made sentences for the remarks'),
    ('07', 'glossar', 'Glossar', 'Glossary',
     'Abkürzungen und Fachbegriffe', 'Abbreviations and jargon'),
    ('08', 'links', 'Handbücher und Links', 'Manuals and links',
     'Herstelleranleitungen mit echten Fotos', 'Manufacturer manuals with real photos'),
]


def slug(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = s.replace('ß', 'ss')
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'x'


def img_name(src):
    return Path(src).stem + '.webp'


def webp_size(path):
    """Breite und Höhe aus dem WebP-Kopf (ohne Pillow)."""
    b = path.read_bytes()[:40]
    if b[:4] != b'RIFF' or b[8:12] != b'WEBP':
        return None
    kind = b[12:16]
    if kind == b'VP8 ':
        w, h = struct.unpack('<HH', b[26:30])
        return w & 0x3FFF, h & 0x3FFF
    if kind == b'VP8L':
        n = struct.unpack('<I', b[21:25])[0]
        return (n & 0x3FFF) + 1, ((n >> 14) & 0x3FFF) + 1
    if kind == b'VP8X':
        return (int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1)
    return None


def build(lang, src, sizes, ids=None):
    """Baut alle Seiten einer Sprache. ids: {Seiten-ID: [Überschrift-IDs]} der deutschen Fassung."""
    en = lang == 'en'
    notes = {}
    for num, pid, sde, sen, dde, den in PAGES:
        f = next(src.glob(f'{num} *.md'))
        notes[f.stem] = (pid, sen if en else sde, den if en else dde, f)

    def page_of(name):
        name = name.strip()
        if name in notes:
            return notes[name][0]
        for k, v in notes.items():  # tolerant: nur Nummer oder Titel
            if k.split(' ', 1)[-1] == name or k.startswith(name):
                return v[0]
        return None

    def wikilink(m):
        target, text = m.group(1), m.group(2)
        page, _, anchor = target.partition('#')
        pid = page_of(page) if page else None
        anchor = anchor.lstrip('^')
        anchor = anchor if re.match(r'^abb-\d+$', anchor) else (slug(anchor) if anchor else '')
        label = text or (anchor and target) or page
        if not pid:
            return html.escape(label)
        href = f'#/handbuch/{pid}' + (f'/{anchor}' if anchor else '')
        return f'<a href="{href}">{html.escape(label)}</a>'

    def embed(m):
        name, opt, block = m.group(1), m.group(2), m.group(3)
        w, h = sizes.get(img_name(name), (None, None))
        fid = f' id="{block}"' if block else ''
        dims = f' width="{w}" height="{h}"' if w else ''
        cls = 'gfig photo' if opt else 'gfig'
        return (f'<figure class="{cls}"{fid}><img src="guide/img/{img_name(name)}"{dims} '
                f'loading="lazy" alt="{html.escape(Path(name).stem)}" data-zoom></figure>')

    out_pages, index, out_ids = [], [], {}
    for stem, (pid, short, desc, f) in notes.items():
        text = f.read_text(encoding='utf-8')
        text = re.sub(r'\A---\n.*?\n---\n', '', text, flags=re.S)
        title_m = re.search(r'^# (.+)$', text, flags=re.M)
        title = title_m.group(1).strip() if title_m else short

        # Callouts  > [!info] Titel  ->  <div class="callout info">
        def callout(m):
            kind, ctitle, body = m.group(1).lower(), m.group(2).strip(), m.group(3)
            body = re.sub(r'^> ?', '', body, flags=re.M)
            t = f'<p class="callout-t">{html.escape(ctitle)}</p>\n' if ctitle else ''
            return f'<div class="callout {kind}" markdown="1">\n{t}\n{body}\n</div>\n'
        text = re.sub(r'^> \[!(\w+)\][+-]?(.*)\n((?:>.*\n?)*)', callout, text, flags=re.M)

        text = re.sub(r'!\[\[([^\]|]+)(?:\|([^\]]*))?\]\](?:[ \t]*\^([\w-]+))?', embed, text)
        text = re.sub(r'\[\[([^\]|]+)(?:\|([^\]]*))?\]\]', wikilink, text)

        md = markdown.Markdown(extensions=['tables', 'md_in_html', 'sane_lists'])
        body = md.convert(text)

        # Überschriften mit IDs versehen (für Sprungziele und Suche)
        seen, cur, mine = {}, {'h2': '', 'h3': ''}, []
        given = (ids or {}).get(pid)

        def head(m):
            lvl, inner = m.group(1), m.group(2)
            plain = html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
            if lvl == '1':
                return f'<h1>{inner}</h1>'
            if given is not None:
                hid = given[len(mine)]
            else:
                hid = slug(plain)
                seen[hid] = seen.get(hid, 0) + 1
                if seen[hid] > 1:
                    hid += f'-{seen[hid]}'
            mine.append(hid)
            if lvl in ('2', '3'):
                cur['h' + lvl] = plain
                if lvl == '2':
                    cur['h3'] = ''
            index.append({'p': pid, 'a': hid, 't': plain, 'l': int(lvl),
                          's': cur['h3'] or cur['h2'] if lvl == '4' else ''})
            return f'<h{lvl} id="{hid}">{inner}</h{lvl}>'
        body = re.sub(r'<h([1-6])>(.*?)</h\1>', head, body)
        if given is not None and len(given) != len(mine):
            sys.exit(f'{lang} {stem}: {len(mine)} Überschriften, deutsch {len(given)} – Aufbau muss gleich sein')
        out_ids[pid] = mine

        # Externe Links in neuem Tab
        body = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', body)
        body = body.replace('<table>', '<div class="gtable"><table>').replace('</table>', '</table></div>')
        # Kursive Zeile direkt unter einer Überschrift als Untertitel
        body = re.sub(r'(</h[1-4]>)\s*<p><em>([^<]*)</em></p>', r'\1\n<p class="gsub">\2</p>', body)

        out_pages.append({'id': pid, 'short': short, 'desc': desc, 'title': title, 'html': body})

    # Volltext je Überschrift: Text bis zur nächsten Überschrift
    for pg in out_pages:
        parts = re.split(r'(<h[2-4] id="[^"]+">)', pg['html'])
        for i in range(1, len(parts), 2):
            hid = re.search(r'id="([^"]+)"', parts[i]).group(1)
            txt = html.unescape(re.sub(r'<[^>]+>', ' ', parts[i + 1]))
            txt = re.sub(r'\s+', ' ', txt).strip()
            for e in index:
                if e['p'] == pg['id'] and e['a'] == hid:
                    e['x'] = txt[:4000]
    return out_pages, index, out_ids


def write(name, pages, index):
    js = ('// Automatisch erzeugt von tools/build-guide.py – nicht von Hand ändern.\n'
          'export const PAGES = ' + json.dumps(pages, ensure_ascii=False) + ';\n'
          'export const INDEX = ' + json.dumps(index, ensure_ascii=False) + ';\n')
    (OUT / name).write_text(js, encoding='utf-8')
    print(name, 'pages', len(pages), 'headings', len(index), len(js.encode()) // 1024, 'KB')


def main():
    sizes = {f.name: webp_size(f) for f in (OUT / 'img').glob('*.webp')}
    de_pages, de_index, ids = build('de', OUT / 'src', sizes)
    en_pages, en_index, _ = build('en', OUT / 'src-en', sizes, ids)
    write('data.js', de_pages, de_index)
    write('data-en.js', en_pages, en_index)


if __name__ == '__main__':
    main()
