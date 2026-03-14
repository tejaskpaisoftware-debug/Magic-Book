from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from app.services.face_swap_service import upload_image_to_fal, swap_faces_batch
import json

router = APIRouter(prefix="/face-swap")

@router.post("")
async def face_swap(
    baby_image: UploadFile = File(...),
    template_urls: str = Form(...) # we expect a JSON string array like '["url1", "url2"]'
):
    try:
        # Parse template URLs
        try:
            urls_list = json.loads(template_urls)
            if not isinstance(urls_list, list):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            raise HTTPException(status_code=400, detail="template_urls must be a valid JSON array of strings")

        if not urls_list:
            raise HTTPException(status_code=400, detail="template_urls cannot be empty")

        # Read the baby image
        image_bytes = await baby_image.read()
        content_type = baby_image.content_type or "image/jpeg"
        
        # Upload baby image to fal storage
        source_face_url = await upload_image_to_fal(image_bytes, baby_image.filename, content_type)
        
        if not source_face_url:
            raise HTTPException(status_code=500, detail="Failed to upload source face image")

        # Call face swap in parallel
        results = await swap_faces_batch(source_face_url, urls_list)

        return {
            "success": True,
            "pages": results
        }

    except HTTPException as e:
        raise e
    except Exception as e:
        print(f"Face swap endpoint error: {e}")
        return {"success": False, "error": str(e)}
