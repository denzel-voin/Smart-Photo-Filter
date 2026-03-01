let originalImageData= null;
let resultBlob= null;
let cvReady= false;

const API_URL = '/api/process';

function onOpenCvReady() {
    cvReady = true;
    console.log('OpenCV.js ready');
}

const dropzone       = document.getElementById('dropzone');
const fileInput      = document.getElementById('fileInput');
const canvasDual     = document.getElementById('canvasDual');
const canvasOrig     = document.getElementById('canvasOriginal');
const canvasResult   = document.getElementById('canvasResult');
const resultEmpty    = document.getElementById('resultEmpty');
const cardResult     = document.getElementById('cardResult');
const statusBar      = document.getElementById('statusBar');
const statusText     = document.getElementById('statusText');
const actionBar      = document.getElementById('actionBar');
const btnDownload    = document.getElementById('btnDownload');
const spinnerOverlay = document.getElementById('spinnerOverlay');
const spinnerLabel   = document.getElementById('spinnerLabel');

['dragenter', 'dragover'].forEach(e =>
    dropzone.addEventListener(e, ev => { ev.preventDefault(); dropzone.classList.add('drag-over'); })
);
['dragleave', 'drop'].forEach(e =>
    dropzone.addEventListener(e, ev => { ev.preventDefault(); dropzone.classList.remove('drag-over'); })
);
dropzone.addEventListener('drop',  ev => { if (ev.dataTransfer.files[0]) loadImage(ev.dataTransfer.files[0]); });
dropzone.addEventListener('click', ()  => fileInput.click());
fileInput.addEventListener('change',() => { if (fileInput.files[0]) loadImage(fileInput.files[0]); });

function loadImage(file) {
    if (!file.type.startsWith('image/')) { showStatus('Выберите файл изображения', 'err'); return; }

    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const maxW = 900, maxH = 600;
            let w = img.width, h = img.height;
            if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
            if (h > maxH) { w = Math.round(w * maxH / h); h = maxH; }

            canvasOrig.width  = w;
            canvasOrig.height = h;
            const ctx = canvasOrig.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            originalImageData = ctx.getImageData(0, 0, w, h);

            dropzone.style.display  = 'none';
            canvasDual.style.display = 'grid';
            actionBar.style.display  = 'flex';
            showStatus(`Загружено: ${file.name} (${w}×${h}px)`, 'ok');
            enableButtons(true);
            clearResult();
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function showStatus(msg, type = '') {
    statusBar.style.display = 'flex';
    statusBar.className     = 'status-bar ' + type;
    statusText.textContent  = msg;
}

function enableButtons(on) {
    ['btnInvert','btnGray','btnBlur','btnFaces','btnBg','btnEdges']
        .forEach(id => { document.getElementById(id).disabled = !on; });
}

function clearResult() {
    canvasResult.style.display = 'none';
    resultEmpty.style.display  = 'flex';
    cardResult.classList.remove('result-active');
    btnDownload.disabled = true;
    resultBlob = null;
}

function showResultCanvas(imageData) {
    canvasResult.width  = imageData.width;
    canvasResult.height = imageData.height;
    canvasResult.getContext('2d').putImageData(imageData, 0, 0);
    canvasResult.style.display = 'block';
    resultEmpty.style.display  = 'none';
    cardResult.classList.add('result-active');
}

function showResultFromBlob(blob) {
    resultBlob = blob;
    const url  = URL.createObjectURL(blob);
    const img  = new Image();
    img.onload = () => {
        canvasResult.width  = img.width;
        canvasResult.height = img.height;
        canvasResult.getContext('2d').drawImage(img, 0, 0);
        canvasResult.style.display = 'block';
        resultEmpty.style.display  = 'none';
        cardResult.classList.add('result-active');
        btnDownload.disabled = false;
    };
    img.src = url;
}

function applyClientFilter(type) {
    if (!originalImageData) return;
    if (!cvReady) { showStatus('OpenCV.js ещё не загружен, подождите…', 'err'); return; }

    showStatus('Применяется фильтр…', 'info');

    try {
        const src = cv.matFromImageData(originalImageData);
        let dst   = new cv.Mat();

        switch (type) {
            case 'invert': {
                const channels = new cv.MatVector();
                cv.split(src, channels);
                for (let i = 0; i < 3; i++) {
                    const ch = channels.get(i);
                    cv.bitwise_not(ch, ch);
                    channels.set(i, ch);
                    ch.delete();
                }
                cv.merge(channels, dst);
                channels.delete();
                break;
            }

            case 'grayscale': {
                const gray = new cv.Mat();
                cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
                cv.cvtColor(gray, dst,  cv.COLOR_GRAY2RGBA);
                gray.delete();
                break;
            }

            case 'blur':
                cv.GaussianBlur(src, dst, new cv.Size(15, 15), 0, 0, cv.BORDER_DEFAULT);
                break;

            default:
                dst = src.clone();
        }

        const resultData = new ImageData(new Uint8ClampedArray(dst.data), dst.cols, dst.rows);
        showResultCanvas(resultData);
        canvasResult.toBlob(b => { resultBlob = b; btnDownload.disabled = false; }, 'image/jpeg', 0.95);
        showStatus(`Фильтр применён: ${type}`, 'ok');

        src.delete();
        dst.delete();
    } catch (err) {
        showStatus('Ошибка OpenCV: ' + err.message, 'err');
    }
}

async function applyServerOp(operation) {
    if (!originalImageData) return;

    const blob = await new Promise(resolve => canvasOrig.toBlob(resolve, 'image/jpeg', 0.92));

    const labels = {
        detect_faces: 'Поиск лиц (Haar cascade)…',
        remove_bg:    'Удаление фона (GrabCut)…',
        find_edges:   'Нахождение контуров (Canny)…',
    };

    spinnerLabel.textContent = labels[operation] ?? 'ОБРАБОТКА…';
    spinnerOverlay.classList.add('visible');
    enableButtons(false);
    showStatus(labels[operation], 'info');

    try {
        const form = new FormData();
        form.append('image',     blob, 'image.jpg');
        form.append('operation', operation);

        const res = await fetch(API_URL, { method: 'POST', body: form });

        if (!res.ok) {
            const err = await res.json().catch(() => ({ error: 'Ошибка сервера' }));
            throw new Error(err.error ?? `HTTP ${res.status}`);
        }

        showResultFromBlob(await res.blob());
        showStatus(`Готово: ${operation}`, 'ok');
    } catch (err) {
        showStatus('Ошибка: ' + err.message, 'err');
        console.error(err);
    } finally {
        spinnerOverlay.classList.remove('visible');
        enableButtons(true);
    }
}

function downloadResult() {
    if (!resultBlob) return;
    const ext = resultBlob.type === 'image/png' ? 'png' : 'jpg';
    const a   = Object.assign(document.createElement('a'), {
        href:     URL.createObjectURL(resultBlob),
        download: `smart_filter_result.${ext}`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
}

function resetAll() {
    originalImageData = null;
    resultBlob        = null;

    dropzone.style.display   = 'flex';
    canvasDual.style.display = 'none';
    actionBar.style.display  = 'none';
    statusBar.style.display  = 'none';

    enableButtons(false);
    fileInput.value = '';
    clearResult();

    [canvasOrig, canvasResult].forEach(c =>
        c.getContext('2d').clearRect(0, 0, c.width, c.height)
    );
}