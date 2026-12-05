"""口令散列与登录令牌生成。

使用标准库 PBKDF2-HMAC-SHA256，不引入额外依赖：
存储格式为 pbkdf2$<salt>$<digest>，校验时重新计算并做常量时间比较。
"""

from __future__ import annotations

import hashlib
import hmac
import secrets

ITERATIONS = 120_000
ALGORITHM = "sha256"


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac(ALGORITHM, password.encode("utf-8"), salt.encode("utf-8"), ITERATIONS)
    return f"pbkdf2${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt, digest = stored.split("$", 2)
    except ValueError:
        return False
    if scheme != "pbkdf2":
        return False

    candidate = hashlib.pbkdf2_hmac(
        ALGORITHM, password.encode("utf-8"), salt.encode("utf-8"), ITERATIONS
    )
    return hmac.compare_digest(candidate.hex(), digest)


def new_token() -> str:
    return secrets.token_urlsafe(32)
