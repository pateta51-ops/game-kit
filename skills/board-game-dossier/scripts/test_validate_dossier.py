import json
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).with_name("validate-dossier.py")


def run_val(target):
    return subprocess.run(
        [sys.executable, "-B", str(SCRIPT), str(target)],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def make_minimal_dossier(root: Path, *, manifest=None, readme="# Dossier\n", cards_csv="id,text\nc1,{bolt}\n", glossary="- `{bolt}`: energy\n"):
    root.mkdir(parents=True, exist_ok=True)
    for rel, content in [
        ("README.md", readme),
        ("components.md", "# Components\n"),
        ("glossary.md", glossary),
        ("rules-structure.md", "# Structure\n"),
        ("implementation-notes.md", "# Notes\n"),
        ("product-tree.md", "# Tree\n"),
        ("gaps.md", "# Gaps\n"),
        ("conflicts.md", "# Conflicts\n"),
        ("rulings.md", "# Rulings\n"),
        ("sources.csv", "id,title\nS1,Rulebook\n"),
        ("fonts.md", "# Fonts\n"),
        ("audits/quality-check.md", "# Audit\n"),
        ("art/index.md", "# Art\n"),
        ("art/game/c1.jpg", "fakejpg"),
        ("scanning/plugin-draft.md", "out_dpi = 600\n"),
        ("scanning/rescan.md", "# Rescan\n"),
        ("scanning/calibration.md", "# Cal\n"),
        ("vector/README.md", "# Vector\n"),
        ("vector/bolt.svg", "<svg/>"),
        ("cards/base.csv", cards_csv),
        ("rules/core.md", "Gain {bolt}.\n"),
    ]:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")
    if manifest is None:
        manifest = {"faces": [{"id": "c1", "side": "front", "path": "c1.jpg"}]}
    (root / "art/game/manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


def test_valid_dossier_exits_0_and_checks_path_key(tmp_path):
    d = tmp_path / "good"
    make_minimal_dossier(d)
    r = run_val(d)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "RESULT: PASS (0 ERROR, 0 WARNING)" in r.stdout
    assert "files checked: 1" in r.stdout


def test_missing_file_under_path_key_fails_with_exit_1(tmp_path):
    d = tmp_path / "missing_path"
    make_minimal_dossier(d, manifest={"faces": [{"id": "c1", "side": "a", "path": "nope.jpg"}]})
    r = run_val(d)
    assert r.returncode == 1
    assert "ERROR manifest: 1 files missing" in r.stdout
    assert "RESULT: FAIL" in r.stdout


def test_exports_wrapper_and_file_key_supported(tmp_path):
    d = tmp_path / "exports"
    make_minimal_dossier(d, manifest={"exports": [{"id": "c1", "side": "day", "file": "c1.jpg"}]})
    r = run_val(d)
    assert r.returncode == 0, r.stdout
    assert "(exports) files checked: 1" in r.stdout
    assert "RESULT: PASS (0 ERROR, 0 WARNING)" in r.stdout


def test_unrecognized_wrapper_warns_not_fails(tmp_path):
    d = tmp_path / "weird"
    make_minimal_dossier(d, manifest={"custom": "shape"})
    r = run_val(d)
    assert r.returncode == 0
    assert "WARNING manifest: unrecognized wrapper" in r.stdout
    assert "RESULT: PASS" in r.stdout


def test_ancestor_folder_names_do_not_hide_ragged_csv(tmp_path):
    for parent in ("neutral", "my_work", "raw", "cards"):
        d = tmp_path / parent / "dossier"
        make_minimal_dossier(d, cards_csv="id,text\nc1,{bolt}\nbad,row,extra\n")
        r = run_val(d)
        assert r.returncode == 1, f"{parent}: {r.stdout}"
        assert "ERROR cards/base.csv: rows have [2, 3] fields" in r.stdout


def test_word_sides_and_single_letter_suffix_ids(tmp_path):
    d = tmp_path / "sides"
    make_minimal_dossier(
        d,
        cards_csv="id,text\ntile-a,{bolt}\ntile-b,{bolt}\nboard-1,{bolt}\n",
        manifest={
            "faces": [
                {"id": "tile-a", "side": "front", "path": "c1.jpg"},
                {"id": "board-1", "side": "single", "path": "c1.jpg"},
            ]
        },
    )
    r = run_val(d)
    assert r.returncode == 0
    assert "board-1-single" not in r.stdout
    assert "tile-b" in r.stdout  # tile-b must NOT collapse into tile-a!


def test_glossary_whole_token_not_substring(tmp_path):
    d = tmp_path / "glossary"
    make_minimal_dossier(d, cards_csv="id,text\nc1,{scan}\n", glossary="- `{scanner}`: device\n")
    r = run_val(d)
    assert r.returncode == 1
    assert "not in glossary.md" in r.stdout
    assert "'scan'" in r.stdout


def test_non_utf8_file_produces_error_and_result_line(tmp_path):
    d = tmp_path / "badbytes"
    make_minimal_dossier(d)
    (d / "README.md").write_bytes(b"\xff\xfe\x80\x81")
    r = run_val(d)
    assert r.returncode == 1
    assert "ERROR README.md: could not read" in r.stdout
    assert "RESULT: FAIL" in r.stdout


def test_declared_rules_only_and_owner_skips(tmp_path):
    d = tmp_path / "rules_only"
    d.mkdir()
    for rel, txt in [
        ("README.md", "# Dossier\nScope: rules only\n"),
        ("components.md", "# C\n"),
        ("glossary.md", "- `{bolt}`: energy\n"),
        ("rules-structure.md", "# S\n"),
        ("implementation-notes.md", "# N\n"),
        ("product-tree.md", "# P\n"),
        ("gaps.md", "# G\n"),
        ("conflicts.md", "# C\n"),
        ("rulings.md", "# R\n"),
        ("sources.csv", "id,title\nS1,R\n"),
        ("audits/quality-check.md", "# A\n"),
        ("rules/core.md", "Gain {bolt}.\n"),
    ]:
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(txt, encoding="utf-8")
    r = run_val(d)
    assert r.returncode == 0, r.stdout
    assert "SKIPPED (declared):" in r.stdout
    assert "RESULT: PASS (0 ERROR, 0 WARNING)" in r.stdout


def test_missing_root_counts_as_fail(tmp_path):
    r = run_val(tmp_path / "does-not-exist")
    assert r.returncode == 1
    assert "RESULT: FAIL" in r.stdout
