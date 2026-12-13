"""OpenCV YuNet + SFace cosine. No insightface.

Prints one JSON object. Models live next to the bake-off media, not in git.
"""
import json
import sys
from pathlib import Path

import cv2

MODELS = Path(r"C:\Users\USER\Grok\apps\AIOSCreator\data\media\ugc-v3\models")
YUNET = MODELS / "face_detection_yunet_2023mar.onnx"
SFACE = MODELS / "face_recognition_sface_2021dec.onnx"
CHARS = Path(r"C:\Users\USER\Grok\apps\AIOSCreator\data\media\characters")
BAKE = Path(r"C:\Users\USER\Grok\apps\AIOSCreator\data\media\ugc-v3\bakeoff")
ADH = "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1"
FLOOR = 0.363


def load():
    if not YUNET.exists() or not SFACE.exists():
        raise SystemExit(json.dumps({"ok": False, "note": "YuNet or SFace file is missing"}))
    det = cv2.FaceDetectorYN.create(str(YUNET), "", (320, 320), 0.6, 0.3, 5000)
    rec = cv2.FaceRecognizerSF.create(str(SFACE), "")
    return det, rec


def embed(det, rec, path: Path):
    img = cv2.imread(str(path))
    if img is None:
        return None
    height, width = img.shape[:2]
    det.setInputSize((width, height))
    _, faces = det.detect(img)
    if faces is None or len(faces) == 0:
        return None
    faces = sorted(list(faces), key=lambda row: float(row[2]) * float(row[3]), reverse=True)
    aligned = rec.alignCrop(img, faces[0])
    return rec.feature(aligned)


def cosine(rec, left, right):
    return round(float(rec.match(left, right, cv2.FaceRecognizerSF_FR_COSINE)), 4)


def pair(det, rec, a: Path, b: Path):
    ea = embed(det, rec, a)
    eb = embed(det, rec, b)
    if ea is None or eb is None:
        return None
    return cosine(rec, ea, eb)


def frames(video: Path):
    cap = cv2.VideoCapture(str(video))
    count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    grabbed = []
    if count > 3:
        for frac in (0.15, 0.5, 0.85):
            cap.set(cv2.CAP_PROP_POS_FRAMES, max(0, int(count * frac) - 1))
            ok, frame = cap.read()
            if ok:
                grabbed.append(frame)
    cap.release()
    return grabbed


def score_frame(det, rec, frame, ref_feat):
    height, width = frame.shape[:2]
    det.setInputSize((width, height))
    _, faces = det.detect(frame)
    if faces is None or len(faces) == 0:
        return None
    faces = sorted(list(faces), key=lambda row: float(row[2]) * float(row[3]), reverse=True)
    aligned = rec.alignCrop(frame, faces[0])
    feat = rec.feature(aligned)
    return cosine(rec, ref_feat, feat)


def median(values):
    nums = sorted(v for v in values if v is not None)
    if not nums:
        return None
    mid = len(nums) // 2
    if len(nums) % 2:
        return nums[mid]
    return round((nums[mid - 1] + nums[mid]) / 2, 4)


def mean(values):
    nums = [v for v in values if v is not None]
    if not nums:
        return None
    return round(sum(nums) / len(nums), 4)


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "pair":
        det, rec = load()
        score = pair(det, rec, Path(sys.argv[2]), Path(sys.argv[3]))
        print(json.dumps({"cosine": score}))
        return
    if len(sys.argv) == 3 and sys.argv[1] == "video":
        det, rec = load()
        ref = embed(det, rec, Path(sys.argv[2]))
        # unused; video scoring stays in the full report
        print(json.dumps({"ok": ref is not None}))
        return
    det, rec = load()
    head = CHARS / f"{ADH}-headshot.png"
    genuine_files = [
        CHARS / f"{ADH}-front.png",
        CHARS / f"{ADH}-identity.png",
        CHARS / f"{ADH}-three_quarter_body.png",
        CHARS / f"{ADH}-three_quarter_body.jpg",
    ]
    impostor_ids = [
        "fa0b391d-2d76-4940-8c55-54101382e22c",
        "9d627798-1d6e-4f82-803c-3ad43b173a17",
        "d6d493fd-46a2-4e23-82c8-95b5cc073369",
        "6587a0ef-8851-49ac-8b09-105ee9b909a7",
        "a6b9aa34-794c-4074-a591-d0f62cb4d088",
    ]
    genuine = []
    for other in genuine_files:
        if not other.exists():
            continue
        score = pair(det, rec, head, other)
        genuine.append({"file": other.name, "cosine": score})
    impostors = []
    for cid in impostor_ids:
        other = CHARS / f"{cid}-headshot.png"
        score = pair(det, rec, head, other) if other.exists() else None
        impostors.append({"id": cid, "file": other.name, "exists": other.exists(), "cosine": score})
    mean_g = mean([row["cosine"] for row in genuine])
    mean_i = mean([row["cosine"] for row in impostors])
    if mean_g is None or mean_i is None:
        print(json.dumps({"ok": False, "genuine": genuine, "impostors": impostors, "note": "calibration pair missing"}))
        return
    threshold = round(max(FLOOR, (mean_g + mean_i) / 2), 4)
    ref = embed(det, rec, head)
    takes = []
    for name in ("talking-review-wan-prime.mp4", "unbox-wan-prime.mp4", "hands-demo-wan-prime.mp4"):
        video = BAKE / name
        samples = []
        for frame in frames(video):
            samples.append(score_frame(det, rec, frame, ref))
        takes.append({
            "file": name,
            "frames": samples,
            "median": median(samples),
            "pass": median(samples) is not None and median(samples) >= threshold,
        })
    print(json.dumps({
        "ok": True,
        "method": "opencv-yunet-sface-cosine",
        "floor": FLOOR,
        "meanGenuine": mean_g,
        "meanImpostor": mean_i,
        "threshold": threshold,
        "genuine": genuine,
        "impostors": impostors,
        "takes": takes,
    }, indent=2))


if __name__ == "__main__":
    main()
