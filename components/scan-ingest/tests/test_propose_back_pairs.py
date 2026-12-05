import hashlib
import json

import cv2

from scanpipe import identify
from tests.synth_faces import face, scanned


def crop(directory, name, art, refs, sheet, position, turn=0):
    path = directory / f"{name}.png"
    assert cv2.imwrite(str(path), scanned(art, turn))
    return {"file": path, "sheet": sheet, "position": position, "identity": identify.identify(identify.load(path), refs)}


def test_unique_backs_pair_across_sheets(tmp_path):
    a, b, ar, br = (face(i) for i in range(4))
    refs = identify.Refs({"a": a, "b": b}, {"a": ar, "b": br})
    fronts = [crop(tmp_path, "a", a, refs, "one", (10, 20)), crop(tmp_path, "b", b, refs, "two", (20, 30))]
    backs = [crop(tmp_path, "br", br, refs, "one", (10, 20), 180), crop(tmp_path, "ar", ar, refs, "two", (40, 50), 90)]

    proposal = identify.propose_back_pairs(fronts, backs, refs)
    assert [(p["front"], p["back"], p["basis"]) for p in proposal["pairs"]] == [
        (fronts[0], backs[1], "identity"), (fronts[1], backs[0], "identity")]
    assert all(0 < p["confidence"] <= 1 for p in proposal["pairs"])
    assert proposal["ambiguous"] == proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []


def test_shared_design_stays_ambiguous_even_at_matching_positions(tmp_path):
    a, b, design = (face(i) for i in range(3))
    refs = identify.Refs({"a": a, "b": b}, generic={"common": design}, back_map={"a": "common", "b": "common"})
    fronts = [crop(tmp_path, "a", a, refs, "one", (10, 20)), crop(tmp_path, "b", b, refs, "two", (20, 30))]
    backs = [crop(tmp_path, "r2", design, refs, "two", (20, 30), 90),
             crop(tmp_path, "r1", design, refs, "one", (10, 20))]

    proposal = identify.propose_back_pairs(fronts, backs, refs)
    assert proposal["pairs"] == []
    assert [(a["front"], a["backs"]) for a in proposal["ambiguous"]] == [
        (fronts[0], backs[::-1]), (fronts[1], backs)]
    assert proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []

    single = identify.propose_back_pairs(fronts[:1], backs[1:], refs)
    assert [(p["basis"], p["confidence"]) for p in single["pairs"]] == [("positional", 0.0)]


def test_near_identical_own_backs_hold_all_plausible_fronts(tmp_path):
    a, b, ar = (face(i) for i in range(3))
    br = ar.copy()
    cv2.rectangle(br, (20, 20), (40, 40), (20, 20, 20), -1)
    refs = identify.Refs({"a": a, "b": b}, {"a": ar, "b": br})
    fronts = [crop(tmp_path, "a", a, refs, "one", (10, 20)), crop(tmp_path, "b", b, refs, "two", (20, 30))]
    back = crop(tmp_path, "r", ar, refs, "one", (10, 20))
    assert back["identity"]["ambiguous"]

    proposal = identify.propose_back_pairs(fronts, [back], refs)
    assert proposal["pairs"] == []
    assert [(a["front"], a["backs"]) for a in proposal["ambiguous"]] == [(fronts[0], [back]), (fronts[1], [back])]
    assert proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []


def test_held_back_can_also_match_front_artwork(tmp_path):
    a, ar = face(0), face(1)
    refs = identify.Refs({"a": a, "other": ar.copy()}, {"a": ar})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    back = crop(tmp_path, "r", ar, refs, "two", (20, 30))
    assert back["identity"]["face"] == "front" and back["identity"]["ambiguous"]

    proposal = identify.propose_back_pairs([front], [back], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [back]}]


def test_unmatched_crops_are_kept_on_both_sides(tmp_path):
    a, b, ar, br = (face(i) for i in range(4))
    refs = identify.Refs({"a": a, "b": b}, {"a": ar, "b": br})
    fronts = [crop(tmp_path, "a", a, refs, "one", (10, 20))]
    backs = [crop(tmp_path, "br", br, refs, "two", (10, 20)), crop(tmp_path, "unknown", face(99), refs, "two", (20, 20))]

    assert identify.propose_back_pairs(fronts, backs, refs) == {
        "pairs": [], "ambiguous": [], "unmatched_fronts": fronts, "unmatched_backs": backs,
    }
    assert identify.propose_back_pairs([], backs, refs)["unmatched_backs"] == backs


def test_proposal_leaves_crop_and_transcript_files_untouched(tmp_path):
    a, ar = face(0), face(1)
    refs = identify.Refs({"a": a}, {"a": ar})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    back = crop(tmp_path, "r", ar, refs, "two", (40, 50))
    (tmp_path / "transcript.json").write_text('{"slots": []}', encoding="utf-8")

    def hashes():
        return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in tmp_path.iterdir()}

    before = hashes()
    identify.propose_back_pairs([front], [back], refs)
    assert hashes() == before


def test_existing_pair_check_is_unchanged(tmp_path):
    a, b, ar, br = (face(i) for i in range(4))
    refs = identify.Refs({"a": a, "b": b}, {"a": ar, "b": br})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    back = crop(tmp_path, "br", br, refs, "one", (10, 20))
    crops = [identify.load(item["file"]) for item in (front, back)]
    before = identify.check_pair(*crops, refs)
    assert before == {"front": front["identity"], "back": back["identity"], "card": None, "matches": False,
                      "total": sum(item["identity"]["inliers"] for item in (front, back)),
                      "held": "the faces show a and b"}
    identify.propose_back_pairs([front], [back], refs)
    assert json.dumps(identify.check_pair(*crops, refs)) == json.dumps(before)
