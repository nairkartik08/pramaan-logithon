"""CLI script to ingest official DGFT RoDTEP notification PDFs into the local RAG index.

Usage (from pramaan-logithon/backend):
    .\.venv\Scripts\python.exe ..\scripts\ingest_rodtep_pdfs.py
    .\.venv\Scripts\python.exe ..\scripts\ingest_rodtep_pdfs.py --pdf-dir app/data/rodtep/pdfs
"""

import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.rodtep_rag import RODTEP_INDEX_PATH, RODTEP_PDF_DIR, ingest_rodtep_pdfs


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest DGFT RoDTEP notification PDFs for RAG.")
    parser.add_argument("--pdf-dir", type=Path, default=RODTEP_PDF_DIR, help="Directory containing official PDFs.")
    parser.add_argument("--index-path", type=Path, default=RODTEP_INDEX_PATH, help="Output JSON index path.")
    args = parser.parse_args()

    result = ingest_rodtep_pdfs(pdf_dir=args.pdf_dir, index_path=args.index_path)
    print(f"Indexed {result['pdfs_indexed']} PDF(s) -> {result['chunks_indexed']} clause chunks at {result['index_path']}")


if __name__ == "__main__":
    main()
