import sqlite3
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import (
    AuthUser,
    LoginRequest,
    RegistrationRequest,
    TokenResponse,
    authenticate_user,
    create_access_token,
    get_current_user,
    hash_password,
)
from app.database import get_connection

router = APIRouter()


@router.post(
    "/register",
    response_model=AuthUser,
    status_code=status.HTTP_201_CREATED,
)
def register(req: RegistrationRequest):
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        duplicate = conn.execute(
            """
            SELECT username, email FROM users
            WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE
            """,
            (req.username, req.email),
        ).fetchone()
        if duplicate:
            if duplicate["username"].lower() == req.username.lower():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Username is already registered.",
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email address is already registered.",
            )

        selected_role = getattr(req, "role", "Exporter") or "Exporter"
        if selected_role not in ("Exporter", "Compliance Reviewer", "Policy Admin"):
            selected_role = "Exporter"
        user = AuthUser(
            id=f"USR-{uuid.uuid4().hex[:12].upper()}",
            username=req.username,
            role=selected_role,
        )
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO users (
                id, username, password_hash, role, full_name, company_name, email,
                active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                user.id,
                req.username,
                hash_password(req.password),
                selected_role,
                req.full_name,
                req.company_name,
                req.email,
                now,
                now,
            ),
        )
        conn.commit()
        return user
    except sqlite3.IntegrityError:
        conn.rollback()
        duplicate = conn.execute(
            """
            SELECT username, email FROM users
            WHERE username = ? OR email = ? COLLATE NOCASE
            """,
            (req.username, req.email),
        ).fetchone()
        if duplicate:
            detail = (
                "Username is already registered."
                if duplicate["username"].lower() == req.username.lower()
                else "Email address is already registered."
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=detail,
            )
        raise
    finally:
        conn.close()


@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest):
    user = authenticate_user(req.username, req.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    return TokenResponse(access_token=create_access_token(user), user=user)


@router.get("/me", response_model=AuthUser)
def me(user: AuthUser = Depends(get_current_user)):
    return user
