from flask import Flask, request, jsonify, send_file, render_template
from flask_cors import CORS
import cv2
import numpy as np
import io
import os

app = Flask(__name__)
CORS(app)

CASCADE_PATH = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
face_cascade = cv2.CascadeClassifier(CASCADE_PATH)

def decode_image(file_bytes: bytes) -> np.ndarray:
    nparr = np.frombuffer(file_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise ValueError("Could not decode image")
    return img


def encode_image(img: np.ndarray, fmt: str = 'JPEG') -> tuple:
    ext = '.png' if fmt == 'PNG' else '.jpg'
    success, buffer = cv2.imencode(ext, img)
    if not success:
        raise ValueError("Failed to encode image")
    return buffer.tobytes(), fmt


def detect_faces(img: np.ndarray) -> tuple:
    result = img.copy()
    gray = cv2.cvtColor(result, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)

    faces = face_cascade.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=5,
        minSize=(30, 30), flags=cv2.CASCADE_SCALE_IMAGE
    )

    colors = [(0, 255, 128), (255, 100, 50), (100, 150, 255), (255, 50, 150)]

    for i, (x, y, w, h) in enumerate(faces):
        color = colors[i % len(colors)]
        cv2.rectangle(result, (x, y), (x + w, y + h), color, 3)

        corner = min(w, h) // 5
        th = 4
        for px, py, dx, dy in [
            (x,     y,     1,  1), (x + w, y,     -1,  1),
            (x,     y + h, 1, -1), (x + w, y + h, -1, -1),
        ]:
            cv2.line(result, (px, py), (px + dx * corner, py), color, th)
            cv2.line(result, (px, py), (px, py + dy * corner), color, th)

        label = f"Face {i + 1}"
        font, scale, ft = cv2.FONT_HERSHEY_SIMPLEX, 0.7, 2
        (lw, lh), bl = cv2.getTextSize(label, font, scale, ft)
        cv2.rectangle(result, (x, y - lh - bl - 8), (x + lw + 8, y), color, -1)
        cv2.putText(result, label, (x + 4, y - bl - 4), font, scale, (0, 0, 0), ft)

    info = f"Detected: {len(faces)} face(s)"
    cv2.putText(result, info, (15, 35), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 4)
    cv2.putText(result, info, (15, 35), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 128), 2)

    return result, 'JPEG'


def remove_background(img: np.ndarray) -> tuple:
    from rembg import remove as rembg_remove
    from PIL import Image as PILImage

    img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    pil_img = PILImage.fromarray(img_rgb)

    pil_result = rembg_remove(pil_img)

    result = cv2.cvtColor(np.array(pil_result), cv2.COLOR_RGBA2BGRA)

    return result, 'PNG'


def find_edges(img: np.ndarray) -> tuple:
    result = img.copy()
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if len(img.shape) == 3 else img.copy()

    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    otsu, _ = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    edges = cv2.Canny(blurred, otsu * 0.5, otsu * 1.5)
    edges = cv2.dilate(edges, np.ones((2, 2), np.uint8), iterations=1)

    edge_colored = np.zeros_like(result)
    edge_colored[edges > 0] = [0, 220, 255]
    result = cv2.addWeighted(result, 0.75, edge_colored, 1.0, 0)

    return result, 'JPEG'


OPERATIONS = {
    'detect_faces': detect_faces,
    'remove_bg':    remove_background,
    'find_edges':   find_edges,
}


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/health')
def health():
    return jsonify({'status': 'ok', 'message': 'Smart Photo Filter API is running'})


@app.route('/api/process', methods=['POST'])
def process_image():
    if 'image' not in request.files:
        return jsonify({'error': 'No image provided'}), 400

    operation = request.form.get('operation', '').strip()
    if operation not in OPERATIONS:
        return jsonify({'error': f'Invalid operation. Choose from: {list(OPERATIONS)}'}), 400

    file_bytes = request.files['image'].read()
    if not file_bytes:
        return jsonify({'error': 'Empty image file'}), 400

    try:
        img = decode_image(file_bytes)
        result_img, fmt = OPERATIONS[operation](img)
        result_bytes, fmt = encode_image(result_img, fmt)

        mime = 'image/png' if fmt == 'PNG' else 'image/jpeg'
        ext  = 'png'       if fmt == 'PNG' else 'jpg'

        return send_file(
            io.BytesIO(result_bytes),
            mimetype=mime,
            download_name=f'result.{ext}'
        )
    except Exception as e:
        return jsonify({'error': f'Processing error: {str(e)}'}), 500


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 3000))
    app.run(debug=True, host='0.0.0.0', port=port)