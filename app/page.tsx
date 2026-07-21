"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chooseAnalysisWidth, findBestOverlap } from "./stitch";

const MAX_FILES = 12;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 80_000_000;
const GITHUB_URL = "https://github.com/lavenzaP/stitchline";

type LoadedImage = {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  previewUrl: string;
  width: number;
  height: number;
};

type Detection = {
  pixels: number;
  confidence: number;
};

type DrawOptions = {
  maxWidth: number;
  maxHeight: number;
  maxPixels: number;
  whiteBackground?: boolean;
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "Stitchline",
      alternateName: "스크린샷 이어붙이기",
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Windows, macOS, Android, iOS",
      browserRequirements: "자바스크립트를 지원하는 최신 웹 브라우저",
      description: "겹치는 부분을 자동으로 찾아 제거하고 여러 스크린샷을 한 장의 긴 이미지로 합치는 무료 도구",
      offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
      featureList: ["스크린샷 자동 이어붙이기", "겹치는 부분 제거", "브라우저 안에서만 처리", "PNG 및 JPG 저장"],
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "사진이 서버로 업로드되나요?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "아니요. 선택한 사진은 현재 브라우저 안에서만 처리되며 서버로 전송되지 않습니다.",
          },
        },
        {
          "@type": "Question",
          name: "아이폰과 갤럭시 스크린샷도 합칠 수 있나요?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "네. JPG, PNG, WebP 형식이면 기기와 관계없이 최대 12장까지 이어붙일 수 있습니다.",
          },
        },
      ],
    },
  ],
};

export default function Home() {
  const [images, setImages] = useState<LoadedImage[]>([]);
  const [overlaps, setOverlaps] = useState<number[]>([]);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [format, setFormat] = useState<"png" | "jpeg">("png");
  const [loading, setLoading] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detectVersion, setDetectVersion] = useState(0);
  const [status, setStatus] = useState("사진을 순서대로 선택하세요.");
  const [previewZoom, setPreviewZoom] = useState(200);
  const [draggingPreview, setDraggingPreview] = useState(false);
  const imagesRef = useRef(images);
  const previewDragRef = useRef({ active: false, pointerId: -1, x: 0, y: 0, left: 0, top: 0 });

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      disposeImages(imagesRef.current);
    },
    [],
  );

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const available = MAX_FILES - imagesRef.current.length;
    if (available <= 0) {
      setStatus(`사진은 최대 ${MAX_FILES}장까지 합칠 수 있습니다.`);
      return;
    }

    const files = Array.from(fileList)
      .filter(
        (file) =>
          ["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
          file.size <= MAX_FILE_BYTES,
      )
      .slice(0, available);
    if (!files.length) {
      setStatus("JPG, PNG, WebP 사진을 선택해 주세요.");
      return;
    }

    setLoading(true);
    const loaded: LoadedImage[] = [];
    for (const file of files) {
      const previewUrl = URL.createObjectURL(file);
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        if (bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) {
          bitmap.close();
          URL.revokeObjectURL(previewUrl);
          continue;
        }
        loaded.push({
          id: crypto.randomUUID(),
          name: file.name,
          bitmap,
          previewUrl,
          width: bitmap.width,
          height: bitmap.height,
        });
      } catch {
        URL.revokeObjectURL(previewUrl);
      }
    }

    if (loaded.length) {
      setImages((current) => [...current, ...loaded].slice(0, MAX_FILES));
      setStatus(`${loaded.length}장을 불러왔습니다. 겹치는 부분을 찾는 중입니다.`);
    } else {
      setStatus("사진을 읽지 못했습니다. 다른 파일로 다시 시도해 주세요.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (files.length) void addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  useEffect(() => {
    let cancelled = false;
    if (images.length < 2) {
      setOverlaps([]);
      setDetections([]);
      setDetecting(false);
      return;
    }

    async function detect() {
      setDetecting(true);
      const results: Detection[] = [];
      for (let index = 1; index < images.length; index += 1) {
        results.push(analysePair(images[index - 1], images[index]));
        await new Promise(requestAnimationFrame);
      }
      if (!cancelled) {
        setDetections(results);
        setOverlaps(results.map((result) => result.pixels));
        setStatus("자동 맞춤이 끝났습니다. 경계가 어색하면 슬라이더만 조절하세요.");
        setDetecting(false);
      }
    }

    void detect();
    return () => {
      cancelled = true;
    };
  }, [images, detectVersion]);

  function removeImage(index: number) {
    const target = images[index];
    target.bitmap.close();
    URL.revokeObjectURL(target.previewUrl);
    setImages((current) => current.filter((_, currentIndex) => currentIndex !== index));
  }

  function moveImage(index: number, direction: -1 | 1) {
    const destination = index + direction;
    if (destination < 0 || destination >= images.length) return;
    setImages((current) => {
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }

  function reset() {
    disposeImages(imagesRef.current);
    imagesRef.current = [];
    setImages([]);
    setOverlaps([]);
    setDetections([]);
    setStatus("사진을 순서대로 선택하세요.");
  }

  async function download() {
    if (images.length < 2) return;
    const canvas = document.createElement("canvas");
    const result = drawStitched(canvas, images, overlaps, {
      maxWidth: 16_384,
      maxHeight: 16_384,
      maxPixels: 60_000_000,
      whiteBackground: format === "jpeg",
    });
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const blob = await canvasToBlob(canvas, mime, 0.92);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stitchline-${new Date().toISOString().slice(0, 10)}.${format === "png" ? "png" : "jpg"}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setStatus(
      result.scaled
        ? "저장했습니다. 브라우저 한도를 넘지 않도록 긴 이미지는 자동으로 축소했습니다."
        : "긴 이미지를 저장했습니다.",
    );
  }

  function startPreviewDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const viewport = event.currentTarget;
    previewDragRef.current = {
      active: true,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    viewport.setPointerCapture(event.pointerId);
    setDraggingPreview(true);
  }

  function movePreviewDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.currentTarget.scrollLeft = drag.left - (event.clientX - drag.x);
    event.currentTarget.scrollTop = drag.top - (event.clientY - drag.y);
  }

  function stopPreviewDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    drag.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraggingPreview(false);
  }

  const working = loading || detecting;
  const previewWidth = images.length ? Math.min(...images.map((image) => image.width)) : 0;
  const previewHeight = images.reduce((total, image, index) => {
    const crop = index ? Math.min(image.height - 1, Math.max(0, overlaps[index - 1] ?? 0)) : 0;
    return total + ((image.height - crop) * previewWidth) / image.width;
  }, 0);
  const previewSize = previewWidth ? `${previewWidth.toLocaleString()} × ${Math.round(previewHeight).toLocaleString()} 결과` : "";

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <header className="site-header">
        <div className="header-inner">
          <a className="wordmark" href="#top" aria-label="Stitchline 처음으로">
            Stitchline
          </a>
          <nav aria-label="주요 링크">
            <a href="#guide">사용법</a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <main id="top">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">스크린샷 이어붙이기</h1>
          <p>여러 장의 캡처에서 겹치는 부분을 찾아 한 번만 남기고, 한 장의 긴 이미지로 만듭니다.</p>
          <div className="trust-line" aria-label="서비스 특징">
            <span>사진 업로드 없음</span>
            <span>회원가입 없음</span>
            <span>워터마크 없음</span>
          </div>
        </section>

        <section className="tool" aria-label="스크린샷 합치기 도구">
          <div className="tool-controls">
            <label
              className="drop-zone"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void addFiles(event.dataTransfer.files);
              }}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) => {
                  if (event.currentTarget.files) void addFiles(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
              <strong>{images.length ? "사진 더 추가" : "사진 선택"}</strong>
              <span>JPG, PNG, WebP · 최대 {MAX_FILES}장 · 붙여넣기 가능</span>
            </label>

            {images.length > 0 && (
              <>
                <div className="section-heading">
                  <h2>사진 순서</h2>
                  <button type="button" className="text-button" onClick={reset}>
                    모두 지우기
                  </button>
                </div>
                <ol className="image-list">
                  {images.map((image, index) => (
                    <li key={image.id}>
                      <img src={image.previewUrl} alt="" />
                      <div className="image-meta">
                        <strong>{index + 1}. {image.name}</strong>
                        <span>{image.width.toLocaleString()} × {image.height.toLocaleString()}</span>
                      </div>
                      <div className="order-buttons">
                        <button type="button" onClick={() => moveImage(index, -1)} disabled={index === 0} aria-label={`${image.name} 위로 이동`}>
                          ↑
                        </button>
                        <button type="button" onClick={() => moveImage(index, 1)} disabled={index === images.length - 1} aria-label={`${image.name} 아래로 이동`}>
                          ↓
                        </button>
                        <button type="button" onClick={() => removeImage(index)} aria-label={`${image.name} 삭제`}>
                          삭제
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}

            {images.length > 1 && (
              <div className="overlap-controls">
                <div className="section-heading">
                  <h2>겹치는 부분</h2>
                  <button type="button" className="text-button" onClick={() => setDetectVersion((version) => version + 1)} disabled={working}>
                    자동으로 다시 맞추기
                  </button>
                </div>
                {images.slice(1).map((image, index) => {
                  const max = Math.max(1, Math.floor(Math.min(images[index].height, image.height) * 0.88));
                  const value = Math.min(overlaps[index] ?? 0, max);
                  return (
                    <label className="overlap-row" key={`${images[index].id}-${image.id}`}>
                      <span>{index + 1} → {index + 2}</span>
                      <input
                        type="range"
                        min="0"
                        max={max}
                        step="1"
                        value={value}
                        onChange={(event) => {
                          const next = [...overlaps];
                          next[index] = Number(event.currentTarget.value);
                          setOverlaps(next);
                        }}
                        aria-label={`${index + 1}번과 ${index + 2}번 사진의 겹침 높이`}
                      />
                      <output>{value.toLocaleString()}px</output>
                      <span className="confidence">{confidenceLabel(detections[index]?.confidence ?? 0)}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="status" role="status" aria-live="polite">
              {working ? "사진을 처리하고 있습니다…" : status}
            </div>
          </div>

          <div className="preview-panel">
            <div className="preview-header">
              <h2>결과 미리보기</h2>
              <div className="preview-tools">
                {previewSize && <span>{previewSize}</span>}
                <label className="zoom-control">
                  확대
                  <select
                    value={previewZoom}
                    onChange={(event) => setPreviewZoom(Number(event.currentTarget.value))}
                    aria-label="미리보기 확대 비율"
                  >
                    <option value="100">100%</option>
                    <option value="200">200%</option>
                    <option value="300">300%</option>
                    <option value="400">400%</option>
                  </select>
                </label>
              </div>
            </div>
            {images.length ? (
              <div
                className="preview-viewport"
                data-dragging={draggingPreview}
                tabIndex={0}
                aria-label="결과 미리보기. 마우스로 드래그하거나 스크롤하여 이동할 수 있습니다."
                onPointerDown={startPreviewDrag}
                onPointerMove={movePreviewDrag}
                onPointerUp={stopPreviewDrag}
                onPointerCancel={stopPreviewDrag}
              >
                <div
                  className="preview-stack"
                  role="img"
                  aria-label="이어붙인 스크린샷 결과 미리보기"
                  style={{ width: `${previewZoom}%` }}
                >
                  {images.map((image, index) => {
                    const crop = index ? Math.min(image.height - 1, Math.max(0, overlaps[index - 1] ?? 0)) : 0;
                    return (
                      <div
                        className="preview-segment"
                        key={image.id}
                        style={{ aspectRatio: `${image.width} / ${image.height - crop}` }}
                      >
                        <img
                          src={image.previewUrl}
                          alt=""
                          draggable="false"
                          style={{ transform: `translateY(-${(crop / image.height) * 100}%)` }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="empty-preview">
                <div aria-hidden="true" className="paper-stack"><i /><i /><i /></div>
                <p>사진을 두 장 이상 선택하면<br />이어붙인 결과가 여기에 표시됩니다.</p>
              </div>
            )}
            <div className="export-row">
              <label>
                저장 형식
                <select value={format} onChange={(event) => setFormat(event.currentTarget.value as "png" | "jpeg")}>
                  <option value="png">PNG</option>
                  <option value="jpeg">JPG</option>
                </select>
              </label>
              <button type="button" className="primary-button" onClick={() => void download()} disabled={images.length < 2 || working}>
                긴 이미지 저장
              </button>
            </div>
          </div>
        </section>

        <section className="guide" id="guide">
          <h2>스크린샷을 잘 이어붙이는 방법</h2>
          <ol>
            <li><strong>조금 겹치게 캡처하세요.</strong><span>앞 사진의 마지막 내용이 다음 사진 위쪽에도 보이면 자동 감지가 정확해집니다.</span></li>
            <li><strong>위에서 아래 순서로 넣으세요.</strong><span>순서가 바뀌었다면 사진 옆 화살표로 바로 고칠 수 있습니다.</span></li>
            <li><strong>경계만 확인하고 저장하세요.</strong><span>반복되거나 잘린 부분이 보이면 해당 경계의 슬라이더를 조금 움직이세요.</span></li>
          </ol>
        </section>

        <section className="privacy-section">
          <div>
            <h2>사진은 이 기기 안에서만 처리됩니다</h2>
            <p>선택한 스크린샷은 서버로 전송하거나 저장하지 않습니다. 합치기와 다운로드는 브라우저의 Canvas 기능으로 끝납니다.</p>
          </div>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">소스 코드 확인</a>
        </section>

        <section className="faq">
          <h2>자주 묻는 질문</h2>
          <details>
            <summary>아이폰과 갤럭시 스크린샷도 되나요?</summary>
            <p>네. JPG, PNG, WebP 파일이면 휴대폰과 컴퓨터에서 모두 사용할 수 있습니다.</p>
          </details>
          <details>
            <summary>카카오톡이나 문자 캡처도 합칠 수 있나요?</summary>
            <p>가능합니다. 대화 내용이 조금씩 겹치도록 순서대로 캡처하면 중복 구간을 자동으로 찾습니다.</p>
          </details>
          <details>
            <summary>자동 맞춤이 틀리면 어떻게 하나요?</summary>
            <p>두 사진 사이의 슬라이더를 움직여 겹침 높이를 직접 조절할 수 있습니다. 원본 사진은 바뀌지 않습니다.</p>
          </details>
          <details>
            <summary>왜 아주 긴 결과는 작아질 수 있나요?</summary>
            <p>휴대폰 브라우저가 감당할 수 있는 이미지 크기를 넘으면 저장 실패를 막기 위해 전체 크기를 비율대로 줄입니다.</p>
          </details>
        </section>
      </main>

      <footer>
        <span>Stitchline · 무료 오픈소스 도구</span>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer">lavenzaP/stitchline</a>
      </footer>
    </>
  );
}

function analysePair(previous: LoadedImage, next: LoadedImage): Detection {
  const analysisWidth = chooseAnalysisWidth(previous, next);
  const previousPixels = scaledPixels(previous.bitmap, analysisWidth);
  const nextPixels = scaledPixels(next.bitmap, analysisWidth);
  const result = findBestOverlap(previousPixels, nextPixels);
  return {
    pixels: Math.round((result.overlap / nextPixels.height) * next.height),
    confidence: result.confidence,
  };
}

function scaledPixels(bitmap: ImageBitmap, width: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

function drawStitched(canvas: HTMLCanvasElement, images: LoadedImage[], overlaps: number[], options: DrawOptions) {
  const baseWidth = Math.min(...images.map((image) => image.width));
  const rawHeight = images.reduce((total, image, index) => {
    const crop = index ? Math.min(image.height - 1, Math.max(0, overlaps[index - 1] ?? 0)) : 0;
    return total + ((image.height - crop) * baseWidth) / image.width;
  }, 0);
  const scale = Math.min(
    1,
    options.maxWidth / baseWidth,
    options.maxHeight / rawHeight,
    Math.sqrt(options.maxPixels / (baseWidth * rawHeight)),
  );
  const outputWidth = Math.max(1, Math.round(baseWidth * scale));
  const segments = images.map((image, index) => {
    const crop = index ? Math.min(image.height - 1, Math.max(0, overlaps[index - 1] ?? 0)) : 0;
    return { image, crop, height: Math.max(1, Math.round(((image.height - crop) * outputWidth) / image.width)) };
  });
  const outputHeight = segments.reduce((total, segment) => total + segment.height, 0);

  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  if (options.whiteBackground) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, outputWidth, outputHeight);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  let y = 0;
  for (const segment of segments) {
    context.drawImage(
      segment.image.bitmap,
      0,
      segment.crop,
      segment.image.width,
      segment.image.height - segment.crop,
      0,
      y,
      outputWidth,
      segment.height,
    );
    y += segment.height;
  }

  return { width: outputWidth, height: outputHeight, scaled: scale < 0.999 };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("이미지를 저장하지 못했습니다."))), type, quality);
  });
}

function confidenceLabel(confidence: number) {
  if (confidence >= 0.72) return "자동 감지 좋음";
  if (confidence >= 0.42) return "자동 감지 보통";
  return "경계 확인 권장";
}

function disposeImages(images: LoadedImage[]) {
  for (const image of images) {
    image.bitmap.close();
    URL.revokeObjectURL(image.previewUrl);
  }
}
