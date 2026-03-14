Place the AnimeGAN2 checkpoint file here:

- `face_paint_512_v2.pt`

AnimeGAN2 generator code is loaded from a local vendor checkout (not from pip package):

```powershell
cd C:\Users\KRUPESH\Desktop\Magic Book\ai-engine
git clone https://github.com/bryandlee/animegan2-pytorch.git animegan2-pytorch
```

Alternative supported location:

```powershell
git clone https://github.com/bryandlee/animegan2-pytorch.git vendor\animegan2-pytorch
```

You can download the checkpoint once during setup (internet required only for download), then run fully offline.

Example PowerShell command:

```powershell
Invoke-WebRequest `
  -Uri "https://github.com/bryandlee/animegan2-pytorch/releases/download/weights/face_paint_512_v2.pt" `
  -OutFile "face_paint_512_v2.pt"
```
