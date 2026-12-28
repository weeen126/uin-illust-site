#!/usr/bin/env python3
"""
元のイラストフォルダから公開用 works/ へ画像を取り込むヘルパースクリプト。

特徴:
  - 公開用 WebP（長辺最大1600px）とサムネイル WebP（長辺最大640px）を自動生成
  - EXIF / PNGテキスト / ComfyUIワークフロー情報などのメタデータを完全除去
  - [patoron限定] / センシティブ / 現行以外 の誤取り込みをブロック
  - 同名の Obsidian/ComfyUI 形式 .md があれば character / created / tags を自動引き継ぎ

使い方例:
  python -I import_work.py "..\\オリジナル\\01.ユズハ\\sample.png" --title "朝のユズハ" --note "光の表現を意識しました。" --tags "ユズハ, オリジナル" --build
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
WORKS_DIR = ROOT / "works"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

BLOCKED_PATH_KEYWORDS = ["[patoron限定]", "patoron", "patreon限定", "エロ", "r18", "r-18"]
CAUTION_KEYWORDS = ["水着", "ビキニ", "スクール水着", "バニー", "下着", "ランジェリー", "バスタオル", "シースルー", "ナース", "セクシー", "センシティブ", "nsfw"]
SUPPORTED_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def parse_simple_frontmatter(md_path: Path) -> dict:
    """Obsidian/ComfyUI 形式の簡易フロントマター読み取り"""
    text = md_path.read_text(encoding="utf-8")
    m = re.match(r"^---\s*\r?\n([\s\S]*?)\r?\n---", text)
    if not m:
        return {}
    data: dict = {}
    lines = m.group(1).splitlines()
    current_key = None
    items: list[str] = []
    for line in lines:
        if current_key and line.startswith(("  ", "\t")):
            s = line.strip()
            if s.startswith("- "):
                items.append(s[2:].strip().strip('"').strip("'"))
            continue
        if current_key:
            data[current_key] = items
            current_key = None
            items = []
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        k = k.strip()
        v = v.strip()
        if v == "":
            current_key = k
            items = []
        elif v in ("|", "|-", ">", ">-"):
            continue
        else:
            data[k] = v.strip('"').strip("'")
    if current_key:
        data[current_key] = items
    return data


def make_slug(name: str, existing_count: int) -> str:
    ascii_part = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if ascii_part and len(ascii_part) >= 3:
        return ascii_part[:48]
    return f"work-{existing_count + 1:03d}"


def save_clean_webp(src: Path, dst: Path, max_side: int, quality: int) -> tuple[int, int]:
    """メタデータを落として WebP 保存"""
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            img = img.convert("RGBA")
        else:
            img = img.convert("RGB")
        w, h = img.size
        scale = min(1.0, max_side / max(w, h))
        if scale < 1.0:
            new_size = (max(1, round(w * scale)), max(1, round(h * scale)))
            img = img.resize(new_size, Image.Resampling.LANCZOS)
        # exif/icc/pnginfo を渡さずに保存するためメタデータは除去される
        img.save(dst, format="WEBP", quality=quality, method=6)
        return img.size


def check_safety(src: Path, force: bool, rating: str) -> None:
    path_lower = str(src).lower()
    for kw in BLOCKED_PATH_KEYWORDS:
        if kw in path_lower:
            if not force:
                sys.exit(f"[BLOCK] 安全ガードにより停止しました: パスに「{kw}」が含まれています（Patreon限定・R-18系）。強制する場合のみ --force を指定してください。")
            print(f"[WARN] --force で取り込み中（注意キーワード: {kw}）")

    # rating=swimsuit を明示していれば、水着・衣装系キーワードは許可
    if rating == "swimsuit":
        return

    for kw in CAUTION_KEYWORDS:
        if kw in path_lower:
            if not force:
                sys.exit(f"[WARN] 露出・衣装系キーワード「{kw}」を検出しました。--rating swimsuit で取り込むか、全年齢として問題ない場合のみ --force を付けて再実行してください。")
            print(f"[WARN] --force で取り込み中（衣装注意: {kw}）")


def main() -> None:
    parser = argparse.ArgumentParser(description="公開用 WebP 変換＆works/ 取り込みツール")
    parser.add_argument("image", help="元画像ファイルのパス")
    parser.add_argument("--title", required=True, help="作品タイトル")
    parser.add_argument("--title-en", default="", help="作品タイトル（英語）")
    parser.add_argument("--note", default="", help="制作メモ（1〜3文あるとAdSense/SEOに有利）")
    parser.add_argument("--note-en", default="", help="制作メモ（英語）")
    parser.add_argument("--tags", default="", help="カンマ区切りタグ（例: オリジナル, ユズハ, 季節）")
    parser.add_argument("--character", default="", help="キャラクター名（未指定時は.mdから自動取得）")
    parser.add_argument("--tool", default="", help="使用ツール表記（例: ComfyUI）")
    parser.add_argument("--date", default="", help="制作日（例: 2026-12-28）")
    parser.add_argument("--collection", choices=["", "yuzuha", "akina", "yoihana", "other"], default="", help="コレクション（ユズハ/アキナ/宵花鏡/その他）")
    parser.add_argument("--rating", choices=["general", "swimsuit"], default="general", help="区分（general=全年齢 / swimsuit=水着・セクシー衣装）")
    parser.add_argument("--featured", action="store_true", help="トップのメイン作品に固定")
    parser.add_argument("--span", choices=["", "wide", "tall", "big"], default="", help="トップでのカードサイズ")
    parser.add_argument("--slug", default="", help="URL用英数字ファイル名（省略時は自動生成）")
    parser.add_argument("--max-side", type=int, default=1600, help="表示用WebPの長辺最大px")
    parser.add_argument("--thumb-side", type=int, default=640, help="サムネイルWebPの長辺最大px")
    parser.add_argument("--quality", type=int, default=84, help="表示用WebP画質")
    parser.add_argument("--overwrite", action="store_true", help="同slugが存在する場合に上書き")
    parser.add_argument("--force", action="store_true", help="安全ガード警告を無視して取り込む")
    parser.add_argument("--build", action="store_true", help="取り込み後に node build.js を実行する")
    parser.add_argument("--dry-run", action="store_true", help="実際には書き込まず内容だけ確認")
    args = parser.parse_args()

    src = Path(args.image).resolve()
    if not src.exists() or src.suffix.lower() not in SUPPORTED_EXTS:
        sys.exit(f"[ERROR] 対応画像が見つかりません: {src}")

    check_safety(src, args.force, args.rating)

    WORKS_DIR.mkdir(parents=True, exist_ok=True)
    existing_mds = [p for p in WORKS_DIR.glob("*.md") if p.name.lower() != "readme.md"]
    slug = args.slug.strip().lower() if args.slug else make_slug(args.date + "-" + src.stem if args.date else src.stem, len(existing_mds))
    slug = re.sub(r"[^a-z0-9_-]+", "-", slug).strip("-")
    if not slug:
        slug = f"work-{len(existing_mds) + 1:03d}"

    out_img = WORKS_DIR / f"{slug}.webp"
    out_thumb = WORKS_DIR / f"{slug}-thumb.webp"
    out_md = WORKS_DIR / f"{slug}.md"

    if out_md.exists() and not args.overwrite:
        sys.exit(f"[ERROR] 既に存在します: {out_md}（別名にするなら --slug、上書きなら --overwrite）")

    # 同名 .md があれば参考メタデータを取得
    src_md = src.with_suffix(".md")
    meta = parse_simple_frontmatter(src_md) if src_md.exists() else {}

    character = args.character or str(meta.get("character", "") or "")
    date_val = args.date or str(meta.get("created", "") or meta.get("date", "") or "")
    if not date_val:
        m_date = re.match(r"(\d{2})(\d{2})(\d{2})", src.stem)
        if m_date:
            date_val = f"20{m_date.group(1)}-{m_date.group(2)}-{m_date.group(3)}"

    tags = [t.strip() for t in args.tags.split(",") if t.strip()]
    if character:
        for ch in [c.strip() for c in re.split(r"[・/,]", character) if c.strip()]:
            if ch not in tags:
                tags.insert(0, ch)
    if "オリジナル" not in tags:
        tags.append("オリジナル")

    tool = args.tool
    if not tool:
        raw_tags = meta.get("tags", [])
        if isinstance(raw_tags, list) and any(str(t).lower() == "comfyui" for t in raw_tags):
            tool = "ComfyUI"
        else:
            tool = "ComfyUI"

    if args.dry_run:
        print(f"[DRY RUN] {src} -> {out_img}, {out_thumb}, {out_md}")
        print(f"  title={args.title} character={character} date={date_val} tags={tags}")
        return

    w, h = save_clean_webp(src, out_img, args.max_side, args.quality)
    save_clean_webp(src, out_thumb, args.thumb_side, 80)

    md_lines = [
        "---",
        f'title: "{args.title}"',
        f'title_en: "{args.title_en}"',
        f"slug: {slug}",
        f"character: {character}",
        f"collection: {args.collection}",
        f"tags: {', '.join(tags)}",
        f'tool: "{tool}"',
        f"date: {date_val}",
        f"rating: {args.rating}",
        f"span: {args.span}",
        f"featured: {'true' if args.featured else 'false'}",
        f"width: {w}",
        f"height: {h}",
        f"image: {out_img.name}",
        f"thumb: {out_thumb.name}",
        f'note_en: "{args.note_en}"',
        "published: true",
        "---",
        "",
        args.note.strip() if args.note.strip() else "制作メモをここに1〜3文ほど追記してください。",
        "",
    ]
    out_md.write_text("\n".join(md_lines), encoding="utf-8")

    src_kb = src.stat().st_size / 1024
    out_kb = out_img.stat().st_size / 1024
    thumb_kb = out_thumb.stat().st_size / 1024
    print(f"[OK] 取り込み完了: works/{slug}.webp ({w}x{h}, {out_kb:.1f}KB <- {src_kb:.1f}KB) / thumb {thumb_kb:.1f}KB")
    print(f"     メタデータ: works/{slug}.md")

    if args.build:
        res = subprocess.run(["node", "build.js"], cwd=str(ROOT), check=False)
        if res.returncode != 0:
            sys.exit(res.returncode)
    else:
        print("次のコマンドでサイトを更新できます: node build.js")


if __name__ == "__main__":
    main()
