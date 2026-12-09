from typing import Optional

from fastapi import APIRouter, File, Form, UploadFile

from app.schemas import IntakeResponse
from app.services.intake_hs import parse_intake

router = APIRouter()


@router.post("/parse", response_model=IntakeResponse)
async def parse_intake_endpoint(
    prompt: Optional[str] = Form(default=None),
    file: Optional[UploadFile] = File(default=None),
):
    file_bytes = await file.read() if file else None
    filename = file.filename if file else None
    return parse_intake(prompt_text=prompt, file_bytes=file_bytes, filename=filename)
