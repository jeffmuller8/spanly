/**
 * Spanly - Instagram Panorama Splitter
 */

(function() {
  'use strict';

  // Constants
  const OUTPUT_WIDTH = 1080;
  const MIN_HEIGHT = 566;
  const MAX_HEIGHT = 1440;
  const PREVIEW_WIDTH = 1080;

  // State
  let currentImage = null;
  let tileCount = 2;
  let outputHeight = MAX_HEIGHT;
  let panY = 0;  // 0 = top, 1 = bottom
  let generatedTiles = [];

  // DOM Elements
  const uploadZone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('file-input');
  const previewSection = document.getElementById('preview-section');
  const imageContainer = document.getElementById('image-container');
  const originalImage = document.getElementById('original-image');
  const splitOverlay = document.getElementById('split-overlay');
  const imageInfo = document.getElementById('image-info');
  const tilesContainer = document.getElementById('tiles-container');
  const resetBtn = document.getElementById('reset-btn');
  const tileCountButtons = document.querySelectorAll('.tile-count-btn');
  const heightSlider = document.getElementById('zoom-slider');
  const canvas = document.getElementById('processing-canvas');
  const ctx = canvas.getContext('2d');

  // Modal elements
  const previewModal = document.getElementById('preview-modal');
  const modalClose = document.getElementById('modal-close');
  const carouselTrack = document.getElementById('carousel-track');
  const carouselDots = document.getElementById('carousel-dots');
  const carouselPrev = document.getElementById('carousel-prev');
  const carouselNext = document.getElementById('carousel-next');
  let currentSlide = 0;

  // Drag state
  let isDragging = false;
  let dragStartY = 0;
  let dragStartPanY = 0;

  function init() {
    setupEventListeners();
    if (heightSlider) {
      heightSlider.min = MIN_HEIGHT;
      heightSlider.max = MAX_HEIGHT;
      heightSlider.value = MAX_HEIGHT;
    }
  }

  function setupEventListeners() {
    if (uploadZone && fileInput) {
      uploadZone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', handleFileSelect);
      uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
      uploadZone.addEventListener('dragleave', (e) => { e.preventDefault(); uploadZone.classList.remove('drag-over'); });
      uploadZone.addEventListener('drop', handleDrop);
    }

    tileCountButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        tileCount = parseInt(btn.dataset.count);
        updateTileCountButtons();
        updateSliderMax();
        updatePreview();
        generateTiles();
      });
    });

    if (resetBtn) resetBtn.addEventListener('click', reset);
    if (heightSlider) heightSlider.addEventListener('input', handleHeightChange);

    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (previewModal) {
      const backdrop = previewModal.querySelector('.modal-backdrop');
      if (backdrop) backdrop.addEventListener('click', closeModal);
    }
    if (carouselPrev) carouselPrev.addEventListener('click', () => goToSlide(currentSlide - 1));
    if (carouselNext) carouselNext.addEventListener('click', () => goToSlide(currentSlide + 1));
    document.addEventListener('keydown', handleModalKeydown);

    if (imageContainer) {
      imageContainer.addEventListener('mousedown', startPan);
      imageContainer.addEventListener('touchstart', startPan, { passive: false });
      document.addEventListener('mousemove', onPan);
      document.addEventListener('touchmove', onPan, { passive: false });
      document.addEventListener('mouseup', endPan);
      document.addEventListener('touchend', endPan);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  }

  function handleFileSelect(e) {
    if (e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  }

  function processFile(file) {
    if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
      alert('Please upload a JPG, PNG, or WebP image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        currentImage = img;
        panY = 0;
        outputHeight = MAX_HEIGHT;
        if (heightSlider) heightSlider.value = MAX_HEIGHT;
        showPreview();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  function showPreview() {
    uploadZone.style.display = 'none';
    previewSection.classList.remove('hidden');
    updateSliderMax();
    updatePreview();
    updateImageInfo();
    generateTiles();
  }

  function updateSliderMax() {
    if (!currentImage || !heightSlider) return;

    // Calculate max height that preserves aspect ratio
    // Each tile has width = imageWidth / tileCount, and we output at OUTPUT_WIDTH
    // To preserve aspect ratio: outputHeight / OUTPUT_WIDTH = srcH / srcTileW
    // maxHeight = OUTPUT_WIDTH * imageHeight / (imageWidth / tileCount)
    const maxAllowedHeight = Math.floor(OUTPUT_WIDTH * currentImage.height * tileCount / currentImage.width);
    const clampedMax = Math.min(maxAllowedHeight, MAX_HEIGHT);

    heightSlider.max = Math.max(MIN_HEIGHT, clampedMax);

    // Clamp current value if needed
    if (outputHeight > clampedMax) {
      outputHeight = clampedMax;
      heightSlider.value = clampedMax;
    }
  }

  function updatePreview() {
    if (!currentImage) return;

    // Display image at 1080px wide (same as output width)
    const imgAspect = currentImage.width / currentImage.height;
    const displayWidth = PREVIEW_WIDTH;
    const displayHeight = displayWidth / imgAspect;

    // Container shows the full image
    imageContainer.style.width = displayWidth + 'px';
    imageContainer.style.height = displayHeight + 'px';

    originalImage.src = currentImage.src;
    originalImage.style.width = displayWidth + 'px';
    originalImage.style.height = displayHeight + 'px';
    originalImage.style.transform = 'none';

    // Overlay height = outputHeight / tileCount (each tile captures this much height)
    // This maintains aspect ratio: srcTileW/srcH = OUTPUT_WIDTH/outputHeight
    const overlayH = Math.min(outputHeight / tileCount, displayHeight);
    const maxPanOffset = Math.max(0, displayHeight - overlayH);
    const overlayTop = panY * maxPanOffset;

    drawOverlay(displayWidth, overlayH, overlayTop, displayHeight);
  }

  function drawOverlay(width, height, top, containerHeight) {
    splitOverlay.innerHTML = '';
    if (!currentImage) return;

    const tileWidth = width / tileCount;

    // Top mask
    if (top > 0) {
      const mask = document.createElement('div');
      mask.style.cssText = `position:absolute;left:0;top:0;width:100%;height:${top}px;background:rgba(0,0,0,0.6);pointer-events:none;`;
      splitOverlay.appendChild(mask);
    }

    // Bottom mask
    const bottomTop = top + height;
    const bottomH = containerHeight - bottomTop;
    if (bottomH > 0) {
      const mask = document.createElement('div');
      mask.style.cssText = `position:absolute;left:0;top:${bottomTop}px;width:100%;height:${bottomH}px;background:rgba(0,0,0,0.6);pointer-events:none;`;
      splitOverlay.appendChild(mask);
    }

    // Border
    const border = document.createElement('div');
    border.style.cssText = `position:absolute;left:0;top:${top}px;width:${width}px;height:${height}px;border:2px solid rgba(255,255,255,0.9);box-sizing:border-box;pointer-events:none;`;
    splitOverlay.appendChild(border);

    // Dividers
    for (let i = 1; i < tileCount; i++) {
      const line = document.createElement('div');
      line.style.cssText = `position:absolute;left:${tileWidth * i}px;top:${top}px;width:2px;height:${height}px;background:rgba(255,255,255,0.7);pointer-events:none;`;
      splitOverlay.appendChild(line);
    }
  }

  function handleHeightChange(e) {
    outputHeight = parseInt(e.target.value);
    updatePreview();
    updateImageInfo();
    generateTiles();
  }

  function startPan(e) {
    if (!currentImage) return;
    e.preventDefault();
    isDragging = true;
    imageContainer.classList.add('dragging');
    dragStartY = e.touches ? e.touches[0].clientY : e.clientY;
    dragStartPanY = panY;
  }

  function onPan(e) {
    if (!isDragging || !currentImage) return;
    e.preventDefault();

    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const deltaY = clientY - dragStartY;

    const imgAspect = currentImage.width / currentImage.height;
    const displayHeight = PREVIEW_WIDTH / imgAspect;
    const overlayH = Math.min(outputHeight / tileCount, displayHeight);
    const maxPanOffset = Math.max(0, displayHeight - overlayH);

    if (maxPanOffset > 0) {
      panY = Math.max(0, Math.min(1, dragStartPanY + deltaY / maxPanOffset));
    }
    updatePreview();
  }

  function endPan() {
    if (isDragging) {
      isDragging = false;
      imageContainer.classList.remove('dragging');
      generateTiles();
    }
  }

  function generateTiles() {
    if (!currentImage) return;

    tilesContainer.innerHTML = '';
    generatedTiles = [];

    // Calculate source region
    const imgAspect = currentImage.width / currentImage.height;
    const displayHeight = PREVIEW_WIDTH / imgAspect;
    // Each tile captures outputHeight/tileCount of the display height
    const overlayH = Math.min(outputHeight / tileCount, displayHeight);
    const maxPanOffset = Math.max(0, displayHeight - overlayH);
    const overlayTop = panY * maxPanOffset;

    // Convert to source coordinates
    const scale = currentImage.height / displayHeight;
    const srcY = overlayTop * scale;
    const srcH = overlayH * scale;
    const srcTileW = currentImage.width / tileCount;

    // Actual output height preserving aspect ratio
    const actualOutputHeight = Math.round(overlayH * tileCount);

    for (let i = 0; i < tileCount; i++) {
      const srcX = srcTileW * i;

      canvas.width = OUTPUT_WIDTH;
      canvas.height = actualOutputHeight;

      ctx.drawImage(
        currentImage,
        srcX, srcY, srcTileW, srcH,
        0, 0, OUTPUT_WIDTH, actualOutputHeight
      );

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      generatedTiles.push({ data: dataUrl, name: `slide-${i + 1}.jpg` });

      const preview = document.createElement('div');
      preview.className = 'tile-preview';

      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = `Slide ${i + 1}`;
      img.addEventListener('click', () => openModal(i));

      const label = document.createElement('div');
      label.className = 'tile-label';
      label.textContent = `Slide ${i + 1}`;

      const btn = document.createElement('button');
      btn.className = 'tile-download-btn';
      btn.textContent = 'Download';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `slide-${i + 1}.jpg`;
        link.click();
      });

      preview.appendChild(img);
      preview.appendChild(label);
      preview.appendChild(btn);
      tilesContainer.appendChild(preview);
    }
  }

  function openModal(startIndex = 0) {
    if (generatedTiles.length === 0) return;
    carouselTrack.innerHTML = '';
    carouselDots.innerHTML = '';

    generatedTiles.forEach((tile, i) => {
      const slide = document.createElement('div');
      slide.className = 'carousel-slide';
      const img = document.createElement('img');
      img.src = tile.data;
      slide.appendChild(img);
      carouselTrack.appendChild(slide);

      const dot = document.createElement('div');
      dot.className = 'carousel-dot';
      dot.addEventListener('click', () => goToSlide(i));
      carouselDots.appendChild(dot);
    });

    currentSlide = startIndex;
    updateCarousel();
    previewModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    previewModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function goToSlide(index) {
    if (index < 0 || index >= generatedTiles.length) return;
    currentSlide = index;
    updateCarousel();
  }

  function updateCarousel() {
    carouselTrack.querySelectorAll('.carousel-slide').forEach((s, i) => {
      s.style.display = i === currentSlide ? 'block' : 'none';
    });
    carouselDots.querySelectorAll('.carousel-dot').forEach((d, i) => {
      d.classList.toggle('active', i === currentSlide);
    });
    if (carouselPrev) carouselPrev.disabled = currentSlide === 0;
    if (carouselNext) carouselNext.disabled = currentSlide === generatedTiles.length - 1;
  }

  function handleModalKeydown(e) {
    if (previewModal.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeModal();
    else if (e.key === 'ArrowLeft') goToSlide(currentSlide - 1);
    else if (e.key === 'ArrowRight') goToSlide(currentSlide + 1);
  }

  function updateTileCountButtons() {
    tileCountButtons.forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.count) === tileCount);
    });
  }

  function updateImageInfo() {
    if (!currentImage) return;
    const imgAspect = currentImage.width / currentImage.height;
    const displayHeight = PREVIEW_WIDTH / imgAspect;
    const overlayH = Math.min(outputHeight / tileCount, displayHeight);
    const actualOutputHeight = Math.round(overlayH * tileCount);
    imageInfo.textContent = `Original: ${currentImage.width}×${currentImage.height} → Output: ${OUTPUT_WIDTH}×${actualOutputHeight} per tile`;
  }

  function reset() {
    currentImage = null;
    panY = 0;
    outputHeight = MAX_HEIGHT;
    tileCount = 2;
    generatedTiles = [];

    fileInput.value = '';
    if (heightSlider) heightSlider.value = MAX_HEIGHT;
    imageContainer.style.width = '';
    imageContainer.style.height = '';
    uploadZone.style.display = '';
    previewSection.classList.add('hidden');
    tilesContainer.innerHTML = '';
    splitOverlay.innerHTML = '';
    imageInfo.textContent = '';
    updateTileCountButtons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
