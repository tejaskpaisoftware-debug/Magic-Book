import asyncio
import fal_client
import cv2
import numpy as np
import uuid
import os

# --------------------------------------------------
# 1️⃣  Crop Face Before Upload (VERY IMPORTANT)
# --------------------------------------------------

def crop_face_locally(image_path: str) -> bytes:
    """
    Detect and crop the main face from the image.
    Returns cropped image bytes.
    """
    import insightface
    from insightface.app import FaceAnalysis

    app = FaceAnalysis(name="buffalo_l", providers=['CPUExecutionProvider'])
    app.prepare(ctx_id=-1)

    img = cv2.imread(image_path)
    faces = app.get(img)

    if not faces:
        raise Exception("No face detected in source image")

    # Pick largest face
    face = max(faces, key=lambda f: f.bbox[2] - f.bbox[0])

    x1, y1, x2, y2 = map(int, face.bbox)
    cropped = img[y1:y2, x1:x2]

    _, buffer = cv2.imencode(".png", cropped)
    return buffer.tobytes()


# --------------------------------------------------
# 2️⃣ Upload Image to fal
# --------------------------------------------------

async def upload_image_to_fal(image_bytes: bytes, content_type="image/png") -> str:
    try:
        url = fal_client.upload(image_bytes, content_type)
        return url
    except Exception as e:
        print(f"Upload error: {e}")
        raise e


# --------------------------------------------------
# 3️⃣ Single Face Swap Call
# --------------------------------------------------

async def _call_face_swap_single(source_url: str, target_url: str, page_number: int):
    try:
        result = await fal_client.subscribe_async(
            "half-moon-ai/ai-face-swap/faceswapimage",
            arguments={
                "target_image_url": target_url,
                "source_face_url": source_url,
                "sync_mode": 1
            },
            with_logs=False,
        )

        if "image" in result and "url" in result["image"]:
            return {"page": page_number, "image_url": result["image"]["url"]}

        return {"page": page_number, "error": "No image returned"}

    except Exception as e:
        return {"page": page_number, "error": str(e)}


# --------------------------------------------------
# 4️⃣ Sequential Batch Swap (Stable)
# --------------------------------------------------

async def swap_faces_batch(local_face_path: str, template_urls: list[str]) -> list[dict]:
    """
    Sequential face swap for stability and better blending.
    """

    print("🔁 Cropping face before upload...")
    cropped_bytes = crop_face_locally(local_face_path)

    print("🔁 Uploading cropped face to fal...")
    source_face_url = await upload_image_to_fal(cropped_bytes)

    results = []

    for i, target_url in enumerate(template_urls):
        print(f"🔁 Swapping page {i+1} ...")
        result = await _call_face_swap_single(source_face_url, target_url, i + 1)
        results.append(result)

    return results