import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import cv from '@techstark/opencv-js';
import { ArrowDown, ArrowRight, Check, CircleHelp, Code2, Download, FileImage, ImagePlus, Layers2, RotateCcw, ScanLine, Upload } from 'lucide-react';
import './styles.css';

const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
const grayOf = (r,g,b) => clamp(.299*r + .587*g + .114*b);
const fmt = (v) => String(v).padStart(3, '0');

function App() {
  const [source, setSource] = useState('');
  const [fileName, setFileName] = useState('');
  const [dimensions, setDimensions] = useState(null);
  const [rgb, setRgb] = useState(null);
  const [gray, setGray] = useState(null);
  const [tab, setTab] = useState('rgb');
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editorTab, setEditorTab] = useState('adjust');
  const [adjust, setAdjust] = useState({ opacity: 100, brightness: 0, contrast: 0, saturation: 0, blur: 0 });
  const [cvReady, setCvReady] = useState(false);
  const [cvError, setCvError] = useState('');
  const [visionMode, setVisionMode] = useState('');
  const [visionStatus, setVisionStatus] = useState('');
  const picker = useRef(null);
  const sourceCanvas = useRef(null);
  const grayCanvas = useRef(null);
  const objectDetector = useRef(null);

  useEffect(() => {
    let active = true;
    const ready = async () => {
      try {
        if (cv.Mat) { if (active) setCvReady(true); return; }
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('OpenCV.js took too long to initialize.')), 30000);
          cv.onRuntimeInitialized = () => { clearTimeout(timer); resolve(); };
          cv.onAbort = (reason) => { clearTimeout(timer); reject(new Error(String(reason || 'OpenCV.js failed to initialize.'))); };
        });
        if (active) setCvReady(true);
      } catch (error) { if (active) setCvError(error.message); }
    };
    ready();
    return () => { active = false; };
  }, []);

  const loadFile = useCallback((file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    setSource(old => { if (old) URL.revokeObjectURL(old); return url; });
    setFileName(file.name);
  }, []);

  useEffect(() => {
    if (!source) return;
    const img = new Image();
    img.onload = () => {
      if (!cvReady) return;
      const maxSide = 960;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      let src, grayMat, rgbMat;
      try {
      src = cv.imread(c);
      grayMat = new cv.Mat();
      rgbMat = new cv.Mat();
      cv.cvtColor(src, grayMat, cv.COLOR_RGBA2GRAY);
      cv.cvtColor(src, rgbMat, cv.COLOR_RGBA2RGB);
      const grayData = new Uint8ClampedArray(w*h*4);
      const rgbRows = Array.from({length: h}, () => Array(w));
      const grayRows = Array.from({length: h}, () => Array(w));
      for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
        const i=(y*w+x)*4, j=(y*w+x)*3, r=rgbMat.data[j], g=rgbMat.data[j+1], b=rgbMat.data[j+2], v=grayMat.data[y*w+x];
        rgbRows[y][x]=[r,g,b]; grayRows[y][x]=v;
        grayData[i]=grayData[i+1]=grayData[i+2]=v; grayData[i+3]=255;
      }
      const gc = grayCanvas.current;
      if (gc) { gc.width=w; gc.height=h; gc.getContext('2d').putImageData(new ImageData(grayData,w,h),0,0); }
      if (sourceCanvas.current) { sourceCanvas.current.width=w; sourceCanvas.current.height=h; sourceCanvas.current.getContext('2d').drawImage(img,0,0,w,h); }
      setDimensions({w,h,originalW:img.naturalWidth,originalH:img.naturalHeight});
      setRgb(rgbRows); setGray(grayRows);
      } catch (error) { setCvError(`OpenCV processing failed: ${error.message}`); }
      finally { src?.delete(); grayMat?.delete(); rgbMat?.delete(); }
    };
    img.src = source;
  }, [source, cvReady]);

  useEffect(() => {
    if (!dimensions || !rgb || !sourceCanvas.current) return;
    const canvas = sourceCanvas.current, ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(dimensions.w, dimensions.h);
    const contrast = (259 * (adjust.contrast + 255)) / (255 * (259 - adjust.contrast));
    for (let y = 0; y < dimensions.h; y++) for (let x = 0; x < dimensions.w; x++) {
      const i = (y * dimensions.w + x) * 4, [r,g,b] = rgb[y][x];
      const lum = .299*r + .587*g + .114*b;
      const sat = 1 + adjust.saturation / 100;
      imageData.data[i] = clamp(contrast * ((lum + (r-lum)*sat) - 128) + 128 + adjust.brightness * 1.5);
      imageData.data[i+1] = clamp(contrast * ((lum + (g-lum)*sat) - 128) + 128 + adjust.brightness * 1.5);
      imageData.data[i+2] = clamp(contrast * ((lum + (b-lum)*sat) - 128) + 128 + adjust.brightness * 1.5);
      imageData.data[i+3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
  }, [adjust, dimensions, rgb]);

  const reset = () => { setSource(old => { if(old) URL.revokeObjectURL(old); return ''; }); setFileName(''); setDimensions(null); setRgb(null); setGray(null); setTab('rgb'); };
  const downloadGray = () => {
    const c=grayCanvas.current; if(!c) return;
    c.toBlob(blob => { if(!blob) return; const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='grayscale-'+(fileName||'image').replace(/\.[^.]+$/,'')+'.png'; a.click(); URL.revokeObjectURL(a.href); });
  };
  const runVision = async (mode) => {
    if (!cvReady || !sourceCanvas.current) return;
    setVisionMode(mode);
    setVisionStatus(mode === 'contours' ? 'Finding contours…' : mode === 'objects' ? 'Loading object detection model…' : 'Loading face model…');
    setCvError('');
    let src, grayMat, edges, hierarchy, contours, classifier, faces;
    try {
      const canvas = sourceCanvas.current;
      if (mode === 'objects') {
        if (!objectDetector.current) {
          const { pipeline, env } = await import('@huggingface/transformers');
          env.allowLocalModels = false;
          objectDetector.current = await pipeline('object-detection', 'Xenova/yolos-tiny', { device: 'wasm' });
        }
        setVisionStatus('Detecting objects…');
        const predictions = await objectDetector.current(canvas, { threshold: 0.35 });
        const ctx = canvas.getContext('2d');
        ctx.lineWidth = Math.max(2, canvas.width / 320);
        ctx.font = `600 ${Math.max(12, canvas.width / 45)}px sans-serif`;
        predictions.forEach(({ box, label, score }) => {
          const color = '#f6a623';
          ctx.strokeStyle = color; ctx.fillStyle = color;
          ctx.strokeRect(box.xmin, box.ymin, box.xmax - box.xmin, box.ymax - box.ymin);
          const text = `${label} ${Math.round(score * 100)}%`;
          const textWidth = ctx.measureText(text).width;
          const top = Math.max(0, box.ymin - 22);
          ctx.fillRect(box.xmin, top, textWidth + 10, 21);
          ctx.fillStyle = '#171a20'; ctx.fillText(text, box.xmin + 5, top + 15);
        });
        setVisionStatus(`${predictions.length} object${predictions.length === 1 ? '' : 's'} detected (35% confidence minimum)`);
        return;
      }
      src = cv.imread(canvas);
      grayMat = new cv.Mat();
      cv.cvtColor(src, grayMat, cv.COLOR_RGBA2GRAY);
      if (mode === 'contours') {
        edges = new cv.Mat(); hierarchy = new cv.Mat(); contours = new cv.MatVector();
        cv.GaussianBlur(grayMat, grayMat, new cv.Size(5, 5), 0);
        cv.Canny(grayMat, edges, 60, 150);
        cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        cv.drawContours(src, contours, -1, new cv.Scalar(40, 220, 130, 255), 2);
        cv.imshow(canvas, src);
        setVisionStatus(`${contours.size()} contours found`);
      } else if (mode === 'faces') {
        const path = 'haarcascade_frontalface_default.xml';
        const xml = await fetch('https://raw.githubusercontent.com/opencv/opencv/4.x/data/haarcascades/haarcascade_frontalface_default.xml').then(r => {
          if (!r.ok) throw new Error('Could not download the face model. Check your internet connection.');
          return r.text();
        });
        if (!cv.FS.analyzePath(path).exists) cv.FS_createDataFile('/', path, xml, true, false, false);
        classifier = new cv.CascadeClassifier();
        if (!classifier.load(path)) throw new Error('OpenCV could not load the face model.');
        faces = new cv.RectVector();
        classifier.detectMultiScale(grayMat, faces, 1.1, 4, 0, new cv.Size(30, 30));
        for (let i = 0; i < faces.size(); i++) {
          const face = faces.get(i);
          cv.rectangle(src, new cv.Point(face.x, face.y), new cv.Point(face.x + face.width, face.y + face.height), new cv.Scalar(40, 220, 130, 255), 3);
        }
        cv.imshow(canvas, src);
        setVisionStatus(`${faces.size()} ${faces.size() === 1 ? 'face' : 'faces'} detected`);
      }
    } catch (error) {
      setVisionStatus(''); setCvError(error.message || 'OpenCV operation failed.');
    } finally {
      src?.delete(); grayMat?.delete(); edges?.delete(); hierarchy?.delete(); contours?.delete(); classifier?.delete(); faces?.delete(); hog?.delete(); found?.delete(); weights?.delete();
    }
  };
  const rows = tab === 'rgb' ? rgb : gray;
  const preview = dimensions && rows ? { rows: Math.min(dimensions.h, 12), cols: Math.min(dimensions.w, 12) } : null;
  const copyMatrix = async () => {
    if(!preview || !rows) return;
    const body=rows.slice(0,preview.rows).map(row=>row.slice(0,preview.cols).map(p=>tab==='rgb'?`[${p.join(', ')}]`:fmt(p)).join(', ')).join('\n');
    try { await navigator.clipboard.writeText(`[\n${body}\n]`); setCopied(true); setTimeout(()=>setCopied(false),1500); } catch {}
  };

  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-icon"><ScanLine size={18}/></span><span>pixel<span className="brand-light">lab</span></span></a><div className="top-meta"><span className="status-dot"/> IMAGE PROCESSING <span className="meta-divider">/</span> OPENCV BASICS</div><a className="help-link" href="#how-it-works"><CircleHelp size={16}/> How it works</a></header>
    <section className="intro"><div className="eyebrow"><span>01</span> &nbsp; YOUR IMAGE, DECODED</div><h1>See every step<br/><em>behind the pixels.</em></h1><p className="lede">Drop in an image and watch it become a matrix—then transform it, one pixel at a time.</p></section>
    {!source ? <section className={'upload-card'+(dragging?' drag-over':'')} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);loadFile(e.dataTransfer.files[0])}} onClick={()=>picker.current?.click()}>
      <input ref={picker} type="file" accept="image/*" hidden onChange={e=>loadFile(e.target.files[0])}/><div className="upload-icon"><Upload size={22}/></div><h2>Drop your image here</h2><p>or <button className="browse" onClick={e=>{e.stopPropagation();picker.current?.click()}}>browse files</button> to get started</p><div className="upload-foot"><span>PNG</span><span>JPG</span><span>WEBP</span><i/> <span>Up to 20 MB</span></div>
    </section> : <section className="workspace">
      <div className="workspace-heading"><div><div className="eyebrow"><span>02</span> &nbsp; IMAGE WORKSPACE</div><h2>Let’s look closer.</h2></div><button className="reset-button" onClick={reset}><RotateCcw size={14}/> Start over</button></div>
      <section className="editor-shell"><div className="editor-top"><span className="editor-avatar"><ScanLine size={13}/></span><span>Pixel lab <i>›</i> Studio <i>›</i> Adjust</span><span className="editor-profile">P</span></div><div className="editor-body"><div className="editor-preview"><canvas ref={sourceCanvas} style={{opacity:adjust.opacity/100,filter:`blur(${adjust.blur}px)`}}/><div className="preview-tag">{fileName || 'IMAGE PREVIEW'}</div></div><div className="editor-controls"><div className="editor-tabs"><button className={editorTab==='adjust'?'on':''} onClick={()=>setEditorTab('adjust')}>Adjust</button><button className={editorTab==='filters'?'on':''} onClick={()=>setEditorTab('filters')}>Filters</button><button className={editorTab==='vision'?'on':''} onClick={()=>setEditorTab('vision')}>CV tools</button></div>{editorTab==='adjust'?<><h3>Adjust the look of your image</h3><p className="editor-help">Tap or drag below to adjust the look of your image.<br/>Your original image is kept in the matrix below.</p><div className="sliders">{[['opacity',0,100,'%'],['brightness',-100,100,''],['contrast',-100,100,''],['saturation',-100,100,''],['blur',0,20,' px']].map(([key,min,max,unit])=><label className="slider-row" key={key}><span className="slider-label">{key[0].toUpperCase()+key.slice(1)} <b>{adjust[key]}{unit}</b></span><button className="slider-reset" onClick={()=>setAdjust(a=>({...a,[key]:key==='opacity'?100:0}))}>Reset</button><input type="range" min={min} max={max} value={adjust[key]} onChange={e=>setAdjust(a=>({...a,[key]:Number(e.target.value)}))} style={{'--range':`${(adjust[key]-min)/(max-min)*100}%`}}/></label>)}</div><button className="reset-all" onClick={()=>setAdjust({opacity:100,brightness:0,contrast:0,saturation:0,blur:0})}>Reset all</button></>:editorTab==='filters'?<><h3>Choose a filter</h3><p className="editor-help">Quick looks you can fine-tune in Adjust.</p><div className="filter-options">{[['Original',0],['Soft gray',1],['High contrast',2]].map(([name,id])=><button key={id} onClick={()=>{setAdjust(a=>({...a,saturation:id===1?-100:id===2?-45:0,contrast:id===2?35:0}))}}><span className={`filter-swatch filter-${id}`} style={{backgroundImage:`url(${source})`,backgroundSize:'cover'}}/>{name}</button>)}</div></>:<><h3>OpenCV vision tools</h3><p className="editor-help">Run computer vision operations on your image.</p><div className="vision-actions"><button disabled={!cvReady} className={visionMode==='contours'?'active':''} onClick={()=>runVision('contours')}><ScanLine size={15}/><span><b>Find contours</b><small>Trace visible object edges</small></span><ArrowRight size={13}/></button><button disabled={!cvReady} className={visionMode==='faces'?'active':''} onClick={()=>runVision('faces')}><CircleHelp size={15}/><span><b>Face detection</b><small>Find faces and draw boxes</small></span><ArrowRight size={13}/></button><button disabled={!cvReady} className={visionMode==='objects'?'active':''} onClick={()=>runVision('objects')}><Layers2 size={15}/><span><b>Object detection</b><small>Detect chairs, vehicles and 80 COCO classes</small></span><ArrowRight size={13}/></button>{visionStatus&&<div className="vision-status"><Check size={13}/>{visionStatus}</div>}{cvError&&<div className="vision-error">{cvError}</div>}</div></>}<div className="editor-actions"><button className="cancel-action" onClick={()=>{setVisionMode('');setVisionStatus('');setCvError('');}}>Clear result</button><button className="done-action" onClick={downloadGray}>Export grayscale <ArrowRight size={13}/></button></div></div></div></section>
      <div className="work-grid"><article className="panel image-panel"><div className="panel-head"><div className="panel-title"><span className="step-number">A</span><div><h3>Original image</h3><p>Your uploaded image, ready to process</p></div></div><span className="pill">INPUT</span></div><div className="image-stage"><img src={source} alt="Original uploaded"/></div><div className="image-caption"><span className="file-label"><FileImage size={14}/>{fileName}</span><span>{dimensions ? `${dimensions.originalW} × ${dimensions.originalH} px` : 'Reading image…'}</span></div></article>
        <div className="transform"><span className="transform-line"/><div className="transform-badge"><ArrowRight size={15}/></div><span className="transform-text">TRANSFORM</span></div>
        <article className="panel image-panel"><div className="panel-head"><div className="panel-title"><span className="step-number accent">B</span><div><h3>Grayscale result</h3><p>RGB channels combined into luminance</p></div></div><span className="pill done"><Check size={11}/> DONE</span></div><div className="image-stage gray-stage"><canvas ref={grayCanvas}/></div><div className="image-caption"><span className="file-label"><ScanLine size={14}/>grayscale output</span><button className="download-button" onClick={downloadGray}><Download size={13}/> Download PNG</button></div></article>
      </div>
      <div className="lower-grid"><article className="panel matrix-panel"><div className="panel-head"><div className="panel-title"><span className="step-number">C</span><div><h3>Pixel matrix</h3><p>Every pixel becomes a set of numbers</p></div></div><span className="matrix-size">{dimensions ? `${dimensions.w} × ${dimensions.h}` : ''}</span></div><div className="tabs"><button className={tab==='rgb'?'selected':''} onClick={()=>setTab('rgb')}>RGB matrix</button><button className={tab==='gray'?'selected':''} onClick={()=>setTab('gray')}>Grayscale matrix</button><button className="copy-button" onClick={copyMatrix}>{copied?<><Check size={13}/> Copied</>:<><Code2 size={13}/> Copy preview</>}</button></div><div className="matrix-wrap"><div className="matrix-code">{preview&&rows?<><span className="code-muted">[</span>{rows.slice(0,preview.rows).map((row,y)=><div className="matrix-row" key={y}><span className="row-index">{String(y).padStart(2,'0')}</span><span className="code-muted">[</span>{row.slice(0,preview.cols).map((p,x)=><span className={tab==='rgb'?'rgb-cell':'gray-cell'} key={x}>{tab==='rgb'?<span className="rgb-tuple">[{fmt(p[0])}<i>,</i>{fmt(p[1])}<i>,</i>{fmt(p[2])}]</span>:fmt(p)}{x<preview.cols-1?', ':''}</span>)}{dimensions.w>preview.cols&&<span className="code-muted"> …</span>}<span className="code-muted">]{y<preview.rows-1?',':''}</span></div>)}{dimensions.h>preview.rows&&<div className="matrix-row"><span className="row-index">···</span><span className="code-muted">···</span></div>}<span className="code-muted">]</span></>:<span>Loading matrix…</span>}</div></div><div className="matrix-note"><span className="note-dot"/> Showing top-left {preview?`${preview.cols} × ${preview.rows}`:'0 × 0'} pixel region <span>·</span> <span className="matrix-note-mono">0–255</span> intensity range</div></article>
        <article className="panel formula-panel"><div className="panel-head"><div className="panel-title"><span className="step-number accent">D</span><div><h3>The math behind it</h3><p>Weighted luminance formula</p></div></div></div><div className="formula-box"><div className="formula-label">GRAYSCALE CONVERSION</div><div className="formula">Y = <span className="r">0.299</span>R + <span className="g">0.587</span>G<br/><span className="indent">+ <span className="b">0.114</span>B</span></div><div className="formula-explain">Green contributes most to perceived brightness. This weighted sum turns three color values into one.</div></div><div className="formula-footer"><span className="mini-chip">R <b>RED</b></span><span className="mini-chip">G <b>GREEN</b></span><span className="mini-chip">B <b>BLUE</b></span><span className="formula-arrow"><ArrowDown size={14}/></span><span className="mini-chip output-chip">Y <b>GRAY</b></span></div></article></div>
    </section>}
    <section id="how-it-works" className="how-section"><div className="how-heading"><div className="eyebrow"><span>THE PROCESS</span></div><h2>From image to numbers<br/><em>in four little steps.</em></h2></div><div className="how-grid"><div className="how-item"><span className="how-number">01</span><h3>Read the image</h3><p>The browser loads your image and reads the color of each pixel.</p></div><div className="how-item"><span className="how-number">02</span><h3>Build the matrix</h3><p>Each pixel is stored as an RGB triplet: red, green, and blue, from 0 to 255.</p></div><div className="how-item"><span className="how-number">03</span><h3>Calculate luminance</h3><p>A weighted sum turns the three color channels into a single gray value.</p></div><div className="how-item"><span className="how-number">04</span><h3>Render the result</h3><p>The new values are written back to an image you can preview and save.</p></div></div></section>
    <footer><a className="brand footer-brand" href="#"><span className="brand-icon"><ScanLine size={15}/></span><span>pixel<span className="brand-light">lab</span></span></a><span>IMAGE PROCESSING, MADE VISIBLE.</span><span>Runs locally in your browser <span className="status-dot"/></span></footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
