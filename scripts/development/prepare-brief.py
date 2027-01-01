"""Package reviewed QA code on macOS. Never executes tests, uploads, or invokes a model.

Codex must review every selected file and instruction for private data first.
The pattern checks below catch common accidents, not arbitrary sensitive data.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat


MAX_FILES = 60
MAX_SOURCE = 512 * 1024
MAX_BRIEF = 64 * 1024
CODE = {".js", ".ts", ".tsx", ".jsx", ".mjs", ".cjs", ".css", ".py"}
DEVICE = re.compile(r"(?i)(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?")
PRIVATE_PART = re.compile(r"(?i)(?:data|private|keys?)(?:\..*)?")
PRIVATE = re.compile(
    r"(?i)(?:^|[./_-])(?:prod(?:uction)?|credentials?|secrets?|api[_-]?keys?|"
    r"private[_-]?keys?|node_modules|database|backups?|uploads?|media|cookies?|"
    r"session[_-]?data|dumps?|\.?env|\.?ssh|\.?git)(?:[./_-]|$)"
)
SENSITIVE = re.compile(
    r"""(?ix)-----BEGIN\ [A-Z\ ]*PRIVATE\ KEY-----|(?:xai-|sk-|ghp_|github_pat_|AKIA)[a-z0-9_-]{14,}
    |eyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{4,}
    |(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^/\s]+:[^/\s]+@
    |\bbearer\s+[a-z0-9._-]{8,}|\.env\.local\b
    |(?:api[_-]?key|password|secret|token|private[_-]?key|database_url)["']?\s*[:=]\s*
        (?:["'\x60][^"'\x60\r\n]+["'\x60]|(?!process\.env\.|os\.environ\.)[a-z0-9_./+-]{8,}(?=\s*(?:[,;}]|$)))
    """,
    re.MULTILINE,
)


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def directory(path):
    """Open each level independently, refusing links, even in parent components."""
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.absolute().parts[1:]:
            require(part != "..", "Use canonical paths without parent traversal")
            nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = nxt
        return fd
    except BaseException:
        os.close(fd)
        raise


def read(path, limit):
    parent = directory(path.parent)
    try:
        fd = os.open(path.name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=parent)
        with os.fdopen(fd, "rb") as stream:
            meta = os.fstat(fd)
            require(stat.S_ISREG(meta.st_mode) and meta.st_nlink == 1, "Not a private regular file")
            data = stream.read(limit + 1)
            require(0 < len(data) <= limit, "Empty or oversized file")
            return data
    finally:
        os.close(parent)


def check_text(text):
    require(isinstance(text, str) and text.strip(), "Expected nonempty text")
    require(not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", text), "Binary data")
    require(not SENSITIVE.search(text), "Potential credential or private configuration")


def checked_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate JSON key")
    return obj


def code_path(path):
    require(len(path) <= 150 and Path(path).suffix in CODE, "Unsupported source name")
    for part in path.split("/"):
        require(re.fullmatch(r"[A-Za-z0-9_@()\[\]-][A-Za-z0-9_.@()\[\]-]*", part)
                and not part.endswith(".") and not DEVICE.fullmatch(part), "Unsafe path")
        require(not PRIVATE_PART.fullmatch(part), "Restricted path component")
    require(not PRIVATE.search(path), "Restricted source category")


def prepare(root, manifest, manifest_sha256, brief, out):
    raw = read(manifest, 2 * 1024 * 1024)
    require(digest(raw) == manifest_sha256.lower(), "Manifest checksum mismatch")
    index = json.loads(raw.decode("utf-8"), object_pairs_hook=checked_object)
    task = json.loads(read(brief, MAX_BRIEF).decode("utf-8"), object_pairs_hook=checked_object)
    require(isinstance(index, dict) and isinstance(task, dict), "Expected JSON objects")
    require(set(task) == {"task", "goal", "acceptance", "tests", "sources", "writes"}, "Unexpected brief fields")
    require(isinstance(task["task"], str) and re.fullmatch(r"[a-z][a-z0-9-]{2,39}", task["task"])
            and not DEVICE.fullmatch(task["task"]), "Invalid task")
    check_text(task["goal"])
    for field in ("acceptance", "tests", "sources", "writes"):
        items = task[field]
        require(isinstance(items, list) and 0 < len(items) <= MAX_FILES, "Invalid brief list")
        for item in items:
            check_text(item)
    names = task["sources"] + task["writes"]
    for path in names:
        code_path(path)
    for group in (task["sources"], task["writes"]):
        require(len(group) == len(set(group)), "Duplicate paths")
    require(len(set(names)) <= MAX_FILES, "Too many files")
    # Windows treats differently cased parent directories as the same directory.
    prefixes = {}
    for name in names:
        parts = name.split("/")
        for i in range(1, len(parts) + 1):
            prefix = "/".join(parts[:i])
            entry = (prefix, i == len(parts))
            require(prefixes.setdefault(prefix.lower(), entry) == entry, "Path collision")
    for path in index:
        parts = path.split("/")
        for i in range(1, len(parts) + 1):
            prefix = "/".join(parts[:i])
            previous = prefixes.get(prefix.lower())
            if previous is None:
                break
            require(previous == (prefix, i == len(parts)), "Manifest path collision")
    known = {p.lower() for p in index}
    for name in set(task["writes"]) - set(task["sources"]):
        require(name.lower() not in known, "Existing write targets must also be selected sources")
    blobs, selected = {}, []
    for name in task["sources"]:
        require(name in index, "Source missing from manifest")
        data = read(root / name, MAX_SOURCE)
        sha = digest(data)
        require(index[name] == sha, "Source checksum mismatch")
        check_text(data.decode("utf-8"))
        selected.append({"path": name, "sha256": sha})
        blobs[sha + ".src"] = data
    task.update(sources=selected, baseline=digest(raw))
    payload = (json.dumps(task, sort_keys=True, ensure_ascii=False) + "\n").encode("utf-8")
    require(len(payload) <= MAX_BRIEF, "Oversized packet brief")
    require(root.resolve() not in out.resolve().parents, "Packet must be outside the baseline")
    parent = directory(out.parent)
    try:
        os.mkdir(out.name, mode=0o700, dir_fd=parent)
        target = os.open(out.name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
        try:
            blobs["brief.json"] = payload
            for name, data in blobs.items():
                fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=target)
                with os.fdopen(fd, "wb") as stream:
                    stream.write(data)
        finally:
            os.close(target)
    finally:
        os.close(parent)
    return digest(payload)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("root", "manifest", "brief", "out"):
        parser.add_argument("--" + flag, required=True, type=Path)
    parser.add_argument("--manifest-sha256", required=True)
    try:
        print(prepare(**vars(parser.parse_args())))
    except (OSError, UnicodeError, json.JSONDecodeError, RecursionError):
        parser.exit(1, "Blocked. Check paths, permissions, output uniqueness and UTF-8 JSON.\n")
    except ValueError as error:
        parser.exit(1, f"Blocked. {error}\n")
