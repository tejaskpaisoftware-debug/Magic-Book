"""
face_swap.py — N-character face swap for AI storybook pipeline

v8 fix: Cover page 4th face not detected because girl's face is
partially hidden under title text.

NEW STRATEGY (S_blur):
  - Take top 45% of image (where text is)
  - Apply very heavy Gaussian blur (kernel 99x99) to erase text
  - Paste blurred top back onto original bottom half
  - Detect on this text-erased version
  - This reveals faces hidden under text overlay

Position-based assignment (top→bottom, left→right) — proven working.

Usage:
  Single char:   python face_swap.py photo.jpg target.png output.png
  Batch 1 char:  python face_swap.py photo.jpg pages.json output_dir
  Multi char:    python face_swap.py --multi photos.json target.png output.png
  Multi batch:   python face_swap.py --multi photos.json pages.json output_dir
"""

import sys
import json
import os
import shutil
import cv2
import numpy as np

try:
    import insightface
    from insightface.app import FaceAnalysis
except ImportError:
    print(json.dumps({
        "error": "insightface not installed. Run: pip install insightface onnxruntime"
    }))
    sys.exit(1)


# ============================================================
# Global model cache
# ============================================================
_face_app       = None
_face_app_large = None
_face_swapper   = None


def get_face_app():
    global _face_app
    if _face_app is None:
        print("Loading face detection model...", file=sys.stderr)
        _face_app = FaceAnalysis(name='buffalo_l', providers=['CPUExecutionProvider'])
        _face_app.prepare(ctx_id=0, det_size=(640, 640))
        print("Face detection model loaded!", file=sys.stderr)
    return _face_app


def get_face_app_large():
    global _face_app_large
    if _face_app_large is None:
        print("Loading large detector...", file=sys.stderr)
        _face_app_large = FaceAnalysis(name='buffalo_l', providers=['CPUExecutionProvider'])
        _face_app_large.prepare(ctx_id=0, det_size=(1280, 1280))
        for model in _face_app_large.models.values():
            if hasattr(model, 'det_thresh'):
                model.det_thresh = 0.3
        print("Large detector loaded!", file=sys.stderr)
    return _face_app_large


def get_face_swapper():
    global _face_swapper
    if _face_swapper is not None:
        return _face_swapper
    model_path = os.path.join(
        os.path.expanduser('~'), '.insightface', 'models', 'inswapper_128.onnx'
    )
    if not os.path.exists(model_path):
        print(json.dumps({
            "error": "Model not found: " + model_path,
            "fix":   "Copy inswapper_128.onnx to: " + model_path
        }))
        sys.exit(1)
    print("Loading face swap model...", file=sys.stderr)
    _face_swapper = insightface.model_zoo.get_model(
        model_path, providers=['CPUExecutionProvider']
    )
    print("Face swap model loaded!", file=sys.stderr)
    return _face_swapper


# ============================================================
# Helpers
# ============================================================

def face_area(face) -> float:
    return (face.bbox[2] - face.bbox[0]) * (face.bbox[3] - face.bbox[1])


def face_center(face) -> tuple:
    cx = (face.bbox[0] + face.bbox[2]) / 2.0
    cy = (face.bbox[1] + face.bbox[3]) / 2.0
    return (cx, cy)


def get_largest_face(faces):
    return max(faces, key=face_area) if faces else None


def run_detector(app, img: np.ndarray) -> list:
    try:
        return app.get(img) or []
    except Exception as e:
        print(f"  Detector error: {e}", file=sys.stderr)
        return []


def offset_faces(faces: list, offset_y: int) -> list:
    """Shift face bbox+kps down by offset_y after crop detection."""
    for f in faces:
        f.bbox[1] += offset_y
        f.bbox[3] += offset_y
        if f.kps is not None:
            f.kps[:, 1] += offset_y
    return faces


def scale_faces(faces: list, scale: float) -> list:
    """Scale face coords down after upscale detection."""
    for f in faces:
        f.bbox /= scale
        if f.kps is not None:
            f.kps /= scale
    return faces


def erase_text_with_blur(img: np.ndarray, top_fraction: float = 0.45) -> np.ndarray:
    """
    Erase text overlay in top portion of image using heavy Gaussian blur.

    Title text is rendered ON TOP of the illustration pixels.
    Heavy blur (99x99) destroys text (high-freq) but preserves
    face shapes (low-freq) underneath.

    Returns a new image with blurred top + original bottom.
    This lets the face detector find faces hidden under text.
    """
    h, w    = img.shape[:2]
    result  = img.copy()
    cut_y   = int(h * top_fraction)

    # Kernel must be odd — ensure it
    k = 99
    blurred_top = cv2.GaussianBlur(img[:cut_y, :], (k, k), 0)
    result[:cut_y, :] = blurred_top

    return result


def detect_in_photo(img: np.ndarray) -> list:
    faces = run_detector(get_face_app(), img)
    if faces:
        return faces
    return run_detector(get_face_app_large(), img)


def merge_face_lists(base: list, extra: list) -> list:
    """
    Add faces from extra that are NOT already covered by base.
    Two faces are considered the same if their centers are within 100px.
    """
    merged = list(base)
    for ef in extra:
        ecx, ecy = face_center(ef)
        is_dup = False
        for bf in base:
            bcx, bcy = face_center(bf)
            if abs(ecx - bcx) < 100 and abs(ecy - bcy) < 100:
                is_dup = True
                break
        if not is_dup:
            merged.append(ef)
    return merged


def detect_in_illustration(img: np.ndarray, expected_count: int = 0) -> list:
    """
    Robust cartoon face detection — 9 strategies + text-erase.

    v8 KEY FIX:
      S_blur strategies blur the top 40-50% of the image to erase
      title text, then detect. This reveals faces hidden under text.
      The face swap is still done on the ORIGINAL image — blur is
      only used for detection coordinate finding.

    expected_count: keep trying until this many faces found.
    """
    h, w = img.shape[:2]
    best = []

    def update_best(faces, label):
        nonlocal best
        count = len(faces)
        print(f"  [{label}] found {count} face(s)", file=sys.stderr)
        if count > len(best):
            best = faces
        if expected_count > 0 and count >= expected_count:
            return True
        return False

    # ── Standard strategies ────────────────────────────────────────────

    # S1: standard 640
    faces = run_detector(get_face_app(), img)
    if update_best(faces, "S1 standard"):
        return best

    # S2: large 1280
    faces = run_detector(get_face_app_large(), img)
    if update_best(faces, "S2 large"):
        return best

    # S3: crop top 40%
    cy3   = int(h * 0.40)
    faces = run_detector(get_face_app_large(), img[cy3:, :])
    if faces:
        faces = offset_faces(faces, cy3)
    if update_best(faces, "S3 crop-40%"):
        return best

    # S4: crop top 30%
    cy4   = int(h * 0.30)
    faces = run_detector(get_face_app_large(), img[cy4:, :])
    if faces:
        faces = offset_faces(faces, cy4)
    if update_best(faces, "S4 crop-30%"):
        return best

    # ── Text-erase strategies (v8 new) ────────────────────────────────

    # S5: blur top 45% to erase text, detect full image
    print("  Trying text-erase blur (top 45%)...", file=sys.stderr)
    img_blur45 = erase_text_with_blur(img, 0.45)
    faces      = run_detector(get_face_app_large(), img_blur45)
    if update_best(faces, "S5 blur-top-45%"):
        return best

    # S6: blur top 35%
    print("  Trying text-erase blur (top 35%)...", file=sys.stderr)
    img_blur35 = erase_text_with_blur(img, 0.35)
    faces      = run_detector(get_face_app_large(), img_blur35)
    if update_best(faces, "S6 blur-top-35%"):
        return best

    # S7: blur top 50%
    print("  Trying text-erase blur (top 50%)...", file=sys.stderr)
    img_blur50 = erase_text_with_blur(img, 0.50)
    faces      = run_detector(get_face_app_large(), img_blur50)
    if update_best(faces, "S7 blur-top-50%"):
        return best

    # S8: 2x upscale + blur top 45%
    print("  Trying 2x upscale + text-erase...", file=sys.stderr)
    up2        = cv2.resize(img, (w * 2, h * 2), interpolation=cv2.INTER_LANCZOS4)
    up2_blur   = erase_text_with_blur(up2, 0.45)
    faces      = run_detector(get_face_app_large(), up2_blur)
    if faces:
        faces  = scale_faces(faces, 2.0)
    if update_best(faces, "S8 2x+blur"):
        return best

    # S9: merge best detections from blur variants
    # Sometimes 3 faces come from one strategy + 1 from another
    print("  Trying merge of blur variants...", file=sys.stderr)
    all_blur_faces = []
    for frac in [0.35, 0.40, 0.45, 0.50, 0.55]:
        blurred = erase_text_with_blur(img, frac)
        detected = run_detector(get_face_app_large(), blurred)
        all_blur_faces = merge_face_lists(all_blur_faces, detected)

    if update_best(all_blur_faces, "S9 merged-blur"):
        return best

    # S10: 3x upscale fallback
    up3   = cv2.resize(img, (w * 3, h * 3), interpolation=cv2.INTER_LANCZOS4)
    faces = run_detector(get_face_app_large(), up3)
    if faces:
        faces = scale_faces(faces, 3.0)
    update_best(faces, "S10 3x-upscale")

    if best:
        print(f"  Best result: {len(best)} face(s) found", file=sys.stderr)
    else:
        print("  No faces found after all strategies.", file=sys.stderr)

    return best


def get_source_face(photo_path: str):
    img = cv2.imread(photo_path)
    if img is None:
        return None, None, f"Cannot read: {photo_path}"
    faces = detect_in_photo(img)
    if not faces:
        return None, None, f"No face found in: {os.path.basename(photo_path)}"
    face = get_largest_face(faces)
    print(f"  Found face! (score={face.det_score:.3f})", file=sys.stderr)
    return img, face, None


# ============================================================
# Position-based assignment
# ============================================================

def sort_faces_by_position(faces: list, img_height: int = 0) -> list:
    """Sort faces top→bottom then left→right with adaptive Y-bucket."""
    bucket_size = 150 if img_height > 1500 else 80

    def sort_key(face):
        cx, cy = face_center(face)
        y_bucket = round(cy / bucket_size) * bucket_size
        return (y_bucket, cx)

    sorted_faces = sorted(faces, key=sort_key)

    print(f"  Face order (bucket={bucket_size}px):", file=sys.stderr)
    for i, f in enumerate(sorted_faces):
        cx, cy = face_center(f)
        print(f"    Rank {i}: center=({cx:.0f},{cy:.0f}), area={face_area(f):.0f}px²",
              file=sys.stderr)
    return sorted_faces


def assign_faces_by_position(source_faces: list, target_faces: list,
                              img_height: int = 0) -> list:
    sorted_targets = sort_faces_by_position(target_faces, img_height)
    pairs = []
    for i, src in enumerate(source_faces):
        if i >= len(sorted_targets):
            print(f"  Source {i+1}: no target at rank {i} — skipping", file=sys.stderr)
            continue
        tgt = sorted_targets[i]
        cx, cy = face_center(tgt)
        print(f"  ✓ Source {i+1} → rank {i} (center={cx:.0f},{cy:.0f})", file=sys.stderr)
        pairs.append((src, tgt))
    return pairs


# ============================================================
# Core swap — NOTE: always swap on ORIGINAL image, not blurred
# ============================================================

def apply_swaps(target_img: np.ndarray, source_faces: list,
                target_faces: list) -> tuple:
    swapper    = get_face_swapper()
    h          = target_img.shape[0]
    pairs      = assign_faces_by_position(source_faces, target_faces, img_height=h)
    result     = target_img.copy()   # ← original image, never blurred
    swaps_done = 0
    for idx, (src_face, tgt_face) in enumerate(pairs):
        print(f"  Swapping face {idx+1}...", file=sys.stderr)
        result     = swapper.get(result, tgt_face, src_face, paste_back=True)
        swaps_done += 1
    return result, swaps_done


def load_source_faces(photo_paths: list) -> tuple:
    source_faces = []
    for idx, path in enumerate(photo_paths):
        print(f"Loading Character {idx+1}: {os.path.basename(path)}", file=sys.stderr)
        _, face, err = get_source_face(path)
        if err:
            return [], f"Character {idx+1}: {err}"
        source_faces.append(face)
    return source_faces, None


# ============================================================
# Single page
# ============================================================

def swap_faces(source_paths: list, target_path: str, output_path: str) -> dict:
    source_faces, err = load_source_faces(source_paths)
    if err:
        return {"success": False, "error": err}

    target_img = cv2.imread(target_path)
    if target_img is None:
        return {"success": False, "error": f"Cannot read target: {target_path}"}

    n = len(source_faces)
    print(f"Detecting faces (expecting {n})...", file=sys.stderr)
    target_faces = detect_in_illustration(target_img, expected_count=n)

    if not target_faces:
        return {"success": False, "error": "No faces found in illustration",
                "output": output_path}

    result_img, swaps_done = apply_swaps(target_img, source_faces, target_faces)

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    cv2.imwrite(output_path, result_img)
    print(f"Saved: {output_path}", file=sys.stderr)

    return {
        "success":             True,
        "output":              output_path,
        "charactersRequested": n,
        "facesSwapped":        swaps_done,
        "totalFacesDetected":  len(target_faces)
    }


# ============================================================
# Batch
# ============================================================

def swap_faces_batch(source_paths: list, target_paths: list, output_dir: str) -> dict:
    source_faces, err = load_source_faces(source_paths)
    if err:
        return {"success": False, "error": err}

    n = len(source_faces)
    print(f"{n} character(s) loaded. Processing {len(target_paths)} page(s)...",
          file=sys.stderr)
    os.makedirs(output_dir, exist_ok=True)
    results = []

    for i, target_path in enumerate(target_paths):
        page_num    = i + 1
        output_path = os.path.join(output_dir, f"swapped-{page_num}.png")
        print(f"\n── Page {page_num}/{len(target_paths)} ──", file=sys.stderr)

        try:
            target_img = cv2.imread(target_path)
            if target_img is None:
                shutil.copy2(target_path, output_path)
                results.append({"page": page_num, "success": False,
                                 "error": "Cannot read image", "output": output_path})
                continue

            target_faces = detect_in_illustration(target_img, expected_count=n)

            if not target_faces:
                print("  No faces — copying original.", file=sys.stderr)
                shutil.copy2(target_path, output_path)
                results.append({"page": page_num, "success": False,
                                 "error": "No face detected", "output": output_path})
                continue

            result_img, swaps_done = apply_swaps(target_img, source_faces, target_faces)
            cv2.imwrite(output_path, result_img)
            print(f"  ✅ {swaps_done}/{n} face(s) swapped!", file=sys.stderr)

            results.append({
                "page":          page_num,
                "success":       True,
                "output":        output_path,
                "facesSwapped":  swaps_done,
                "facesDetected": len(target_faces)
            })

        except Exception as e:
            print(f"  ❌ Error: {e}", file=sys.stderr)
            shutil.copy2(target_path, output_path)
            results.append({"page": page_num, "success": False,
                             "error": str(e), "output": output_path})

    success_count = sum(1 for r in results if r["success"])
    print(
        f"\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n"
        f"Done! {success_count}/{len(target_paths)} pages swapped.\n"
        f"━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        file=sys.stderr
    )

    return {
        "success":         True,
        "results":         results,
        "successCount":    success_count,
        "failCount":       len(target_paths) - success_count,
        "totalPages":      len(target_paths),
        "totalCharacters": n
    }


# ============================================================
# CLI
# ============================================================

if __name__ == "__main__":

    def usage():
        print(json.dumps({
            "error": "Invalid arguments",
            "modes": {
                "single_1_char":  "python face_swap.py photo.jpg target.png output.png",
                "batch_1_char":   "python face_swap.py photo.jpg pages.json output_dir",
                "single_N_chars": "python face_swap.py --multi photos.json target.png output.png",
                "batch_N_chars":  "python face_swap.py --multi photos.json pages.json output_dir",
            },
            "photos_json_note": "Order: top-to-bottom, left-to-right as in illustrations"
        }))
        sys.exit(1)

    if len(sys.argv) >= 2 and sys.argv[1] == "--multi":
        if len(sys.argv) < 5: usage()
        photos_json, target, output = sys.argv[2], sys.argv[3], sys.argv[4]

        if not os.path.exists(photos_json):
            print(json.dumps({"error": f"Photos list not found: {photos_json}"}))
            sys.exit(1)

        with open(photos_json) as f:
            source_paths = json.load(f)

        if not isinstance(source_paths, list) or not source_paths:
            print(json.dumps({"error": "photos.json must be a non-empty list"}))
            sys.exit(1)

        for p in source_paths:
            if not os.path.exists(p):
                print(json.dumps({"error": f"Not found: {p}"}))
                sys.exit(1)

        print(f"Multi mode: {len(source_paths)} character(s)", file=sys.stderr)

        if target.endswith('.json'):
            with open(target) as f: pages = json.load(f)
            result = swap_faces_batch(source_paths, pages, output)
        else:
            if not os.path.exists(target):
                print(json.dumps({"error": f"Target not found: {target}"}))
                sys.exit(1)
            result = swap_faces(source_paths, target, output)
        print(json.dumps(result))

    elif len(sys.argv) >= 2 and sys.argv[1] == "--dual":
        if len(sys.argv) < 6: usage()
        s1, s2, target, output = sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
        for p in [s1, s2]:
            if not os.path.exists(p):
                print(json.dumps({"error": f"Not found: {p}"}))
                sys.exit(1)
        source_paths = [s1, s2]
        if target.endswith('.json'):
            with open(target) as f: pages = json.load(f)
            result = swap_faces_batch(source_paths, pages, output)
        else:
            if not os.path.exists(target):
                print(json.dumps({"error": f"Target not found: {target}"}))
                sys.exit(1)
            result = swap_faces(source_paths, target, output)
        print(json.dumps(result))

    else:
        if len(sys.argv) < 4: usage()
        source, target, output = sys.argv[1], sys.argv[2], sys.argv[3]
        if not os.path.exists(source):
            print(json.dumps({"error": f"Source not found: {source}"}))
            sys.exit(1)
        source_paths = [source]
        if target.endswith('.json'):
            with open(target) as f: pages = json.load(f)
            result = swap_faces_batch(source_paths, pages, output)
        else:
            if not os.path.exists(target):
                print(json.dumps({"error": f"Target not found: {target}"}))
                sys.exit(1)
            result = swap_faces(source_paths, target, output)
        print(json.dumps(result))