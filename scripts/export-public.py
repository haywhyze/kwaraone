"""Build a new, disconnected release repository. Never update the source refs."""
import argparse
import io
import os
from pathlib import Path
import re
import subprocess as sp
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
ENV["GIT_NO_REPLACE_OBJECTS"] = "1"
EMAIL = "12853775+haywhyze@users.noreply.github.com"
OMIT = {f"docs/screenshots/design-pass/{side}-request.png".encode() for side in ("before", "after")}
STORY = "docs/AI_ENGINEERING.md"


def git(*args, cwd=ROOT, data=None):
    return sp.check_output(["git", *args], cwd=cwd, input=data, env=ENV)


def clean(content, addresses):
    for address in addresses:
        content = content.replace(address, EMAIL.encode())
    content = re.sub(rb"\bRQ-\d{4,6}\b", b"[booking reference]", content, flags=re.I)
    content = re.sub(rb"(?<!\d)(?:0|\+?234)[ -]?[789][01](?:[ -]?\d){8}(?!\d)", b"[test phone]", content)
    content = re.sub(rb"/(?:Users|home)/[^/\s]+/", b"~/", content)
    return re.sub(rb"(?i)\bdelete from [^\n]*?[0-9a-f]{8}-[0-9a-f-]{27}[^\n]*", b"[test cleanup]", content)


def block(content):
    return b"data %d\n" % len(content) + content + b"\n"


def filtered_history(head, addresses, marks):
    # Use inline blobs so even unreachable source objects never enter the new object store.
    stream = io.BytesIO(git("fast-export", "--no-data", "--show-original-ids", "--no-renames", head))
    result = io.BytesIO()
    with sp.Popen(["git", "cat-file", "--batch"], cwd=ROOT, env=ENV,
                  stdin=sp.PIPE, stdout=sp.PIPE) as blobs:
        for line in stream:
            op, _, value = line.rstrip(b"\n").partition(b" ")
            if op in (b"reset", b"commit"):
                line = op + b" refs/heads/public-release\n"
            elif op == b"mark":
                mark = value
            elif op == b"original-oid":
                marks[mark] = value.decode()
                continue
            elif op in (b"author", b"committer"):
                line = op + b" haywhyze <" + EMAIL.encode() + b"> " + value.rsplit(b"> ", 1)[1] + b"\n"
            elif op == b"data":
                # Commit messages may already end in LF. Preserve the original separator.
                message = clean(stream.read(int(value)), addresses)
                line = b"data %d\n" % len(message) + message
            elif op == b"D" and value in OMIT:
                continue
            elif op == b"M":
                mode, oid, path = value.split(b" ", 2)
                if path in OMIT:
                    continue
                if mode not in (b"100644", b"100755") or path.startswith(b'"'):
                    raise ValueError("Review unsupported file type or quoted path")
                blobs.stdin.write(oid + b"\n")
                blobs.stdin.flush()
                _, kind, size = blobs.stdout.readline().split()
                content = blobs.stdout.read(int(size))
                if kind != b"blob" or blobs.stdout.read(1) != b"\n":
                    raise ValueError("Cannot read source blob")
                if path.lower().endswith(b".md"):
                    content = clean(content, addresses)
                line = b"M " + mode + b" inline " + path + b"\n" + block(content)
            result.write(line)
    return result.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", help="proposed GitHub owner/repository for the evidence links")
    args = parser.parse_args()
    if not re.fullmatch(r"[\w-]+/[\w.-]+", args.repo, re.ASCII):
        parser.error("expected owner/repository")
    if git("status", "--porcelain") or git("rev-parse", "--is-shallow-repository").strip() != b"false":
        parser.error("use a clean, full worktree")
    head = git("rev-parse", "HEAD").strip().decode()
    if len(set(git("log", "--format=%an%n%cn", head).splitlines())) != 1:
        parser.error("review additional contributor identities before exporting")
    addresses = set(git("log", "--format=%ae%n%ce", head).splitlines()) - {EMAIL.encode()}
    marks = {}
    history = filtered_history(head, addresses, marks)
    base = ROOT / ".local-audit"
    base.mkdir(mode=0o700, exist_ok=True)
    if base.is_symlink() or not git("check-ignore", ".local-audit/preview"):
        parser.error("use an ignored local directory")
    target = Path(tempfile.mkdtemp(prefix="release-", dir=base))
    git("init", "-q", "-b", "public-release", cwd=target)
    with tempfile.TemporaryDirectory(dir=base) as tmp:
        file = Path(tmp) / "marks"
        git("fast-import", "--quiet", f"--export-marks={file}", cwd=target, data=history)
        mapping = {marks[key]: new.decode() for key, new in (line.split() for line in file.read_bytes().splitlines())}
    if len(mapping) != int(git("rev-list", "--count", head)) or mapping[head] != git("rev-parse", "HEAD", cwd=target).decode().strip():
        raise ValueError("Incomplete commit history")
    # Check every edge, including both parents of each merge.
    def parents(root):
        rows = git("rev-list", "--parents", "HEAD", cwd=root).decode().splitlines()
        return {key: rest for key, *rest in (row.split() for row in rows)}

    if {mapping[k]: [mapping[p] for p in v] for k, v in parents(ROOT).items()} != parents(target):
        raise ValueError("Commit graph changed")
    git("read-tree", "-m", "-u", "HEAD", cwd=target)
    story = target / STORY
    pattern = r"https://github\.com/haywhyze/kwaraone/commit/([a-f0-9]{40})"
    text, count = re.subn(pattern, lambda m: f"https://github.com/{args.repo}/commit/{mapping[m[1]]}", story.read_text())
    fix = mapping[git("rev-parse", "e5b1f54").decode().strip()]
    if count != 7 or text.count('fix = "e5b1f54"') != 1:
        raise ValueError("Review changes to the engineering evidence")
    story.write_text(text.replace('fix = "e5b1f54"', f'fix = "{fix}"'))
    (target / "PUBLICATION.md").write_text(
        "This is a privacy-edited copy of the development history. Commit IDs changed. "
        "The export preserves commit order, parent relationships, dates and agent credits. "
        "It masks contributor metadata and test details and omits two booking screenshots. "
        "Use the [engineering notes](docs/AI_ENGINEERING.md) at the tip for updated links and the reproduction test.\n")
    git("add", STORY, "PUBLICATION.md", cwd=target)
    git("-c", "user.name=haywhyze", "-c", f"user.email={EMAIL}", "commit", "-qm",
        "Relink engineering evidence after privacy edits", cwd=target)
    git("fsck", "--full", cwd=target)
    print(f"Mapped {len(mapping)} commits and {count} evidence links. Review local copy at {target}")


if __name__ == "__main__":
    main()
