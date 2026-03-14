"""
cartoonify.py — FLUX.1-Kontext via NVIDIA API (primary) + AnimeGANv2 (fallback)
Usage: python cartoonify.py input.jpg output.png
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import os
import json
import base64
import tempfile

# ---------------------------------------------------------------------------
# Auto-load .env file
# ---------------------------------------------------------------------------

def _load_dotenv():
    search_dir = os.path.dirname(os.path.abspath(__file__))

    for _ in range(4):

        env_path = os.path.join(search_dir, ".env")

        if os.path.exists(env_path):

            with open(env_path,"r",encoding="utf-8") as f:

                for line in f:

                    line=line.strip()

                    if not line or line.startswith("#") or "=" not in line:
                        continue

                    key,_,val=line.partition("=")

                    key=key.strip()
                    val=val.strip().strip('"').strip("'")

                    if key and key not in os.environ:
                        os.environ[key]=val

            print(f"[cartoonify] Loaded .env from: {env_path}",file=sys.stderr)
            break

        parent=os.path.dirname(search_dir)

        if parent==search_dir:
            break

        search_dir=parent


_load_dotenv()


# ---------------------------------------------------------------------------
# Dependency check
# ---------------------------------------------------------------------------

try:

    import cv2
    import numpy as np
    import requests
    from PIL import Image

except ImportError as e:

    print(json.dumps({
        "success":False,
        "error":f"Missing dependency: {e}"
    }))

    sys.exit(1)


# ---------------------------------------------------------------------------
# NVIDIA API config
# ---------------------------------------------------------------------------

NVIDIA_ASSET_URL="https://api.nvcf.nvidia.com/v2/nvcf/assets"

# Purana hata dein, ye naya copy karein:
FLUX_INFER_URL = "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-kontext-dev"

CARTOON_PROMPT=(
"Pixar style animated cartoon portrait of the person in the image. "
"Clean outlines, vibrant colors, soft cinematic lighting, "
"large expressive eyes, smooth skin texture, "
"storybook illustration style. "
"Maintain exact facial identity, hairstyle and facial structure. "
"Face centered in frame, front facing or slight three quarter angle. "
"Professional animation movie character quality."
)


# ---------------------------------------------------------------------------
# Upload image to NVIDIA asset server
# ---------------------------------------------------------------------------

def upload_image_asset(image_path,api_key):

    ext=os.path.splitext(image_path)[1].lower()

    content_type_map={
        ".jpg":"image/jpeg",
        ".jpeg":"image/jpeg",
        ".png":"image/png",
        ".webp":"image/webp"
    }

    content_type=content_type_map.get(ext,"image/jpeg")


    headers={
        "Authorization":f"Bearer {api_key}",
        "Content-Type":"application/json",
        "Accept":"application/json"
    }


    init_resp=requests.post(

        NVIDIA_ASSET_URL,
        headers=headers,
        json={
            "contentType":content_type,
            "description":"cartoonify input image"
        },
        timeout=30
    )


    if init_resp.status_code!=200:

        return {
            "success":False,
            "error":init_resp.text
        }


    data=init_resp.json()

    asset_id=data.get("assetId")
    upload_url=data.get("uploadUrl")

    if not asset_id or not upload_url:

        return {
            "success":False,
            "error":"assetId/uploadUrl missing"
        }


    print(f"[cartoonify] Asset slot created. asset_id={asset_id}",file=sys.stderr)


    with open(image_path,"rb") as f:

        image_bytes = f.read()

    put_resp = requests.put(

        upload_url,

        headers={
            "Content-Type": content_type,
            "x-amz-meta-nvcf-asset-description": "cartoonify input image"
        },
        data=image_bytes,
        timeout=60
    )

    if put_resp.status_code not in (200,204):

        return {
            "success": False,
            "error": f"Upload failed: {put_resp.status_code} {put_resp.text[:200]}"
    }


    print("[cartoonify] Image uploaded successfully",file=sys.stderr)

    return {
        "success":True,
        "asset_id":asset_id
    }


# ---------------------------------------------------------------------------
# FLUX cartoon generation
# ---------------------------------------------------------------------------

def cartoonify_flux(input_path,output_path):

    api_key=os.environ.get("NVIDIA_API_KEY","")

    if not api_key:

        return {
            "success":False,
            "error":"NVIDIA_API_KEY missing",
            "fallback":True
        }


    upload_result=upload_image_asset(input_path,api_key)

    if not upload_result["success"]:

        return {
            "success":False,
            "error":upload_result["error"],
            "fallback":True
        }


    asset_id=upload_result["asset_id"]


    headers={
        "Authorization":f"Bearer {api_key}",
        "Accept":"application/json",
        "Content-Type":"application/json",
        "NVCF-INPUT-ASSET-REFERENCES":asset_id
    }


    payload={
        "prompt":CARTOON_PROMPT,
        "image":f"data:image/png;asset_id,{asset_id}",
        "steps":30,
        "cfg_scale":3.5,
        "seed":0
    }


    response=requests.post(

        FLUX_INFER_URL,

        headers=headers,

        json=payload,

        timeout=180
    )


    if response.status_code!=200:

        return {
            "success":False,
            "error":response.text,
            "fallback":True
        }


    data=response.json()

    artifacts=data.get("artifacts",[])

    if not artifacts:

        return {
            "success":False,
            "error":"No artifacts",
            "fallback":True
        }


    image_b64=artifacts[0].get("base64")

    if not image_b64:

        return {
            "success":False,
            "error":"No image returned",
            "fallback":True
        }


    img_bytes=base64.b64decode(image_b64)


    with open(output_path,"wb") as f:
        f.write(img_bytes)


    img=cv2.imread(output_path)

    img=cv2.resize(img,(512,512))

    cv2.imwrite(output_path,img)


    return {
        "success":True,
        "output":output_path,
        "provider":"FLUX"
    }


# ---------------------------------------------------------------------------
# AnimeGAN fallback
# ---------------------------------------------------------------------------

def cartoonify_animegan(input_path,output_path):

    import torch

    from PIL import Image as PILImage


    img=cv2.imread(input_path)

    img=cv2.resize(img,(512,512))

    pil=PILImage.fromarray(cv2.cvtColor(img,cv2.COLOR_BGR2RGB))


    net=torch.hub.load(
        "bryandlee/animegan2-pytorch:main",
        "generator",
        pretrained="face_paint_512_v2"
    )


    face2paint=torch.hub.load(
        "bryandlee/animegan2-pytorch:main",
        "face2paint",
        size=512
    )


    with torch.no_grad():
        out=face2paint(net,pil)


    arr=np.array(out)

    arr=cv2.cvtColor(arr,cv2.COLOR_RGB2BGR)

    cv2.imwrite(output_path,arr)


    return {
        "success":True,
        "output":output_path,
        "provider":"AnimeGAN"
    }


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------

def cartoonify(input_path,output_path):

    flux_result=cartoonify_flux(input_path,output_path)

    if flux_result.get("success"):
        return flux_result


    fallback_reason=flux_result.get("error","FLUX unavailable")

    print(f"[cartoonify] FLUX failed ({fallback_reason}) -- falling back to AnimeGAN",file=sys.stderr)


    return cartoonify_animegan(input_path,output_path)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():

    if len(sys.argv)!=3:

        print(json.dumps({
            "success":False,
            "error":"Usage: python cartoonify.py input output"
        }))

        sys.exit(1)


    inp=sys.argv[1]
    out=sys.argv[2]


    result=cartoonify(inp,out)

    print(json.dumps(result))


    sys.exit(0 if result.get("success") else 1)


if __name__=="__main__":
    main()