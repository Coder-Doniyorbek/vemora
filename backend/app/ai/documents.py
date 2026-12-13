"""Office/PDF documents for the AI pipeline.

Readers turn customer uploads (PDF, DOCX, XLSX, PPTX) into plain text the model can read.
Renderers turn model output into real files:
  .docx / .pdf  <- Markdown written by the model
  .xlsx         <- JSON spreadsheet spec  {"sheets": [...]}
  .pptx         <- JSON presentation spec {"slides": [...]}
The model never produces binary data itself; everything binary is built here from text, so a
malformed answer can only fail rendering, never smuggle content into the file.
"""

from __future__ import annotations

import io
import json
import os
import re
from dataclasses import dataclass

BINARY_EXTENSIONS = {"docx", "pdf", "xlsx", "pptx"}
MIME_BY_EXT = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "pdf": "application/pdf",
    "md": "text/markdown",
    "txt": "text/plain",
    "csv": "text/csv",
    "json": "application/json",
    "srt": "application/x-subrip",
    "vtt": "text/vtt",
}
READABLE_EXTENSIONS = {"pdf", "docx", "xlsx", "pptx"}
MAX_SHEET_ROWS = 20_000
MAX_SLIDES = 60


class RenderError(Exception):
    pass


def ext_of(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def mime_for(name: str) -> str:
    return MIME_BY_EXT.get(ext_of(name), "text/plain")


# ======================================================================== readers
def extract_text(name: str, data: bytes, limit: int = 200_000) -> str:
    """Best-effort plain text of an uploaded document. Raises ValueError if unreadable."""
    ext = ext_of(name)
    try:
        if ext == "pdf":
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            out, size = [], 0
            for i, page in enumerate(reader.pages):
                t = (page.extract_text() or "").strip()
                out.append(f"--- page {i + 1} ---\n{t}")
                size += len(t)
                if size > limit:
                    break
            text = "\n".join(out)
            if not text.replace("--- page", "").strip(" -0123456789\n"):
                raise ValueError("PDF has no text layer (scanned image)")
            return text[:limit]
        if ext == "docx":
            import docx

            d = docx.Document(io.BytesIO(data))
            parts = [p.text for p in d.paragraphs if p.text.strip()]
            for ti, table in enumerate(d.tables):
                parts.append(f"[table {ti + 1}]")
                for row in table.rows:
                    parts.append(" | ".join(c.text.strip() for c in row.cells))
            return "\n".join(parts)[:limit]
        if ext == "xlsx":
            import openpyxl

            wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            parts = []
            for ws in wb.worksheets:
                parts.append(f"[sheet {ws.title}]")
                for r, row in enumerate(ws.iter_rows(values_only=True)):
                    if r >= 2000:
                        parts.append("... (more rows not shown)")
                        break
                    if any(v is not None for v in row):
                        parts.append(",".join("" if v is None else str(v) for v in row))
            return "\n".join(parts)[:limit]
        if ext == "pptx":
            from pptx import Presentation

            prs = Presentation(io.BytesIO(data))
            parts = []
            for i, slide in enumerate(prs.slides):
                parts.append(f"--- slide {i + 1} ---")
                for shape in slide.shapes:
                    if shape.has_text_frame and shape.text_frame.text.strip():
                        parts.append(shape.text_frame.text)
            return "\n".join(parts)[:limit]
    except ValueError:
        raise
    except Exception as exc:  # corrupted / encrypted documents
        raise ValueError(f"cannot read {ext.upper()} file: {type(exc).__name__}") from None
    raise ValueError(f"unsupported document type: {ext}")


# ================================================================ markdown model
@dataclass
class Block:
    kind: str  # h | p | ul | ol | table | code | quote | hr
    text: str = ""
    level: int = 0
    items: list | None = None


_TABLE_SEP = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$")
_OL = re.compile(r"^\s*\d+[.)]\s+(.*)$")
_UL = re.compile(r"^\s*[-*+•]\s+(.*)$")


def _cells(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [c.strip() for c in line.split("|")]


def parse_markdown(md: str) -> list[Block]:
    lines = md.replace("\r\n", "\n").split("\n")
    blocks: list[Block] = []
    para: list[str] = []
    i = 0

    def flush():
        if para:
            blocks.append(Block("p", " ".join(s.strip() for s in para)))
            para.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if s.startswith("```"):
            flush()
            code = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            blocks.append(Block("code", "\n".join(code)))
        elif not s:
            flush()
        elif m := re.match(r"^(#{1,6})\s+(.*)$", s):
            flush()
            blocks.append(Block("h", m.group(2).strip(" #"), level=len(m.group(1))))
        elif re.match(r"^(-{3,}|\*{3,}|_{3,})$", s):
            flush()
            blocks.append(Block("hr"))
        elif s.startswith("|") and i + 1 < len(lines) and _TABLE_SEP.match(lines[i + 1]):
            flush()
            rows = [_cells(s)]
            i += 2
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(_cells(lines[i]))
                i += 1
            blocks.append(Block("table", items=rows))
            continue
        elif _UL.match(line) or _OL.match(line):
            flush()
            kind = "ul" if _UL.match(line) else "ol"
            pat = _UL if kind == "ul" else _OL
            items = []
            while i < len(lines) and (m := pat.match(lines[i])):
                depth = (len(lines[i]) - len(lines[i].lstrip(" "))) // 2
                items.append((min(depth, 2), m.group(1).strip()))
                i += 1
            blocks.append(Block(kind, items=items))
            continue
        elif s.startswith(">"):
            flush()
            q = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                q.append(lines[i].strip().lstrip("> "))
                i += 1
            blocks.append(Block("quote", " ".join(q)))
            continue
        else:
            para.append(line)
        i += 1
    flush()
    return blocks


_INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`)")


def inline_runs(text: str) -> list[tuple[str, str]]:
    """Split inline markdown into (style, text) runs; style is '', 'b' or 'code'. Italics/links are flattened."""
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1 (\2)", text)
    text = re.sub(r"(?<![*\w])\*([^*\n]+)\*(?![*\w])", r"\1", text)
    text = re.sub(r"(?<![_\w])_([^_\n]+)_(?![_\w])", r"\1", text)
    out = []
    for part in _INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            out.append(("b", part[2:-2]))
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            out.append(("code", part[1:-1]))
        else:
            out.append(("", part))
    return out


def plain(text: str) -> str:
    return "".join(t for _, t in inline_runs(text))


# ===================================================================== renderers
def render(name: str, source: str) -> bytes:
    ext = ext_of(name)
    try:
        if ext == "docx":
            return _docx(source)
        if ext == "pdf":
            return _pdf(source)
        if ext == "xlsx":
            return _xlsx(_load_json(source))
        if ext == "pptx":
            return _pptx(_load_json(source))
    except RenderError:
        raise
    except Exception as exc:
        raise RenderError(f"{ext.upper()} rendering failed: {type(exc).__name__}: {str(exc)[:200]}") from None
    return source.encode()


def _load_json(source: str) -> dict:
    s = source.strip()
    if s.startswith("```"):
        s = s.strip("`")
        s = s[s.find("{"):]
    try:
        data = json.loads(s[s.find("{"): s.rfind("}") + 1] if "{" in s else s)
    except json.JSONDecodeError as e:
        raise RenderError(f"Spec is not valid JSON: {e.msg} (line {e.lineno})") from None
    if not isinstance(data, dict):
        raise RenderError("Spec must be a JSON object")
    return data


# ---------------------------------------------------------------------- DOCX
def _docx(md: str) -> bytes:
    import docx
    from docx.shared import Pt

    d = docx.Document()
    st = d.styles["Normal"]
    st.font.name = "Calibri"
    st.font.size = Pt(11)

    def runs(par, text):
        for style, t in inline_runs(text):
            r = par.add_run(t)
            if style == "b":
                r.bold = True
            elif style == "code":
                r.font.name = "Consolas"

    for b in parse_markdown(md):
        if b.kind == "h":
            d.add_heading(plain(b.text), level=0 if b.level == 1 and not d.paragraphs else min(b.level, 4))
        elif b.kind == "p":
            runs(d.add_paragraph(), b.text)
        elif b.kind in ("ul", "ol"):
            for depth, item in b.items:
                base = "List Bullet" if b.kind == "ul" else "List Number"
                style = base if depth == 0 else f"{base} {min(depth + 1, 3)}"
                runs(d.add_paragraph(style=style), item)
        elif b.kind == "table":
            rows = b.items
            ncols = max(len(r) for r in rows)
            t = d.add_table(rows=len(rows), cols=ncols)
            t.style = "Table Grid"
            for ri, row in enumerate(rows):
                for ci in range(ncols):
                    cell = t.cell(ri, ci)
                    cell.text = ""
                    runs(cell.paragraphs[0], row[ci] if ci < len(row) else "")
                    if ri == 0:
                        for r in cell.paragraphs[0].runs:
                            r.bold = True
        elif b.kind == "code":
            p = d.add_paragraph()
            r = p.add_run(b.text)
            r.font.name = "Consolas"
            r.font.size = Pt(9.5)
        elif b.kind == "quote":
            runs(d.add_paragraph(style="Quote"), b.text)
        elif b.kind == "hr":
            d.add_paragraph("_" * 40)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


# ----------------------------------------------------------------------- PDF
FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu", os.path.join(os.path.dirname(__file__), "fonts")]


def _font_path(fname: str) -> str | None:
    for d in FONT_DIRS:
        p = os.path.join(d, fname)
        if os.path.exists(p):
            return p
    return None


def _pdf(md: str) -> bytes:
    from fpdf import FPDF

    pdf = FPDF(format="A4")
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(True, margin=18)
    reg, bold, mono = _font_path("DejaVuSans.ttf"), _font_path("DejaVuSans-Bold.ttf"), _font_path("DejaVuSansMono.ttf")
    if reg and bold:
        pdf.add_font("Body", "", reg)
        pdf.add_font("Body", "B", bold)
        pdf.add_font("Mono", "", mono or reg)
        body, code, unicode_ok = "Body", "Mono", True
    else:  # no Unicode font installed: fall back to core fonts (Latin-1 only)
        body, code, unicode_ok = "Helvetica", "Courier", False

    def t(s: str) -> str:
        return s if unicode_ok else s.encode("latin-1", "replace").decode("latin-1")

    pdf.add_page()

    def write_runs(text: str, size: float, lh: float):
        for style, part in inline_runs(text):
            if style == "code":
                pdf.set_font(code, "", size - 1)
            else:
                pdf.set_font(body, "B" if style == "b" else "", size)
            pdf.write(lh, t(part))

    for b in parse_markdown(md):
        if b.kind == "h":
            size = {1: 20, 2: 16, 3: 13.5}.get(b.level, 12)
            pdf.ln(3 if b.level > 1 else 1)
            pdf.set_font(body, "B", size)
            pdf.multi_cell(0, size * 0.5, t(plain(b.text)))
            pdf.ln(2)
        elif b.kind == "p":
            write_runs(b.text, 11, 5.6)
            pdf.ln(8)
        elif b.kind in ("ul", "ol"):
            base = pdf.l_margin
            for n, (depth, item) in enumerate(b.items, 1):
                indent = base + 4 + depth * 6
                pdf.set_left_margin(indent + 5)
                pdf.set_x(indent)
                pdf.set_font(body, "", 11)
                pdf.write(5.6, t("•" if b.kind == "ul" and unicode_ok else ("-" if b.kind == "ul" else f"{n}.")) + " ")
                write_runs(item, 11, 5.6)
                pdf.ln(6.5)
                pdf.set_left_margin(base)
            pdf.ln(2)
        elif b.kind == "table":
            rows = b.items
            ncols = max(len(r) for r in rows)
            pdf.set_font(body, "", 9.5)
            with pdf.table(first_row_as_headings=True, line_height=5.5) as table:
                for row in rows:
                    r = table.row()
                    for ci in range(ncols):
                        r.cell(t(plain(row[ci] if ci < len(row) else "")))
            pdf.ln(4)
        elif b.kind == "code":
            pdf.set_font(code, "", 9)
            pdf.set_fill_color(244, 244, 244)
            pdf.multi_cell(0, 4.6, t(b.text), fill=True)
            pdf.ln(3)
        elif b.kind == "quote":
            pdf.set_draw_color(180, 180, 180)
            y = pdf.get_y()
            pdf.set_left_margin(pdf.l_margin + 6)
            pdf.set_x(pdf.l_margin)
            write_runs(b.text, 11, 5.6)
            pdf.ln(7)
            pdf.set_left_margin(pdf.l_margin - 6)
            pdf.line(pdf.l_margin + 2, y, pdf.l_margin + 2, pdf.get_y() - 2)
        elif b.kind == "hr":
            pdf.ln(2)
            pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
            pdf.ln(4)
    return bytes(pdf.output())


# ---------------------------------------------------------------------- XLSX
def _xlsx(spec: dict) -> bytes:
    import openpyxl
    from openpyxl.chart import BarChart, LineChart, PieChart, Reference
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    sheets = spec.get("sheets")
    if not isinstance(sheets, list) or not sheets:
        raise RenderError('Spreadsheet spec needs a non-empty "sheets" list')
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    used = set()
    for si, sh in enumerate(sheets[:20]):
        if not isinstance(sh, dict):
            raise RenderError("Each sheet must be an object")
        name = re.sub(r"[\[\]:*?/\\]", "", str(sh.get("name") or f"Sheet{si + 1}"))[:31] or f"Sheet{si + 1}"
        while name in used:
            name = (name[:28] + f"_{si}")[:31]
        used.add(name)
        ws = wb.create_sheet(name)
        columns = sh.get("columns") or []
        rows = sh.get("rows") or []
        if not isinstance(rows, list) or not isinstance(columns, list):
            raise RenderError(f'Sheet "{name}": "columns" and "rows" must be lists')
        if len(rows) > MAX_SHEET_ROWS:
            raise RenderError(f'Sheet "{name}" has too many rows')
        r0 = 1
        if columns:
            ws.append([str(c) for c in columns])
            for c in ws[1]:
                c.font = Font(bold=True, color="FFFFFF")
                c.fill = PatternFill("solid", fgColor="1F4E79")
                c.alignment = Alignment(vertical="center", wrap_text=True)
            r0 = 2
            if sh.get("freeze_header", True):
                ws.freeze_panes = "A2"
            ws.auto_filter.ref = f"A1:{get_column_letter(len(columns))}{max(1, len(rows) + 1)}"
        for row in rows:
            if not isinstance(row, list):
                raise RenderError(f'Sheet "{name}": every row must be a list')
            ws.append([v if isinstance(v, (int, float)) or v is None else str(v) for v in row])
        for col, fmt in (sh.get("number_formats") or {}).items():
            if re.fullmatch(r"[A-Z]{1,3}", str(col)):
                for c in ws[col][r0 - 1:]:
                    c.number_format = str(fmt)[:60]
        widths = sh.get("column_widths") or []
        ncols = max([len(columns)] + [len(r) for r in rows[:500] if isinstance(r, list)] + [0])
        for ci in range(1, ncols + 1):
            if ci <= len(widths) and isinstance(widths[ci - 1], (int, float)):
                w = widths[ci - 1]
            else:
                vals = [str(ws.cell(r, ci).value or "") for r in range(1, min(ws.max_row, 300) + 1)]
                w = min(max([len(v) for v in vals if not v.startswith("=")] + [8]) + 2, 60)
            ws.column_dimensions[get_column_letter(ci)].width = w
        for ch in (sh.get("charts") or [])[:5]:
            if not isinstance(ch, dict) or ws.max_row < 2:
                continue
            kind = ch.get("type", "bar")
            chart = {"line": LineChart, "pie": PieChart}.get(kind, BarChart)()
            chart.title = str(ch.get("title", ""))[:100] or None
            cat_col = int(ch.get("category_column", 1))
            vcols = [int(v) for v in (ch.get("value_columns") or [2]) if str(v).isdigit() or isinstance(v, int)]
            last = ws.max_row
            for vc in vcols[:6]:
                chart.add_data(Reference(ws, min_col=vc, min_row=1, max_row=last), titles_from_data=True)
            chart.set_categories(Reference(ws, min_col=cat_col, min_row=2, max_row=last))
            chart.width, chart.height = 18, 9
            anchor = str(ch.get("anchor") or f"{get_column_letter(ncols + 2)}2")
            ws.add_chart(chart, anchor if re.fullmatch(r"[A-Z]{1,3}\d{1,5}", anchor) else "H2")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------- PPTX
def _hex(c: str | None, default: str) -> str:
    c = (c or "").lstrip("#")
    return c.upper() if re.fullmatch(r"[0-9a-fA-F]{6}", c) else default


def _pptx(spec: dict) -> bytes:
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.util import Emu, Inches, Pt

    slides = spec.get("slides")
    if not isinstance(slides, list) or not slides:
        raise RenderError('Presentation spec needs a non-empty "slides" list')
    if len(slides) > MAX_SLIDES:
        raise RenderError("Too many slides")
    accent = RGBColor.from_string(_hex((spec.get("theme") or {}).get("accent"), "2E5BFF"))
    dark = RGBColor.from_string("1E2433")
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    W, H = prs.slide_width, prs.slide_height

    def bar(slide):
        s = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, W, Emu(int(Inches(0.12))))
        s.fill.solid()
        s.fill.fore_color.rgb = accent
        s.line.fill.background()

    def title_box(slide, text, top=Inches(0.45), size=32):
        tb = slide.shapes.add_textbox(Inches(0.7), top, W - Inches(1.4), Inches(1.1))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = plain(str(text or ""))
        p.font.size, p.font.bold, p.font.color.rgb = Pt(size), True, dark
        return tb

    def bullets(slide, items, left, top, width, height, size=20):
        tb = slide.shapes.add_textbox(left, top, width, height)
        tf = tb.text_frame
        tf.word_wrap = True
        first = True
        for it in items or []:
            level, text = (int(it.get("level", 0)), it.get("text", "")) if isinstance(it, dict) else (0, it)
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.level = max(0, min(level, 3))
            p.text = ("• " if p.level == 0 else "– ") + plain(str(text))
            p.font.size = Pt(size - 3 * p.level)
            p.font.color.rgb = dark
            p.space_after = Pt(8)
        return tb

    blank = prs.slide_layouts[6]
    deck_title = spec.get("title")
    if deck_title:
        s = prs.slides.add_slide(blank)
        bg = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, W, H)
        bg.fill.solid()
        bg.fill.fore_color.rgb = accent
        bg.line.fill.background()
        tb = s.shapes.add_textbox(Inches(0.9), Inches(2.6), W - Inches(1.8), Inches(1.5))
        tb.text_frame.word_wrap = True
        p = tb.text_frame.paragraphs[0]
        p.text = plain(str(deck_title))
        p.font.size, p.font.bold, p.font.color.rgb = Pt(44), True, RGBColor(255, 255, 255)
        if spec.get("subtitle"):
            p2 = tb.text_frame.add_paragraph()
            p2.text = plain(str(spec["subtitle"]))
            p2.font.size, p2.font.color.rgb = Pt(22), RGBColor(235, 238, 255)
    for sd in slides:
        if not isinstance(sd, dict):
            raise RenderError("Each slide must be an object")
        layout = sd.get("layout", "bullets")
        s = prs.slides.add_slide(blank)
        if layout == "section":
            title_box(s, sd.get("title"), top=Inches(3.0), size=40)
            bar(s)
        elif layout == "quote":
            bar(s)
            tb = s.shapes.add_textbox(Inches(1.2), Inches(2.4), W - Inches(2.4), Inches(2.5))
            tb.text_frame.word_wrap = True
            p = tb.text_frame.paragraphs[0]
            p.text = "“" + plain(str(sd.get("text") or sd.get("title") or "")) + "”"
            p.font.size, p.font.italic, p.font.color.rgb = Pt(30), True, dark
        else:
            bar(s)
            title_box(s, sd.get("title"))
            top = Inches(1.7)
            if layout == "two_column":
                half = (W - Inches(1.8)) / 2
                bullets(s, sd.get("left"), Inches(0.7), top, half, H - top - Inches(0.6))
                bullets(s, sd.get("right"), Inches(1.1) + half, top, half, H - top - Inches(0.6))
            elif layout == "table" and isinstance(sd.get("table"), dict):
                cols = [str(c) for c in sd["table"].get("columns") or []]
                rows = [r for r in sd["table"].get("rows") or [] if isinstance(r, list)][:14]
                ncols = max([len(cols)] + [len(r) for r in rows] + [1])
                shape = s.shapes.add_table(len(rows) + (1 if cols else 0), ncols, Inches(0.7), top, W - Inches(1.4), Inches(0.4) * (len(rows) + 1))
                tbl = shape.table
                all_rows = ([cols] if cols else []) + rows
                for ri, row in enumerate(all_rows):
                    for ci in range(ncols):
                        cell = tbl.cell(ri, ci)
                        cell.text = plain(str(row[ci])) if ci < len(row) else ""
                        cell.text_frame.paragraphs[0].font.size = Pt(14)
            else:
                bullets(s, sd.get("bullets"), Inches(0.7), top, W - Inches(1.4), H - top - Inches(0.6))
        if sd.get("notes"):
            s.notes_slide.notes_text_frame.text = str(sd["notes"])[:5000]
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


# ================================================================== subtitles
def _ts(sec: float, sep: str) -> str:
    ms = int(round(sec * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def segments_to_srt(segments: list[dict]) -> str:
    return "\n".join(f"{i}\n{_ts(s['start'], ',')} --> {_ts(s['end'], ',')}\n{s['text']}\n" for i, s in enumerate(segments, 1))
