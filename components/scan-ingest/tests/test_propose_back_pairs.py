import hashlib
import json

import cv2
import numpy as np

from scanpipe import identify
from tests.synth_faces import face, scanned


def crop(directory, name, art, refs, sheet, position, turn=0, item=None):
    path = directory / f"{name}.png"
    assert cv2.imwrite(str(path), scanned(art, turn))
    return {"file": path, "sheet": sheet, "position": position,
            "identity": identify.identify(identify.load(path), refs, item)}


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


def test_own_back_takes_priority_over_shared_design(tmp_path):
    a, b, own, shared = (face(i) for i in range(4))
    refs = identify.Refs({"a": a, "b": b}, backs={"a": own}, generic={"design": shared},
                         back_map={"a": "design", "b": "design"})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    own_back = crop(tmp_path, "own", own, refs, "two", (10, 20))
    shared_back = crop(tmp_path, "shared", shared, refs, "one", (23, 20))
    assert [identify.check_pair(identify.load(front["file"]), identify.load(back["file"]), refs)["matches"]
            for back in (own_back, shared_back)] == [True, False]

    proposal = identify.propose_back_pairs([front], [own_back, shared_back], refs)
    assert [(p["back"], p["basis"]) for p in proposal["pairs"]] == [(own_back, "identity")]
    assert proposal["ambiguous"] == proposal["unmatched_fronts"] == []
    assert proposal["unmatched_backs"] == [shared_back]


def test_conflicting_generic_hash_and_sift_candidates_go_to_review(tmp_path):
    a, b, art = (face(i) for i in range(3))
    decoy = cv2.GaussianBlur(art, (15, 15), 0)
    disc = np.zeros_like(art)
    cv2.circle(disc, (180, 210), 150, (250, 250, 250), -1)
    target = cv2.addWeighted(art, 0.88, cv2.GaussianBlur(disc, (121, 121), 0), 0.12, 0)
    refs = identify.Refs({"a": a, "b": b}, generic={"target": target, "decoy": decoy},
                         back_map={"a": "target", "b": "decoy"})
    fronts = [crop(tmp_path, card, image, refs, "one", (10, 30)) for card, image in (("a", a), ("b", b))]
    back = crop(tmp_path, "r", art, refs, "one", (10, 30))
    identity = back["identity"]
    assert not identity["ambiguous"] and (identity["face"], identity["ref"]) == ("generic", "target")
    assert identity["generic"]["design"] == "decoy"
    assert identity["generic"]["margin"] >= refs.p["back_hash_margin"]

    proposal = identify.propose_back_pairs(fronts, [back], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [back]} for front in fronts]
    assert proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []
    assert identify.propose_back_pairs(fronts[1:], [back], refs)["ambiguous"] == [{"front": fronts[1], "backs": [back]}]


def test_identical_own_backs_in_one_family_go_to_review(tmp_path):
    a, b, own = (face(i) for i in range(3))
    refs = identify.Refs({"a": a, "b": b}, {"a": own, "b": own.copy()}, family={"a": "same", "b": "same"})
    fronts = [crop(tmp_path, card, image, refs, "one", (10, 20)) for card, image in (("a", a), ("b", b))]
    back = crop(tmp_path, "r", own, refs, "two", (10, 20))
    assert not back["identity"]["ambiguous"] and back["identity"]["face"] == "back"

    proposal = identify.propose_back_pairs(fronts, [back], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [back]} for front in fronts]
    assert proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []


def test_silhouette_can_resolve_identical_own_backs_in_one_family(tmp_path):
    a, b, own = (face(i) for i in range(3))
    variants = {"a": "round", "b": "square"}
    refs = identify.Refs({"a": a, "b": b}, {"a": own, "b": own.copy()}, family={"a": "same", "b": "same"},
                         variants=variants)
    items = {card: {"silhouette": {"confidence": "high", "variant": variant}} for card, variant in variants.items()}
    fronts = [crop(tmp_path, card, image, refs, "one", (10, 20), item=items[card])
              for card, image in (("a", a), ("b", b))]
    back = crop(tmp_path, "r", own, refs, "two", (10, 20), item=items["b"])
    assert not back["identity"]["ambiguous"] and back["identity"]["ref"] == "b"

    proposal = identify.propose_back_pairs(fronts, [back], refs)
    assert [(p["front"], p["back"], p["basis"]) for p in proposal["pairs"]] == [(fronts[1], back, "identity")]
    assert proposal["ambiguous"] == []


def test_positional_pair_requires_a_nearby_back(tmp_path):
    a, b, shared = (face(i) for i in (0, 1, 3))
    refs = identify.Refs({"a": a, "b": b}, generic={"design": shared}, back_map={"a": "design", "b": "design"})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    back = crop(tmp_path, "r", shared, refs, "one", (1010, 1020))
    proposal = identify.propose_back_pairs([front], [back], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [back]}]

    edge = 10 + min(identify.load(back["file"]).shape[:2]) / 4
    near = {**back, "position": (edge, 20)}
    outside = {**back, "position": (edge + 0.5, 20)}
    assert identify.propose_back_pairs([front], [near], refs)["pairs"] == [
        {"front": front, "back": near, "basis": "positional", "confidence": 0.0}]
    assert identify.propose_back_pairs([front], [outside], refs)["ambiguous"] == [{"front": front, "backs": [outside]}]
    assert identify.propose_back_pairs([front], [near], refs, max_positional_distance=50)["pairs"] == []
    assert identify.propose_back_pairs([front], [outside], refs, max_positional_distance=100)["pairs"][0]["back"] == outside


def test_review_candidates_are_sorted_by_distance_within_each_sheet_group(tmp_path):
    a, shared = face(0), face(3)
    refs = identify.Refs({"a": a}, generic={"design": shared}, back_map={"a": "design"})
    front = crop(tmp_path, "a", a, refs, "one", (10, 20))
    far = crop(tmp_path, "far", shared, refs, "one", (1010, 1020))
    near = crop(tmp_path, "near", shared, refs, "one", (11, 20))
    other_sheet = crop(tmp_path, "other", shared, refs, "two", (10, 20))

    proposal = identify.propose_back_pairs([front], [far, other_sheet, near], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [near, far, other_sheet]}]


def test_weak_own_back_tie_goes_to_review(tmp_path):
    a, b, own = (face(i) for i in range(3))
    refs = identify.Refs({"a": a, "b": b}, {"a": own, "b": own.copy()})
    fronts = [crop(tmp_path, card, image, refs, "one", (10, 20)) for card, image in (("a", a), ("b", b))]
    partial = np.full_like(own, 128)
    partial[50:215, 50:210] = own[50:215, 50:210]
    path = tmp_path / "partial.png"
    assert cv2.imwrite(str(path), partial)
    identity = identify.identify(identify.load(path), refs)
    assert refs.p["other_face_inliers"] <= identity["inliers"] == identity["runnerUpInliers"] < refs.p["min_inliers"]
    back = {"file": path, "sheet": "one", "position": (10, 20), "identity": identity}

    proposal = identify.propose_back_pairs(fronts, [back], refs)
    assert proposal["pairs"] == []
    assert proposal["ambiguous"] == [{"front": front, "backs": [back]} for front in fronts]
    assert proposal["unmatched_fronts"] == proposal["unmatched_backs"] == []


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
