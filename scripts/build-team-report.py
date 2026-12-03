"""Build the team report. Run with a Python environment containing python-docx."""
import re
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'docs/team-13-15/REPORT.md'
OUT = SOURCE.with_name('YaGo_team_report_01-15.docx')


def plain(value):
    return re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', value).replace('`', '').replace('**', '')


def shade(cell, fill):
    prop = OxmlElement('w:shd')
    prop.set(qn('w:fill'), fill)
    cell._tc.get_or_add_tcPr().append(prop)


def table(document, rows):
    grid = document.add_table(rows=0, cols=len(rows[0]))
    grid.style = 'Table Grid'
    grid.autofit = False
    borders = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        border = OxmlElement(f'w:{edge}')
        for key, value in [('val', 'single'), ('sz', '4'), ('color', 'D9D9D9')]:
            border.set(qn('w:' + key), value)
        borders.append(border)
    grid._tbl.tblPr.append(borders)
    widths_by_header = {
        'Участник': [0.7, 1.7, 4.1],
        'Сценарий': [1.6, 2.2, 2.7],
        'Проверка': [1.8, 1.2, 3.5],
    }
    widths = widths_by_header.get(rows[0][0], [6.5 / len(rows[0])] * len(rows[0]))
    for col, width in zip(grid.columns, widths):
        col.width = Inches(width)
    for i, row in enumerate(rows):
        cells = grid.add_row().cells
        for cell, width, value in zip(cells, widths, row):
            cell.width = Inches(width)
            cell.text = plain(value)
            cell.vertical_alignment = 1
            for p in cell.paragraphs:
                p.paragraph_format.space_after = Pt(5)
                p.paragraph_format.space_before = Pt(5)
                for run in p.runs:
                    run.font.size = Pt(10)
                    if i == 0:
                        run.bold = True
                        run.font.color.rgb = RGBColor(255, 255, 255)
            shade(cell, '243C51' if i == 0 else ('F1F4F6' if i % 2 else 'FFFFFF'))
        no_split = OxmlElement('w:cantSplit')
        grid.rows[-1]._tr.get_or_add_trPr().append(no_split)
        if i == 0:
            grid.rows[-1]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
    document.add_paragraph().paragraph_format.space_after = Pt(2)


def main():
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = section.bottom_margin = Inches(0.8)
    section.left_margin = section.right_margin = Inches(1)
    normal = doc.styles['Normal']
    normal.font.name = 'Calibri'
    normal.font.size = Pt(11)
    normal.paragraph_format.line_spacing = 1.12
    normal.paragraph_format.space_after = Pt(7)
    for name, size in [('Title', 24), ('Heading 1', 16), ('Heading 2', 13)]:
        style = doc.styles[name]
        style.font.name = 'Calibri'
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor(0, 0, 0)
    header = section.header.paragraphs[0]
    header.text = 'YaGo  |  Общая команда  |  Недели 1–15'
    header.style = 'Caption'
    for run in header.runs:
        run.font.color.rgb = RGBColor(70, 70, 70)
    footer = section.footer.paragraphs[0]
    footer.alignment = 2
    footer.add_run('Страница ')
    field = OxmlElement('w:fldSimple')
    field.set(qn('w:instr'), 'PAGE')
    footer._p.append(field)
    lines = SOURCE.read_text(encoding='utf-8').splitlines()
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        if not line:
            index += 1
            continue
        if line.startswith('|'):
            rows = []
            while index < len(lines) and lines[index].strip().startswith('|'):
                cols = [x.strip() for x in lines[index].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', c) for c in cols):
                    rows.append(cols)
                index += 1
            table(doc, rows)
            continue
        if line.startswith('# '):
            doc.add_paragraph(plain(line[2:]), 'Title')
        elif line.startswith('## '):
            doc.add_paragraph(plain(line[3:]), 'Heading 1')
        elif line.startswith('### '):
            doc.add_paragraph(plain(line[4:]), 'Heading 2')
        else:
            doc.add_paragraph(plain(line))
        index += 1
    # Append current results to the same document so the report is self contained.
    checks = SOURCE.with_name('CHECKS.md')
    if checks.exists():
        doc.add_page_break()
        doc.add_paragraph('Приложение Протокол проверок', 'Heading 1')
        for block in checks.read_text(encoding='utf-8').split('\n\n'):
            if block.startswith('|'):
                rows = [[c.strip() for c in row.strip().strip('|').split('|')] for row in block.splitlines()]
                rows = [r for r in rows if not all(re.fullmatch(r':?-+:?', c) for c in r)]
                table(doc, rows)
            elif block and not block.startswith('# '):
                doc.add_paragraph(plain(block.lstrip('# ')))
    doc.core_properties.title = 'Общий отчёт команды YaGo за недели с 1 по 15'
    doc.core_properties.author = 'Команда YaGo'
    # Remove border residue from the default Word title and base styles.
    for owner in (doc.styles.element, doc.element):
        for border in owner.xpath('.//w:pBdr'):
            border.getparent().remove(border)
    doc.save(OUT)
    print(OUT)


if __name__ == '__main__':
    main()
