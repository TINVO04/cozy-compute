"""Build a styled Word document from a design Markdown file.

Usage: python tools/docs/md_to_docx.py <input.md> <output.docx>

Supports the subset of Markdown used in docs/design: headings, paragraphs,
bullet / numbered lists, pipe tables, fenced code, blockquotes, **bold** and `code`.
"""

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BODY_FONT = 'Calibri'
CODE_FONT = 'Consolas'
INK = RGBColor(0x1F, 0x23, 0x2B)
ACCENT = RGBColor(0x8B, 0x1E, 0x2D)
ACCENT_HEX = '8B1E2D'
MUTED = RGBColor(0x6B, 0x72, 0x80)
HEAD_FILL = '2A2438'
BAND_FILL = 'F6F3F4'
CODE_FILL = 'F3F4F6'
CALLOUT_FILL = 'FBF1F2'
BORDER_HEX = 'D1D5DB'
CONTENT_WIDTH_CM = 17.0

INLINE_RE = re.compile(r'(`[^`]+`|\*\*.+?\*\*)')


def set_fonts(target, name):
    """Apply a font to a style or run, including complex-script and East Asian slots."""
    target.font.name = name
    r_pr = target.element.get_or_add_rPr()
    r_fonts = r_pr.find(qn('w:rFonts'))
    if r_fonts is None:
        r_fonts = OxmlElement('w:rFonts')
        r_pr.insert(0, r_fonts)
    for attr in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        r_fonts.set(qn(attr), name)


def shade(pr_element, fill):
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    pr_element.append(shd)


def paragraph_border(p_pr, sides, color, size=8, space=4):
    borders = OxmlElement('w:pBdr')
    for side in sides:
        el = OxmlElement(f'w:{side}')
        el.set(qn('w:val'), 'single')
        el.set(qn('w:sz'), str(size))
        el.set(qn('w:space'), str(space))
        el.set(qn('w:color'), color)
        borders.append(el)
    p_pr.append(borders)


def ensure_style(doc, name, base=None, kind=WD_STYLE_TYPE.PARAGRAPH):
    try:
        style = doc.styles[name]
    except KeyError:
        style = doc.styles.add_style(name, kind)
    if base:
        style.base_style = doc.styles[base]
    return style


def configure_styles(doc):
    normal = doc.styles['Normal']
    set_fonts(normal, BODY_FONT)
    normal.font.size = Pt(11)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.2

    title = doc.styles['Title']
    set_fonts(title, BODY_FONT)
    title.font.size = Pt(30)
    title.font.bold = True
    title.font.color.rgb = ACCENT
    title.paragraph_format.space_after = Pt(6)

    subtitle = doc.styles['Subtitle']
    set_fonts(subtitle, BODY_FONT)
    subtitle.font.size = Pt(15)
    subtitle.font.italic = False
    subtitle.font.color.rgb = MUTED
    subtitle.paragraph_format.space_after = Pt(24)

    specs = {
        'Heading 1': (18, ACCENT, 22, 8),
        'Heading 2': (14, INK, 16, 6),
        'Heading 3': (12, MUTED, 12, 4),
    }
    for name, (size, color, before, after) in specs.items():
        style = doc.styles[name]
        set_fonts(style, BODY_FONT)
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
    paragraph_border(doc.styles['Heading 1'].element.get_or_add_pPr(), ['bottom'], ACCENT_HEX, 8, 3)

    for name in ('List Bullet', 'List Bullet 2'):
        style = doc.styles[name]
        set_fonts(style, BODY_FONT)
        style.paragraph_format.space_after = Pt(3)

    numbered = ensure_style(doc, 'Numbered Item', 'Normal')
    numbered.paragraph_format.left_indent = Cm(0.9)
    numbered.paragraph_format.first_line_indent = Cm(-0.6)
    numbered.paragraph_format.space_after = Pt(3)

    code = ensure_style(doc, 'Code Block', 'Normal')
    set_fonts(code, CODE_FONT)
    code.font.size = Pt(8.5)
    code.paragraph_format.line_spacing = 1.0
    code.paragraph_format.space_before = Pt(4)
    code.paragraph_format.space_after = Pt(10)
    code.paragraph_format.left_indent = Cm(0.2)
    code_ppr = code.element.get_or_add_pPr()
    paragraph_border(code_ppr, ['top', 'left', 'bottom', 'right'], BORDER_HEX, 4, 6)
    shade(code_ppr, CODE_FILL)

    callout = ensure_style(doc, 'Callout', 'Normal')
    callout.paragraph_format.left_indent = Cm(0.4)
    callout.paragraph_format.space_after = Pt(2)
    callout_ppr = callout.element.get_or_add_pPr()
    paragraph_border(callout_ppr, ['left'], ACCENT_HEX, 24, 8)
    shade(callout_ppr, CALLOUT_FILL)

    inline_code = ensure_style(doc, 'Inline Code', kind=WD_STYLE_TYPE.CHARACTER)
    set_fonts(inline_code, CODE_FONT)
    inline_code.font.size = Pt(9.5)
    inline_code.font.color.rgb = ACCENT

    cell = ensure_style(doc, 'Table Text', 'Normal')
    cell.font.size = Pt(9.5)
    cell.paragraph_format.space_after = Pt(0)
    cell.paragraph_format.line_spacing = 1.1

    toc_heading = ensure_style(doc, 'Contents Title', 'Normal')
    toc_heading.font.size = Pt(18)
    toc_heading.font.bold = True
    toc_heading.font.color.rgb = ACCENT
    toc_heading.paragraph_format.space_after = Pt(12)

    for level, indent, bold in ((1, 0, True), (2, 0.6, False)):
        toc = ensure_style(doc, f'TOC {level}', 'Normal')
        toc.font.bold = bold
        toc.font.size = Pt(11 if level == 1 else 10)
        toc.paragraph_format.left_indent = Cm(indent)
        toc.paragraph_format.space_after = Pt(2 if level == 2 else 3)
        toc.paragraph_format.space_before = Pt(6 if level == 1 else 0)


def add_inline(paragraph, text):
    """Add text with **bold** and `code` spans as separate runs."""
    for part in INLINE_RE.split(text):
        if not part:
            continue
        if part.startswith('`') and part.endswith('`'):
            paragraph.add_run(part[1:-1], style='Inline Code')
        elif part.startswith('**') and part.endswith('**'):
            add_inline_bold(paragraph, part[2:-2])
        else:
            paragraph.add_run(part.replace('\\*', '*').replace('\\_', '_'))


def add_inline_bold(paragraph, text):
    for part in re.split(r'(`[^`]+`)', text):
        if not part:
            continue
        if part.startswith('`'):
            run = paragraph.add_run(part[1:-1], style='Inline Code')
        else:
            run = paragraph.add_run(part)
        run.bold = True


def plain(text):
    return re.sub(r'[`*\\]', '', text)


def add_field(paragraph, instruction):
    for kind, payload in (('begin', None), (None, instruction), ('end', None)):
        run = paragraph.add_run()
        if kind:
            el = OxmlElement('w:fldChar')
            el.set(qn('w:fldCharType'), kind)
        else:
            el = OxmlElement('w:instrText')
            el.set(qn('xml:space'), 'preserve')
            el.text = payload
        run._r.append(el)


def field_char(paragraph, kind):
    el = OxmlElement('w:fldChar')
    el.set(qn('w:fldCharType'), kind)
    paragraph.add_run()._r.append(el)


def add_toc(doc, headings):
    """Insert a real TOC field whose cached result lists the headings.

    Word shows the cached entries immediately; updating the field adds page numbers.
    """
    entries = [(lvl, text) for lvl, text in headings if lvl <= 2]
    for index, (level, text) in enumerate(entries):
        p = doc.add_paragraph(style=f'TOC {level}')
        if index == 0:
            field_char(p, 'begin')
            instr = OxmlElement('w:instrText')
            instr.set(qn('xml:space'), 'preserve')
            instr.text = ' TOC \\o "1-2" \\h \\z \\u '
            p.add_run()._r.append(instr)
            field_char(p, 'separate')
        p.add_run(text)
        if index == len(entries) - 1:
            field_char(p, 'end')


def set_cell_margins(table, top=70, bottom=70, left=110, right=110):
    tbl_pr = table._tbl.tblPr
    margins = OxmlElement('w:tblCellMar')
    for side, value in (('top', top), ('left', left), ('bottom', bottom), ('right', right)):
        el = OxmlElement(f'w:{side}')
        el.set(qn('w:w'), str(value))
        el.set(qn('w:type'), 'dxa')
        margins.append(el)
    tbl_pr.append(margins)


def set_table_borders(table, color=BORDER_HEX):
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement('w:tblBorders')
    for side in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        el = OxmlElement(f'w:{side}')
        el.set(qn('w:val'), 'single')
        el.set(qn('w:sz'), '4')
        el.set(qn('w:space'), '0')
        el.set(qn('w:color'), color)
        borders.append(el)
    tbl_pr.append(borders)


def column_widths(rows):
    """Share the page width by content length, never narrower than a column's longest word."""
    cols = len(rows[0])
    cells = [[plain(r[c]) if c < len(r) else '' for r in rows] for c in range(cols)]
    weights = [min(max(max(len(t) for t in col), 6), 46) for col in cells]
    floors = []
    for col in cells:
        longest = max(len(t) for t in col)
        word = max(len(w) for t in col for w in (t.split() or ['']))
        floors.append((longest if longest <= 14 else word) * 0.21 + 0.6)
    widths = [CONTENT_WIDTH_CM * w / sum(weights) for w in weights]
    for _ in range(cols):
        short = [c for c in range(cols) if widths[c] < floors[c]]
        if not short:
            break
        fixed = {c for c in range(cols) if widths[c] <= floors[c]}
        for c in short:
            widths[c] = floors[c]
        free = [c for c in range(cols) if c not in fixed]
        spare = CONTENT_WIDTH_CM - sum(widths[c] for c in fixed)
        total = sum(weights[c] for c in free)
        if not free or spare <= 0:
            break
        for c in free:
            widths[c] = spare * weights[c] / total
    return widths


def add_table(doc, rows):
    cols = len(rows[0])
    table = doc.add_table(rows=len(rows), cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)
    set_cell_margins(table)
    widths = column_widths(rows)
    for r_index, row in enumerate(rows):
        tr = table.rows[r_index]._tr
        tr_pr = tr.get_or_add_trPr()
        tr_pr.append(OxmlElement('w:cantSplit'))
        if r_index == 0:
            tr_pr.append(OxmlElement('w:tblHeader'))
        for c_index in range(cols):
            cell = table.cell(r_index, c_index)
            cell.width = Cm(widths[c_index])
            p = cell.paragraphs[0]
            p.style = doc.styles['Table Text']
            text = row[c_index] if c_index < len(row) else ''
            if r_index == 0:
                run = p.add_run(plain(text))
                run.bold = True
                run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                shade(cell._tc.get_or_add_tcPr(), HEAD_FILL)
            else:
                add_inline(p, text)
                if r_index % 2 == 0:
                    shade(cell._tc.get_or_add_tcPr(), BAND_FILL)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(4)


def add_code(doc, lines):
    p = doc.add_paragraph(style='Code Block')
    p.paragraph_format.keep_together = True
    for index, line in enumerate(lines):
        run = p.add_run(line)
        if index < len(lines) - 1:
            run.add_break(WD_BREAK.LINE)


def split_row(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def is_separator(line):
    return bool(re.match(r'^\s*\|?[\s:|-]+\|?\s*$', line)) and '-' in line


def parse(md_text):
    """Turn Markdown into a list of (kind, payload) blocks."""
    lines = md_text.splitlines()
    blocks = []
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped or stripped == '---':
            i += 1
            continue
        if stripped.startswith('```'):
            body = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith('```'):
                body.append(lines[i])
                i += 1
            blocks.append(('code', body))
            i += 1
            continue
        heading = re.match(r'^(#{1,4})\s+(.*)$', stripped)
        if heading:
            blocks.append(('heading', (len(heading.group(1)), heading.group(2))))
            i += 1
            continue
        if stripped.startswith('|') and i + 1 < len(lines) and is_separator(lines[i + 1]):
            rows = [split_row(stripped)]
            i += 2
            while i < len(lines) and lines[i].strip().startswith('|'):
                rows.append(split_row(lines[i]))
                i += 1
            blocks.append(('table', rows))
            continue
        if stripped.startswith('>'):
            quote = []
            while i < len(lines) and lines[i].strip().startswith('>'):
                quote.append(lines[i].strip().lstrip('>').strip())
                i += 1
            blocks.append(('quote', quote))
            continue
        bullet = re.match(r'^(\s*)[-*]\s+(.*)$', line)
        if bullet:
            blocks.append(('bullet', (len(bullet.group(1)) // 2, bullet.group(2))))
            i += 1
            continue
        numbered = re.match(r'^\s*(\d+)\.\s+(.*)$', line)
        if numbered:
            blocks.append(('numbered', (numbered.group(1), numbered.group(2))))
            i += 1
            continue
        para = [stripped]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(
            r'^(\s*[-*]\s|\s*\d+\.\s|#{1,4}\s|\||>|```|---)', lines[i]
        ):
            para.append(lines[i].strip())
            i += 1
        blocks.append(('para', ' '.join(para)))
    return blocks


def add_header_footer(section, title):
    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = header.add_run(title)
    run.font.size = Pt(8.5)
    run.font.color.rgb = MUTED

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for text, field in (('Trang ', 'PAGE'), (' / ', 'NUMPAGES')):
        run = footer.add_run(text)
        run.font.size = Pt(8.5)
        run.font.color.rgb = MUTED
        add_field(footer, field)
    for run in footer.runs:
        run.font.size = Pt(8.5)
        run.font.color.rgb = MUTED


def build(md_path, docx_path):
    blocks = parse(Path(md_path).read_text(encoding='utf-8'))
    doc = Document()
    configure_styles(doc)

    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.left_margin = section.right_margin = Cm(2)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2)
    section.different_first_page_header_footer = True

    full_title = blocks[0][1][1] if blocks and blocks[0][0] == 'heading' else Path(md_path).stem
    name, _, tagline = full_title.partition(' — ')
    body = blocks[1:] if blocks and blocks[0][0] == 'heading' else blocks

    doc.core_properties.title = full_title
    doc.core_properties.author = 'Cozy Compute'
    doc.core_properties.subject = 'Game Design Document'
    doc.core_properties.language = 'vi-VN'

    for _ in range(6):
        doc.add_paragraph()
    label = doc.add_paragraph()
    run = label.add_run('TÀI LIỆU THIẾT KẾ GAME')
    run.bold = True
    run.font.size = Pt(10)
    run.font.color.rgb = MUTED
    doc.add_paragraph(name, style='Title')
    if tagline:
        doc.add_paragraph(tagline, style='Subtitle')
    if body and body[0][0] == 'quote':
        for line in body[0][1]:
            add_inline(doc.add_paragraph(style='Callout'), line)
        body = body[1:]
    doc.add_page_break()

    headings = [(lvl - 1, plain(text)) for kind, payload in body if kind == 'heading' for lvl, text in [payload]]
    doc.add_paragraph('Mục lục', style='Contents Title')
    add_toc(doc, headings)
    doc.add_page_break()

    for kind, payload in body:
        if kind == 'heading':
            level, text = payload
            doc.add_heading(plain(text), level=max(1, min(level - 1, 3)))
        elif kind == 'para':
            add_inline(doc.add_paragraph(), payload)
        elif kind == 'bullet':
            depth, text = payload
            add_inline(doc.add_paragraph(style='List Bullet 2' if depth else 'List Bullet'), text)
        elif kind == 'numbered':
            number, text = payload
            p = doc.add_paragraph(style='Numbered Item')
            p.add_run(f'{number}.  ').bold = True
            add_inline(p, text)
        elif kind == 'table':
            add_table(doc, payload)
        elif kind == 'code':
            add_code(doc, payload)
        elif kind == 'quote':
            for line in payload:
                add_inline(doc.add_paragraph(style='Callout'), line)

    add_header_footer(section, name)
    doc.save(docx_path)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2])
