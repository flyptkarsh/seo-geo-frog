#!/usr/bin/env python3
"""Package reviewed extension runtime files and verify their archived bytes."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile


ROOT = Path(__file__).resolve().parents[1]


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def source_paths():
    names = {"manifest.json", "LICENSE"}
    for pattern in ("*.js", "*.css", "*.html"):
        names.update(path.name for path in ROOT.glob(pattern) if path.is_file())
    names.update(
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / "icons").rglob("*")
        if path.is_file()
    )
    names.update(
        f"docs/{name}.md"
        for name in ("AUDIT-DETAILS", "CONNECTIONS", "OPTIMIZE", "PRIVACY")
    )
    for name in names:
        path = ROOT / name
        if path.is_symlink() or not path.is_file():
            raise SystemExit(f"Missing or unsupported runtime file: {name}")
        if ROOT not in path.resolve().parents:
            raise SystemExit(f"Runtime file escapes the source directory: {name}")
    return sorted(names)


def git_metadata():
    try:
        commit = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
        ).strip()
        modified = bool(
            subprocess.check_output(
                ["git", "status", "--porcelain", "--untracked-files=no"],
                cwd=ROOT,
                text=True,
            ).strip()
        )
        return {"commit": commit, "tracked_working_tree_modified": modified}
    except (OSError, subprocess.CalledProcessError):
        return {"commit": None, "tracked_working_tree_modified": None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    output = args.output_dir.resolve()
    if output == ROOT or ROOT in output.parents:
        raise SystemExit("Choose an output directory outside the repository.")

    manifest = json.loads((ROOT / "manifest.json").read_text())
    package = json.loads((ROOT / "package.json").read_text())
    version = manifest["version"]
    if package["version"] != version:
        raise SystemExit("package.json and manifest.json versions do not match.")
    paths = source_paths()
    output.mkdir(parents=True, exist_ok=True)
    stem = f"seo-geo-frog-{version}"
    archive_path = output / f"{stem}-extension.zip"
    file_records = []
    with zipfile.ZipFile(archive_path, "w") as archive:
        for name in paths:
            data = (ROOT / name).read_bytes()
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data, compresslevel=9)
            file_records.append(
                {"path": name, "bytes": len(data), "sha256": sha256(data)}
            )

    with zipfile.ZipFile(archive_path) as archive:
        if archive.testzip() is not None or archive.namelist() != paths:
            raise SystemExit("Archive integrity or file inventory check failed.")
        for record in file_records:
            if archive.read(record["path"]) != (ROOT / record["path"]).read_bytes():
                raise SystemExit(f"Archive differs from source: {record['path']}")
        if json.loads(archive.read("manifest.json"))["version"] != version:
            raise SystemExit("Archived version check failed.")

    digest = sha256(archive_path.read_bytes())
    (output / f"{stem}-checksums.txt").write_text(
        f"{digest}  {archive_path.name}\n"
    )
    inventory_path = output / f"{stem}-files.json"
    inventory_path.write_text(
        json.dumps(
            {
                "version": version,
                "archive": archive_path.name,
                "archive_sha256": digest,
                "source": git_metadata(),
                "files": file_records,
            },
            indent=2,
        )
        + "\n"
    )
    print(f"Verified {len(paths)} runtime files in {archive_path}")
    print(f"SHA-256 {digest}")
    print(f"File manifest: {inventory_path}")


if __name__ == "__main__":
    main()
