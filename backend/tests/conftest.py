import os


os.environ.setdefault("JWT_SECRET", "test-only-secret-change-in-production")
os.environ.setdefault("JWT_EXPIRE_MINUTES", "30")
os.environ.setdefault("AUTH_BOOTSTRAP_USERNAME", "exporter-test")
os.environ.setdefault("AUTH_BOOTSTRAP_PASSWORD", "secure-password-123")
os.environ.setdefault("AUTH_BOOTSTRAP_ROLE", "Exporter")
