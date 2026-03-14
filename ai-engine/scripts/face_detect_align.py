"""
face_detect_align.py
Face Detection and Alignment using InsightFace.

Detects the largest face, aligns it, keeps hair + shoulders,
and outputs a 512x512 image suitable for cartoon + face swap.
"""

import json
import os
import sys
import cv2
import numpy as np

IMPORT_ERROR = None
try:
    import insightface
    from insightface.app import FaceAnalysis
except ImportError as exc:
    IMPORT_ERROR = str(exc)

face_app = None


def get_face_app():
    global face_app
    if face_app is None:
        print("Loading face detection model for alignment...", file=sys.stderr)
        face_app = FaceAnalysis(
            name="buffalo_l",
            providers=["CPUExecutionProvider"]
        )
        face_app.prepare(ctx_id=0, det_size=(640, 640))
        print("Face detection model loaded!", file=sys.stderr)
    return face_app


def align_face(img, face, output_size=512):
    landmarks = face.kps

    if landmarks is None or len(landmarks) < 5:
        return crop_face_bbox(img, face, output_size)

    # Face ko frame ke neeche-center mein rakhte hain
    # taaki upar hair aur neeche shoulders ka space rahe
    ref_pts = np.array([
        [0.31556875, 0.38],
        [0.68262291, 0.38],
        [0.50009375, 0.53],
        [0.34947187, 0.70],
        [0.65343645, 0.70],
    ], dtype=np.float32) * output_size

    src_pts = np.array(landmarks, dtype=np.float32)
    tform   = cv2.estimateAffinePartial2D(src_pts, ref_pts, method=cv2.LMEDS)

    if tform[0] is None:
        return crop_face_bbox(img, face, output_size)

    M = tform[0]

    # -------------------------------------------------------
    # FIX 1: Pehle bade canvas pe warp karo
    # BORDER_REPLICATE ki jagah average background color use karo
    # Taaki corners mein weird colors na aayein
    # -------------------------------------------------------
    # Background color original image ke corners se estimate karo
    h_img, w_img = img.shape[:2]
    corner_pixels = np.array([
        img[0,       0],
        img[0,       w_img-1],
        img[h_img-1, 0],
        img[h_img-1, w_img-1],
    ], dtype=np.float32)
    bg_color = tuple(int(x) for x in corner_pixels.mean(axis=0))

    # Bigger canvas for zoom-out
    zoom_factor = 0.45
    zoom        = int(output_size * zoom_factor)
    big_size    = output_size + zoom * 2 + zoom  # top/bottom/left/right

    # Warp into big canvas filled with background color
    big_canvas = np.full((big_size, big_size, 3), bg_color, dtype=np.uint8)

    # Offset M to center in big canvas
    M_offset        = M.copy()
    M_offset[0, 2] += zoom
    M_offset[1, 2] += zoom

    aligned_big = cv2.warpAffine(
        img,
        M_offset,
        (big_size, big_size),
        dst=big_canvas,
        borderMode=cv2.BORDER_TRANSPARENT   # outside = keep bg_color
    )

    # -------------------------------------------------------
    # FIX 2: Resize down to output_size
    # -------------------------------------------------------
    final = cv2.resize(aligned_big, (output_size, output_size), interpolation=cv2.INTER_LANCZOS4)

    return final


def crop_face_bbox(img, face, output_size=512):
    bbox = face.bbox.astype(int)
    x1, y1, x2, y2 = bbox
    w = x2 - x1
    h = y2 - y1

    pad = int(max(w, h) * 1.4)
    cx  = x1 + w // 2
    cy  = y1 + h // 2 - int(h * 0.1)  # thoda upar

    nx1 = max(0, cx - pad)
    ny1 = max(0, cy - pad)
    nx2 = min(img.shape[1], cx + pad)
    ny2 = min(img.shape[0], cy + pad)

    cropped = img[ny1:ny2, nx1:nx2]
    resized = cv2.resize(cropped, (output_size, output_size), interpolation=cv2.INTER_LANCZOS4)
    return resized


def detect_and_align(input_path, output_path, output_size=512):
    if not os.path.exists(input_path):
        return {"success": False, "error": "Input file not found"}

    # -------------------------------------------------------
    # FIX 3: IMREAD_COLOR — force 3-channel BGR, strip alpha
    # Agar input PNG mein transparency thi toh yeh fix karta hai
    # -------------------------------------------------------
    img = cv2.imread(input_path, cv2.IMREAD_COLOR)

    if img is None:
        return {"success": False, "error": "Cannot read image"}

    print("Detecting face in:", os.path.basename(input_path), file=sys.stderr)

    app   = get_face_app()
    faces = app.get(img)

    if len(faces) == 0:
        return {
            "success": False,
            "error": "No face found. Use a clear front-facing photo."
        }

    print("Found", len(faces), "face(s). Using the largest.", file=sys.stderr)

    largest_face = max(
        faces,
        key=lambda f: (f.bbox[2]-f.bbox[0]) * (f.bbox[3]-f.bbox[1])
    )

    print("Aligning face...", file=sys.stderr)
    aligned = align_face(img, largest_face, output_size)

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    # Save with whatever extension server passed (png/jpg dono support)
    # Transparency nahi hogi — IMREAD_COLOR ne alpha pehle hi strip kar di
    cv2.imwrite(output_path, aligned)
    print("Face aligned and saved:", output_path, file=sys.stderr)

    bbox      = largest_face.bbox
    det_score = float(largest_face.det_score)

    return {
        "success": True,
        "output": output_path,
        "faces_found": len(faces),
        "face_width":  round(float(bbox[2] - bbox[0])),
        "face_height": round(float(bbox[3] - bbox[1])),
        "detection_score": round(det_score, 3),
        "output_size": output_size
    }


def main():
    if IMPORT_ERROR:
        print(json.dumps({"success": False, "error": "Missing dependency: " + IMPORT_ERROR}))
        sys.exit(1)

    if len(sys.argv) != 3:
        print(json.dumps({"success": False, "error": "Usage: python face_detect_align.py input output"}))
        sys.exit(1)

    try:
        result = detect_and_align(sys.argv[1], sys.argv[2])
        print(json.dumps(result))
        sys.exit(0 if result["success"] else 1)
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main()