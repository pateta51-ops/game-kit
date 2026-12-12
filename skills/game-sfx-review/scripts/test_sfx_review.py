import json
import subprocess
import sys
from pathlib import Path

SCRIPTS = Path(__file__).parent
ASSETS = SCRIPTS.parent / "assets"


def test_assemble_review_hashes_warns_dropped_and_batches_with_index(tmp_path):
    cand_dir = tmp_path / "cands"
    cand_dir.mkdir()
    (cand_dir / "c1-1.mp3").write_bytes(b"FAKE-MP3-BYTES-ALPHA")
    (cand_dir / "orphan-1.mp3").write_bytes(b"FAKE-MP3-ORPHAN")

    meta = tmp_path / "meta.json"
    meta.write_text(json.dumps({"title": "Demo Audio", "game": "demo", "round": 2, "storage_key": "demo-sfx"}), encoding="utf-8")
    cues = tmp_path / "cues.json"
    cues.write_text(json.dumps({
        "phases": ["Core"],
        "cues": [
            {"id": "c1", "phase": "Core", "priority": "must", "situation": "Play card", "wanted": "snap", "freq": "often", "fires": "cardPlay"},
            {"id": "c_bad", "phase": "Core", "priority": "mustt", "situation": "Typo", "wanted": "x", "freq": "rare", "fires": "x"},
        ],
    }), encoding="utf-8")
    candidates = cand_dir / "candidates.json"
    candidates.write_text(json.dumps({
        "target_lufs": -18,
        "clips": [
            {"file": "c1-1.mp3", "cue": "c1", "source": "lib/a.wav", "why": "crisp", "segment_s": [0, 1], "source_duration_s": 1, "loop": False, "steps": ["norm"], "duration_s": 1.0, "lufs": -18.0, "peak_dbfs": -1.0},
            {"file": "orphan-1.mp3", "cue": "nonexistent", "source": "lib/b.wav", "why": "orphan", "segment_s": [0, 1], "source_duration_s": 1, "loop": False, "steps": ["norm"], "duration_s": 1.0, "lufs": -18.0, "peak_dbfs": -1.0},
        ],
    }), encoding="utf-8")

    out_dir = tmp_path / "review"
    r = subprocess.run(
        [sys.executable, "-B", str(SCRIPTS / "assemble_review.py"),
         "--meta", str(meta), "--cues", str(cues), "--candidates", str(candidates), "--out", str(out_dir)],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert r.returncode == 0, r.stdout + r.stderr
    assert "DROPPED cue 'c_bad'" in r.stderr
    assert "DROPPED 1 orphan clip(s) for unknown cue 'nonexistent'" in r.stderr

    pub = json.loads((out_dir / "publish-files.json").read_text(encoding="utf-8"))
    assert pub["batches"][0][0] == "index.html", "index.html must lead batch 1"
    assert "clips/c1-1.mp3" in pub["batches"][0]
    assert len(pub["warnings"]) == 2

    html = (out_dir / "index.html").read_text(encoding="utf-8")
    assert '"content_hash":' in html
    assert '"schemaVersion": 2' in html


def test_content_hash_follows_bytes_not_filename(tmp_path):
    sys.path.insert(0, str(SCRIPTS))
    import assemble_review as ar
    f1 = tmp_path / "a.mp3"
    f2 = tmp_path / "renamed.mp3"
    f3 = tmp_path / "changed.mp3"
    f1.write_bytes(b"SAME-AUDIO-DATA")
    f2.write_bytes(b"SAME-AUDIO-DATA")
    f3.write_bytes(b"DIFFERENT-AUDIO-DATA")
    assert ar.sha256_short(f1) == ar.sha256_short(f2)
    assert ar.sha256_short(f1) != ar.sha256_short(f3)


def test_generated_candidates_refuses_filename_collision(tmp_path):
    man = tmp_path / "manifest.json"
    (tmp_path / "a.wav").write_bytes(b"x")
    (tmp_path / "b.wav").write_bytes(b"y")
    man.write_text(json.dumps({
        "files": [
            {"id": "cueA", "file": "a.wav", "variation": 1, "durationMs": 500},
            {"id": "cueB", "file": "b.wav", "variation": 1, "durationMs": 500},
        ]
    }), encoding="utf-8")
    cmap = tmp_path / "cmap.json"
    cmap.write_text(json.dumps({"cueA": "same", "cueB": "same"}), encoding="utf-8")
    r = subprocess.run(
        [sys.executable, "-B", str(SCRIPTS / "generated_candidates.py"),
         "--manifest", str(man), "--cue-map", str(cmap), "--out", str(tmp_path / "out")],
        capture_output=True, text=True, encoding="utf-8",
    )
    assert r.returncode != 0
    assert "filename collision" in (r.stderr + r.stdout)


def test_review_template_has_content_hash_keying_retry_fix_and_stop_cancellation():
    html = (ASSETS / "review_template.html").read_text(encoding="utf-8")
    assert "k.content_hash || k.file" in html
    assert "earlier choice (" in html
    assert "delete buffers[file]" in html
    assert "myToken !== voiceToken" in html
    assert 'DATA.meta.round ? "::r" + DATA.meta.round : ""' in html
    assert 'voiceDropId = (setKey, c, idx) => setKey + "::" + (c.src_path || c.src' in html
    assert "Playback failed: clips/" in html
