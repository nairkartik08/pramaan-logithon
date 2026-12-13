"""Parse .eml buyer amendment emails, ignoring quoted reply history."""

import re
from email import policy
from email.parser import BytesParser
from typing import Any, Dict, List


def parse_eml_amendment(eml_bytes: bytes) -> Dict[str, Any]:
    msg = BytesParser(policy=policy.default).parsebytes(eml_bytes)
    body_part = msg.get_body(preferencelist=("plain", "html"))
    raw_body = body_part.get_content() if body_part else ""

    # Strip quoted replies (> lines and "On ... wrote:" blocks)
    clean_lines: List[str] = []
    for line in raw_body.splitlines():
        stripped = line.strip()
        if stripped.startswith(">") or re.match(r"^On .+ wrote:$", stripped):
            break
        clean_lines.append(line)

    clean_text = "\n".join(clean_lines)
    changes: List[Dict[str, Any]] = []

    qty_match = re.search(
        r"(?:not|instead of)\s*([\d,]+).*?(?:ship|send|make it)\s*([\d,]+)",
        clean_text,
        re.IGNORECASE,
    )
    qty_rev = re.search(
        r"(?:ship|send|make it)\s*([\d,]+)\s*(?:instead of|not)\s*([\d,]+)",
        clean_text,
        re.IGNORECASE,
    )
    if qty_rev:
        changes.append({
            "field": "quantity",
            "old_value": int(qty_rev.group(2).replace(",", "")),
            "new_value": int(qty_rev.group(1).replace(",", "")),
            "quoted_line": qty_rev.group(0).strip(),
        })
    elif qty_match:
        changes.append({
            "field": "quantity",
            "old_value": int(qty_match.group(1).replace(",", "")),
            "new_value": int(qty_match.group(2).replace(",", "")),
            "quoted_line": qty_match.group(0).strip(),
        })
    else:
        qty_single = re.search(r"(?:quantity|qty)\s*(?:to|as|:)\s*([\d,]+)", clean_text, re.IGNORECASE)
        if qty_single:
            changes.append({
                "field": "quantity",
                "new_value": int(qty_single.group(1).replace(",", "")),
                "quoted_line": qty_single.group(0).strip(),
            })

    return {
        "subject": msg.get("subject", ""),
        "sender": msg.get("from", ""),
        "clean_body": clean_text.strip(),
        "proposed_changes": changes,
    }
