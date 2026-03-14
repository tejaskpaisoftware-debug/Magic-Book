import re
from app.services.db import db
from app.services.image_service import generate_image, generate_personalized_image
from app.services.pdf_service import generate_pdf
from bson import ObjectId
from datetime import datetime


def generate_full_personalized_book(order_id: str):
    """
    Batch generates all pages for a personalized book:
    1. Replaces [HERO] tags in story text.
    2. For each page, swaps the uploaded child face onto the selected
       template page image for consistent characters across the story.
    3. Triggers PDF generation.
    """
    order = db.orders.find_one({"_id": ObjectId(order_id)})
    if not order or order.get("type") != "personalized":
        return None

    template = order.get("story", {})
    pages = template.get("pages", [])
    hero_name = order.get("hero_name", "Hero")
    face_image_path = order.get("face_image_path")  # e.g. "/uploads/faces/uuid.jpg"

    total_pages = len(pages)

    # Update status to processing
    db.orders.update_one(
        {"_id": ObjectId(order_id)},
        {"$set": {"status": "generating", "progress": 0}}
    )

    generated_pages = []

    for i, page in enumerate(pages):
        page_number = page.get("page_number")
        base_image_path = page.get("base_image_path")

        # Replace [HERO] in text and image prompt
        personalized_text = re.sub(r'\[HERO\]', hero_name, page.get("text", ""), flags=re.IGNORECASE)
        prompt = re.sub(r'\[HERO\]', hero_name, page.get("image_prompt", ""), flags=re.IGNORECASE)

        # Prefer template page face swap to preserve visual continuity.
        if face_image_path:
            image_url = generate_personalized_image(
                prompt,
                face_image_path,
                base_image_path=base_image_path,
            )
        else:
            image_url = generate_image(prompt)

        if image_url:
            generated_pages.append({
                "page_number": page_number,
                "text": personalized_text,
                "image_url": image_url,
                "face_swapped": bool(face_image_path)
            })

            # Push this page to DB immediately so the frontend can show it live
            db.orders.update_one(
                {"_id": ObjectId(order_id)},
                {"$push": {"generated_pages": {
                    "page_number": page_number,
                    "text": personalized_text,
                    "image_url": image_url,
                    "face_swapped": bool(face_image_path)
                }}}
            )

        # Update progress (0–90% during page generation)
        progress = int(((i + 1) / total_pages) * 90)
        db.orders.update_one(
            {"_id": ObjectId(order_id)},
            {"$set": {"progress": progress, "status": "generating"}}
        )

        print(f"[PersonalizedService] Page {page_number}/{total_pages} done — {'✅ face' if face_image_path else '🖼 base'}")

    # ------------------------------------------------------------------
    # Generate PDF from all collected pages
    # ------------------------------------------------------------------
    db.orders.update_one(
        {"_id": ObjectId(order_id)},
        {"$set": {"status": "images_generated", "updated_at": datetime.utcnow()}}
    )

    # Reload order for PDF service (it reads generated_pages from DB)
    updated_order = db.orders.find_one({"_id": ObjectId(order_id)})
    pdf_url = generate_pdf(updated_order)

    db.orders.update_one(
        {"_id": ObjectId(order_id)},
        {
            "$set": {
                "pdf_url": pdf_url,
                "status": "completed",
                "progress": 100,
                "updated_at": datetime.utcnow()
            }
        }
    )

    print(f"[PersonalizedService] ✅ Order {order_id} complete. PDF: {pdf_url}")
    return pdf_url
