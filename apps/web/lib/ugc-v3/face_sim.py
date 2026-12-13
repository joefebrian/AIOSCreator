"""ArcFace cosine between a still and one video frame. Prints one JSON line.

Exits 0 even when insightface is not installed. available=false is the result.
"""
import json
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print(json.dumps({"available": False, "cosine": None, "note": "usage: face_sim.py still frame"}))
        return 0
    try:
        import cv2
        import insightface
        import numpy as np
    except Exception as err:
        print(json.dumps({"available": False, "cosine": None, "note": f"insightface is not installed ({err.__class__.__name__})"}))
        return 0
    still = cv2.imread(sys.argv[1])
    frame = cv2.imread(sys.argv[2])
    if still is None or frame is None:
        print(json.dumps({"available": True, "cosine": None, "note": "could not read an image"}))
        return 0
    app = insightface.app.FaceAnalysis(name="buffalo_l")
    app.prepare(ctx_id=-1, det_size=(640, 640))

    def embed(image):
        faces = app.get(image)
        if not faces:
            return None
        faces.sort(key=lambda face: (face.bbox[2] - face.bbox[0]) * (face.bbox[3] - face.bbox[1]), reverse=True)
        vec = np.asarray(faces[0].normed_embedding, dtype=np.float32)
        return vec

    a = embed(still)
    b = embed(frame)
    if a is None or b is None:
        print(json.dumps({"available": True, "cosine": None, "note": "no face in the still or the frame"}))
        return 0
    cosine = float(np.dot(a, b))
    print(json.dumps({"available": True, "cosine": round(cosine, 4), "note": "buffalo_l ArcFace, CPU"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
