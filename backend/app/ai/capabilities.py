"""Allowlisted AI capabilities.

The executor can ONLY produce files of the declared output types for a capability. It cannot
run shell commands, call arbitrary tools, read other customers' data, or access secrets. Code
is generated as text and, if sandbox validation is enabled, checked in an isolated container.
Office files (docx/pdf/xlsx/pptx) are rendered by the platform from Markdown/JSON the model writes.
"""

from __future__ import annotations

from dataclasses import dataclass, field

DOCS = ("docx", "pdf", "md", "txt")
CODE = ("py", "js", "ts", "jsx", "tsx", "html", "css", "scss", "json", "md", "txt", "sql", "sh", "yml", "yaml", "toml", "ini",
        "php", "java", "kt", "go", "rs", "c", "cpp", "h", "cs", "dart", "swift", "rb", "xml", "csv")


@dataclass(frozen=True)
class Capability:
    key: str
    description: str
    output_extensions: tuple[str, ...]
    max_files: int = 5
    max_file_bytes: int = 600_000
    validators: tuple[str, ...] = field(default_factory=tuple)
    reads_text_inputs: bool = True
    preferred: str = ""  # hint for the planner about the best output format


CAPABILITIES: dict[str, Capability] = {
    "document_writing": Capability(
        "document_writing", "Write or edit documents: articles, letters, CVs, cover letters, contracts and templates, business texts, formatting/typing of supplied text.",
        DOCS, validators=("non_empty", "min_length"), preferred="docx for anything the customer will edit or print; pdf only if asked"),
    "translation": Capability(
        "translation", "Translate supplied text or documents between Uzbek (Latin/Cyrillic), English, Russian and other languages; transliteration.",
        DOCS, validators=("non_empty", "min_length"), preferred="same format as the source document; docx when the source was docx or pdf"),
    "summarization": Capability(
        "summarization", "Summarize, analyse or review supplied documents/data and produce a written report.",
        DOCS + ("xlsx",), validators=("non_empty", "min_length"), preferred="docx report"),
    "data_transformation": Capability(
        "data_transformation", "Clean, restructure, deduplicate or convert supplied tabular/JSON data; data entry from supplied text or images.",
        ("xlsx", "csv", "json"), validators=("non_empty", "csv_or_json_parses"), preferred="xlsx"),
    "spreadsheet": Capability(
        "spreadsheet", "Build Excel workbooks: tables, formulas, calculators, budgets, reports with charts, data analysis.",
        ("xlsx", "csv", "docx", "md"), validators=("non_empty",), preferred="xlsx with real formulas"),
    "presentation": Capability(
        "presentation", "Create slide presentations (PowerPoint) with structure, speaker notes and tables.",
        ("pptx", "pdf", "docx", "md"), max_files=3, validators=("non_empty",), preferred="pptx"),
    "code_generation": Capability(
        "code_generation", "Write source code: scripts, Telegram bots, automation, APIs, integrations, small apps, bug fixes, student projects. Code is NOT executed on the platform.",
        CODE, max_files=15, validators=("non_empty", "python_syntax", "json_parses", "sandbox_python"), preferred="a complete runnable project with README.md"),
    "web_development": Capability(
        "web_development", "Build websites and landing pages (HTML/CSS/JS), fix supplied web code, Telegram Mini App front-ends.",
        ("html", "css", "js", "ts", "json", "md", "txt", "php", "svg", "xml"), max_files=15, validators=("non_empty", "json_parses"),
        preferred="index.html + assets/style.css + assets/app.js + README.md"),
    "marketing_content": Capability(
        "marketing_content", "Marketing and SMM: content plans, posts and captions, SEO texts and audits of supplied content, product descriptions, ad copy, YouTube scripts.",
        DOCS + ("xlsx",), validators=("non_empty", "min_length"), preferred="xlsx for content calendars, docx for texts"),
    "transcription": Capability(
        "transcription", "Transcribe supplied audio/video to text and make subtitles (SRT/VTT), optionally translated.",
        ("srt", "vtt", "txt", "docx", "md"), max_files=4, validators=("non_empty",), preferred="srt subtitles and a txt/docx transcript"),
    "general": Capability(
        "general", "Any other digital task whose result can be delivered as documents, spreadsheets, presentations, data or code.",
        DOCS + ("xlsx", "pptx", "csv", "json", "html", "css", "js", "py", "sql"), max_files=8, validators=("non_empty", "json_parses", "python_syntax"),
        preferred="the most useful format for the customer"),
}

TEXT_INPUT_MIME = {"text/plain", "text/markdown", "text/csv", "application/csv", "application/json"}
TEXT_INPUT_EXT = {"txt", "md", "csv", "json", "py", "js", "ts", "html", "css", "sql", "xml", "yml", "yaml", "srt", "vtt", "php", "java", "go"}
IMAGE_INPUT_MIME = {"image/png", "image/jpeg", "image/webp", "image/gif"}
AUDIO_INPUT_EXT = {"mp3", "wav", "mp4", "mov", "m4a", "ogg", "webm"}
MAX_INPUT_CHARS = 120_000
MAX_INPUT_IMAGES = 8
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def get_capability(key: str | None) -> Capability | None:
    return CAPABILITIES.get(key or "")


# Catalog slug -> capability, used by "Enable AI for recommended services" in Admin -> AI.
RECOMMENDED: dict[str, str] = {
    # documents & text
    "copywriting": "marketing_content", "cv-resume": "document_writing", "cover-letter": "document_writing", "contracts-templates": "document_writing",
    "typing": "document_writing", "proofreading": "document_writing", "word-formatting": "document_writing", "text-writing": "document_writing",
    "ai-text": "document_writing", "translation": "translation", "transliteration": "translation", "document-translation": "translation",
    "summary-report": "summarization",
    # data & office
    "excel-tables": "spreadsheet", "excel-formulas-automation": "spreadsheet", "excel-charts-reports": "spreadsheet", "data-analysis": "spreadsheet",
    "data-entry": "data_transformation", "data-cleanup": "data_transformation", "powerpoint-presentation": "presentation",
    # marketing
    "content-plan": "marketing_content", "seo-basic": "marketing_content",
    # code & web
    "python-script": "code_generation", "bug-fixing": "code_generation", "student-projects": "code_generation", "process-automation": "code_generation",
    "telegram-bot-development": "code_generation", "api-integration-custom": "code_generation", "ai-chatbot": "code_generation",
    "database-setup": "code_generation", "landing-page": "web_development", "business-website": "web_development", "website-fixes": "web_development",
    # audio/video -> text
    "transcription": "transcription", "subtitles": "transcription",
    # anything else digital
    "custom-task": "general",
}
