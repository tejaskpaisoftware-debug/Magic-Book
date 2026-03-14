from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image
import os
import uuid
import io


def generate_pdf(order):
    """
    Generates a PDF from story pages and local images.
    Saves PDF to generated_pdfs/ folder and returns its local URL path.
    """
    os.makedirs("generated_pdfs", exist_ok=True)
    os.makedirs("temp", exist_ok=True)

    unique_name = f"{uuid.uuid4()}.pdf"
    local_path = os.path.join("generated_pdfs", unique_name)

    c = canvas.Canvas(local_path, pagesize=A4)
    width, height = A4

    pages_data = order.get("generated_pages", [])
    story_pages = order.get("story", {}).get("pages", [])

    for page in pages_data:
        page_number = page.get("page_number", 1)
        image_url = page.get("image_url", "")

        # Image is stored locally like /generated_images/xxx.png
        # Strip the leading slash to make it a relative path
        local_image_path = image_url.lstrip("/")

        try:
            if os.path.exists(local_image_path):
                img = ImageReader(local_image_path)
                c.drawImage(img, 50, height - 550, width=500, height=450, preserveAspectRatio=True)
            else:
                print(f"[PDFService] Image not found: {local_image_path}")
        except Exception as e:
            print(f"[PDFService] Failed to draw image: {e}")

        # Draw story text for this page
        try:
            story_text = page.get("text", "")
            if not story_text and page_number - 1 < len(story_pages):
                story_text = story_pages[page_number - 1].get("text", "")

            # Wrap long text
            c.setFont("Helvetica", 12)
            max_width = width - 100
            words = story_text.split()
            line = ""
            y_position = height - 580

            for word in words:
                test_line = f"{line} {word}".strip()
                if c.stringWidth(test_line, "Helvetica", 12) < max_width:
                    line = test_line
                else:
                    if y_position > 50:
                        c.drawString(50, y_position, line)
                        y_position -= 18
                    line = word

            if line and y_position > 50:
                c.drawString(50, y_position, line)

        except Exception as e:
            print(f"[PDFService] Failed to draw text: {e}")

        c.showPage()

    c.save()

    print(f"[PDFService] PDF saved: {local_path}")
    return f"/generated_pdfs/{unique_name}"