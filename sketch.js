let gridSize = 55, cols = 11, rows = 11, showGrid = true;
let placedImages = [], selectedIndices = [], interactionMode = null;
let drawingLayer, isBrushActive = false, isEraserActive = false, isCollageMode = false;
let brushColor = "#111111", dragOffsets = [], selectedIndex = -1;
let isSettingDestination = true, tempDestX, tempDestY, flashCounter = 0;

// Sistema de historial
let historyStack = [];
let redoStack = [];

function setup() {
    let container = document.getElementById('canvas-container');
    createCanvas(cols * gridSize, rows * gridSize).parent(container);
    drawingLayer = createGraphics(width, height);
    setupControls();
    saveState();
}

function draw() {
    background(document.getElementById('color-bg').value);
    
    // 1. Dibujar Imágenes
    placedImages.forEach((item, i) => {
        push();
        translate(item.x + item.w/2, item.y + item.h/2);
        rotate(item.angle || 0);
        imageMode(CENTER);
        image(item.img, 0, 0, item.w, item.h);
        
        // Manejadores solo visibles en Modo Edición (Ningún modo activo)
        if (selectedIndices.includes(i) && !isAnyToolActive()) {
            noFill(); stroke(0, 120, 255); strokeWeight(2);
            rectMode(CENTER); rect(0, 0, item.w + 2, item.h + 2);
            fill(255); stroke(0, 120, 255); rect(item.w/2, item.h/2, 10, 10); // Escala
            fill(0, 255, 120); stroke(0); line(0, -item.h/2, 0, -item.h/2 - 20); ellipse(0, -item.h/2 - 20, 8, 8); // Rotación
        }
        pop();
    });

    // 2. Rejilla
    if (showGrid) {
        stroke(200, 100); strokeWeight(1);
        for (let x = 0; x <= width; x += gridSize) line(x, 0, x, height);
        for (let y = 0; y <= height; y += gridSize) line(0, y, width, y);
    }

    image(drawingLayer, 0, 0);
    if (isCollageMode) drawCollageUI();
}

function isAnyToolActive() {
    return isBrushActive || isCollageMode || isEraserActive;
}

function setupControls() {
    const updateSize = () => {
        resizeCanvas(cols * gridSize, rows * gridSize);
        let temp = drawingLayer.get();
        drawingLayer = createGraphics(width, height);
        drawingLayer.image(temp, 0, 0);
        document.getElementById('cols-val').innerText = cols;
        document.getElementById('rows-val').innerText = rows;
        document.getElementById('grid-size-val').innerText = gridSize + "px";
    };

    // Sliders de retícula
    document.getElementById('slider-grid').oninput = (e) => { gridSize = parseInt(e.target.value); updateSize(); };
    document.getElementById('slider-cols').oninput = (e) => { cols = parseInt(e.target.value); updateSize(); };
    document.getElementById('slider-rows').oninput = (e) => { rows = parseInt(e.target.value); updateSize(); };

    // Botón Rejilla Libre
    document.getElementById('btn-show-grid').onclick = (e) => {
        showGrid = !showGrid;
        e.target.classList.toggle('active', showGrid);
        e.target.innerText = showGrid ? "REJILLA: ON" : "REJILLA: OFF";
    };

    // Herramientas
    document.getElementById('btn-brush-mode').onclick = () => { isBrushActive = !isBrushActive; isCollageMode = isEraserActive = false; updateUI(); };
    document.getElementById('btn-collage-mode').onclick = () => { isCollageMode = !isCollageMode; isBrushActive = isEraserActive = false; isSettingDestination = true; updateUI(); };
    document.getElementById('btn-eraser-mode').onclick = () => { isEraserActive = !isEraserActive; isBrushActive = isCollageMode = false; updateUI(); };
    
    // Historial
    document.getElementById('btn-undo').onclick = undo;
    document.getElementById('btn-redo').onclick = redo;

    // Acciones
    document.getElementById('btn-delete-sel').onclick = () => { placedImages = placedImages.filter((_, i) => !selectedIndices.includes(i)); selectedIndices = []; saveState(); };
    document.getElementById('btn-clear').onclick = () => { placedImages = []; drawingLayer.clear(); saveState(); };

    document.getElementById('image-upload').onchange = (e) => {
        let file = e.target.files[0];
        if (file) {
            let reader = new FileReader();
            reader.onload = (ev) => {
                loadImage(ev.target.result, img => {
                    placedImages.push({ img, x: 50, y: 50, w: 200, h: 200*(img.height/img.width), aspect: img.height/img.width, angle: 0 });
                    selectedIndices = [placedImages.length - 1];
                    addToGallery('gallery-photos', ev.target.result, img);
                    saveState();
                });
            };
            reader.readAsDataURL(file);
        }
    };

    document.getElementById('btn-export').onclick = () => {
        let prevGrid = showGrid; let prevSel = [...selectedIndices];
        showGrid = false; selectedIndices = [];
        draw(); 
        let dataUrl = canvas.toDataURL("image/png");
        saveCanvas('mono-export', 'png');
        loadImage(dataUrl, img => addToGallery('gallery-exports', dataUrl, img));
        showGrid = prevGrid; selectedIndices = prevSel;
    };
}

function mousePressed() {
    if (!mouseInCanvas()) return;

    // BLOQUEO DE MOVIMIENTO: Si hay herramienta activa, ignoramos selección
    if (isAnyToolActive()) {
        if (isCollageMode && selectedIndices.length > 0) {
            let gx = floor(mouseX / gridSize) * gridSize;
            let gy = floor(mouseY / gridSize) * gridSize;
            handleCollageAction(gx, gy);
        }
        return; 
    }

    // Lógica de Selección y Transformación (Solo si no hay herramientas activas)
    let hit = -1, part = 'body';
    for (let i = placedImages.length - 1; i >= 0; i--) {
        let it = placedImages[i];
        let { rx, ry } = getLocalCoords(it);
        if (selectedIndices.includes(i)) {
            if (dist(rx, ry, it.w/2, it.h/2) < 15) { hit = i; part = 'scale'; break; }
            if (dist(rx, ry, 0, -it.h/2 - 20) < 15) { hit = i; part = 'rotate'; break; }
        }
        if (abs(rx) < it.w/2 && abs(ry) < it.h/2) { hit = i; part = 'body'; break; }
    }

    if (hit !== -1) {
        if (part === 'body') {
            if (!keyIsDown(SHIFT)) selectedIndices = [hit];
            else if (!selectedIndices.includes(hit)) selectedIndices.push(hit);
            interactionMode = 'move';
            dragOffsets = selectedIndices.map(idx => ({ idx, offX: mouseX - placedImages[idx].x, offY: mouseY - placedImages[idx].y }));
        } else {
            selectedIndex = hit; interactionMode = part;
        }
    } else { selectedIndices = []; interactionMode = null; }
    updateUI();
}

function handleCollageAction(gx, gy) {
    if (isSettingDestination) {
        tempDestX = gx; tempDestY = gy; isSettingDestination = false;
    } else {
        let it = placedImages[selectedIndices[0]];
        let { rx, ry } = getLocalCoords(it);
        let sourceX = map(rx, -it.w/2, it.w/2, 0, it.img.width);
        let sourceY = map(ry, -it.h/2, it.h/2, 0, it.img.height);
        let sw = (gridSize / it.w) * it.img.width;
        let sh = (gridSize / it.h) * it.img.height;
        let portion = it.img.get(sourceX - sw/2, sourceY - sh/2, sw, sh);
        placedImages.push({ img: portion, x: tempDestX, y: tempDestY, w: gridSize, h: gridSize, aspect: 1, angle: 0 });
        isSettingDestination = true; flashCounter = 15;
        saveState();
    }
}

function mouseDragged() {
    if (isAnyToolActive()) {
        if (isBrushActive && mouseInCanvas()) {
            drawingLayer.noStroke(); drawingLayer.fill(document.getElementById('color-brush').value);
            drawingLayer.rect(floor(mouseX/gridSize)*gridSize, floor(mouseY/gridSize)*gridSize, gridSize, gridSize);
        }
        if (isEraserActive && mouseInCanvas()) {
            drawingLayer.erase(); drawingLayer.ellipse(mouseX, mouseY, document.getElementById('slider-eraser').value); drawingLayer.noErase();
        }
        return;
    }

    if (!interactionMode) return;
    let it = placedImages[selectedIndex || selectedIndices[0]];

    if (interactionMode === 'move') {
        dragOffsets.forEach(off => {
            let item = placedImages[off.idx];
            let nx = mouseX - off.offX, ny = mouseY - off.offY;
            item.x = showGrid ? floor(nx/gridSize)*gridSize : nx;
            item.y = showGrid ? floor(ny/gridSize)*gridSize : ny;
        });
    } else if (interactionMode === 'scale') {
        let { rx, ry } = getLocalCoords(it);
        it.w = max(20, rx * 2);
        it.h = it.w * it.aspect;
    } else if (interactionMode === 'rotate') {
        it.angle = atan2(mouseY - (it.y + it.h/2), mouseX - (it.x + it.h/2)) + HALF_PI;
    }
}

function mouseReleased() { if (interactionMode || isBrushActive || isEraserActive) saveState(); interactionMode = null; }

function getLocalCoords(it) {
    let dx = mouseX - (it.x + it.w/2), dy = mouseY - (it.y + it.h/2);
    let angle = -(it.angle || 0);
    return { rx: dx * cos(angle) - dy * sin(angle), ry: dx * sin(angle) + dy * cos(angle) };
}

function drawCollageUI() {
    let gx = floor(mouseX / gridSize) * gridSize;
    let gy = floor(mouseY / gridSize) * gridSize;
    noFill(); strokeWeight(3);
    if (flashCounter > 0) { stroke(0, 255, 0); flashCounter--; }
    else if (isSettingDestination) stroke(0, 0, 255);
    else { stroke(255, 0, 0); push(); fill(255, 0, 0, 40); rect(tempDestX, tempDestY, gridSize, gridSize); pop(); }
    rect(gx, gy, gridSize, gridSize);
}

function addToGallery(galId, url, img) {
    const gal = document.getElementById(galId);
    const e = document.createElement('img');
    e.src = url;
    e.onclick = () => {
        placedImages.push({ img, x: 50, y: 50, w: 200, h: 200*(img.height/img.width), aspect: img.height/img.width, angle: 0 });
        selectedIndices = [placedImages.length - 1];
        saveState();
    };
    gal.insertBefore(e, gal.firstChild);
}

function saveState() {
    if (!interactionMode && !mouseIsPressed) redoStack = []; 
    historyStack.push({ imgs: placedImages.map(i => ({...i})), draw: drawingLayer.get() });
    if (historyStack.length > 50) historyStack.shift();
}

function undo() {
    if (historyStack.length > 1) {
        redoStack.push(historyStack.pop());
        applyState(historyStack[historyStack.length - 1]);
    }
}

function redo() {
    if (redoStack.length > 0) {
        let state = redoStack.pop();
        historyStack.push(state);
        applyState(state);
    }
}

function applyState(state) {
    placedImages = state.imgs.map(i => ({...i}));
    drawingLayer.clear(); drawingLayer.image(state.draw, 0, 0);
}

function updateUI() {
    document.getElementById('select-count-display').innerText = selectedIndices.length;
    document.getElementById('btn-brush-mode').classList.toggle('active', isBrushActive);
    document.getElementById('btn-collage-mode').classList.toggle('active', isCollageMode);
    document.getElementById('btn-eraser-mode').classList.toggle('active', isEraserActive);
    
    const status = document.getElementById('move-status');
    if (isAnyToolActive()) {
        status.innerText = "MOVIMIENTO BLOQUEADO"; status.style.color = "#e53e3e";
    } else {
        status.innerText = "MODO EDICIÓN LIBRE"; status.style.color = "#38a169";
    }
}

function mouseInCanvas() { return mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height; }