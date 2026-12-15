(() => {
  "use strict";
  const getById = (id) => document.getElementById(id);
  const formatFileSize = (n) => {
    if (!Number.isFinite(n)) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n/1024).toFixed(1)} KB`;
    return `${(n/1024/1024).toFixed(2)} MB`;
  };
  const sanitizeFileName = (s) => s.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
  const setStatus = (id, msg, type = "") => {
    const el = getById(id);
    el.textContent = msg;
    el.className = `status ${type}`.trim();
  };
  const loadScript = (url) => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = url;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Falha ao carregar " + url));
    document.head.appendChild(s);
  });
  let transformersModulePromise = null;
  const modelPipelines = new Map();
  async function loadTransformersModule() {
    if (!transformersModulePromise) transformersModulePromise = import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1").then(module => {
      module.env.useBrowserCache = true;
      return module;
    }).catch(error => { transformersModulePromise = null; throw error; });
    return transformersModulePromise;
  }
  async function getLocalPipeline(key, task, model, onProgress) {
    if (modelPipelines.has(key)) return modelPipelines.get(key);
    const { pipeline } = await loadTransformersModule();
    const instance = await pipeline(task, model, {
      progress_callback: info => {
        if (onProgress) onProgress(info);
      }
    });
    modelPipelines.set(key, instance);
    return instance;
  }

  // Navegação entre a página inicial e as ferramentas.
  const studioTitles = {
    "video-cutter": ["Cortador de vídeo", "Recorte local em WebM usando o navegador."],
    "background-remover": ["Removedor de fundo", "Remove o fundo de retratos com o modelo MODNet local."],
    "object-remover": ["Removedor de objetos", "Retoque manual de áreas com pincel de clonagem."],
    "image-upscaler": ["Ampliador de imagem", "Amplia a imagem 2× com o modelo Swin2SR local."],
    compressor: ["Compressor de imagem", "Comprima imagens em JPG ou WebP."],
    "image-cropper": ["Cortador de imagem", "Marque a área arrastando sobre a imagem e exporte o recorte."],
    "video-frames": ["Extrair quadros", "Salve qualquer instante do vídeo como imagem."],
    transcriber: ["Transcritor de áudio", "Transcreva áudio com o modelo Whisper executado no aparelho."],
    "text-formatter": ["Formatador de texto", "Limpe espaços e ajuste a caixa do texto."],
    "word-counter": ["Contador de texto", "Conte palavras, caracteres e parágrafos."],
    "asset-bank": ["Banco de assets", "Baixe ilustrações vetoriais prontas para usar."],
    "screen-recorder": ["Gravador de tela", "Capture uma tela, janela ou aba em WebM."],
    "password-generator": ["Gerador de senhas", "Crie senhas aleatórias localmente."]
  };
  let currentView = "home";
  function showView(view) {
    const valid = ["home", "qr", "converter", "audio", "pdf", ...Object.keys(studioTitles)];
    if (!valid.includes(view)) view = "home";
    currentView = view;
    const sectionId = studioTitles[view] ? "studio" : view;
    document.querySelectorAll(".home-view,.tool-view").forEach(el => el.classList.toggle("active",
      el.id === sectionId));
    getById("back-home").hidden = view === "home";
    document.title = view === "home" ? "ALEXTOOLS" :
      `${studioTitles[view]?.[0] || ({qr:"Gerador de QR Code",converter:"Conversor de arquivos",audio:"Editor de áudio",pdf:"Editor de PDF"})[view]} · ALEXTOOLS`;
    if (studioTitles[view]) configureStudio(view);
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  function syncViewFromHash() {
    showView((location.hash || "#home").slice(1));
  }
  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const target = link.getAttribute("href").slice(1).split("?")[0];
    if (["home", "qr", "converter", "audio", "pdf", ...Object.keys(studioTitles)].includes(target)) {
      event.preventDefault();
      if (location.hash !== `#${target}`) location.hash = target;
      else showView(target);
    }
  });
  getById("back-home").addEventListener("click", () => {
    location.hash = "home";
  });
  window.addEventListener("hashchange", syncViewFromHash);
  async function ensureLibrary(globalName, urls) {
    if (window[globalName]) return window[globalName];
    for (const url of urls) {
      try {
        await loadScript(url);
        if (window[globalName]) return window[globalName];
      } catch (e) {}
    }
    throw new Error(
      "Não foi possível carregar a biblioteca necessária. Verifique a internet, desative bloqueadores para esta página e recarregue."
    );
  }

  // Downloads compartilhados pelas ferramentas.
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function downloadDataURL(data, filename) {
    const a = document.createElement("a");
    a.href = data;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // Gerador de QR Code
  let qrCanvas = null,
    qrText = "";

  function renderQRFields() {
    const type = getById("qr-tipo").value,
      wrap = getById("qr-fields");
    wrap.replaceChildren();
    const add = (id, label, placeholder, kind = "text") => {
      const l = document.createElement("label");
      l.htmlFor = id;
      l.textContent = label;
      const i = document.createElement(kind === "textarea" ? "textarea" : "input");
      i.id = id;
      i.placeholder = placeholder;
      if (kind !== "textarea") i.type = kind;
      i.required = true;
      if (kind === "textarea") i.rows = 3;
      wrap.append(l, i);
    };
    if (type === "url") add("qrv1", "Endereço do site", "https://exemplo.com", "url");
    if (type === "pdf") add("qrv1", "Link público do PDF", "https://exemplo.com/arquivo.pdf",
      "url");
    if (type === "telefone") add("qrv1", "Número com DDI e DDD", "5587999999999", "tel");
    if (type === "texto") add("qrv1", "Texto", "Digite o texto que deseja incluir", "textarea");
    if (type === "whatsapp") {
      add("qrv1", "Número com código do país", "5511999999999", "tel");
      add("qrv2", "Mensagem (opcional)", "Olá!");
      getById("qrv2").required = false;
    }
    if (type === "email") {
      add("qrv1", "E-mail", "nome@exemplo.com", "email");
      add("qrv2", "Assunto (opcional)", "Assunto");
      getById("qrv2").required = false;
      add("qrv3", "Mensagem (opcional)", "Sua mensagem", "textarea");
      getById("qrv3").required = false;
    }
    if (type === "wifi") {
      add("qrv1", "Nome da rede (SSID)", "Nome do Wi-Fi");
      add("qrv2", "Senha", "Senha da rede", "text");
      const l = document.createElement("label");
      l.htmlFor = "qrv3";
      l.textContent = "Segurança";
      const s = document.createElement("select");
      s.id = "qrv3";
      s.innerHTML =
        '<option value="WPA">WPA/WPA2</option><option value="WEP">WEP</option><option value="nopass">Sem senha</option>';
      wrap.append(l, s);
      getById("qrv2").required = false;
    }
  }

  function getQRText() {
    const type = getById("qr-tipo").value,
      a = getById("qrv1")?.value.trim() || "",
      b = getById("qrv2")?.value.trim() || "",
      c = getById("qrv3")?.value.trim() || "";
    if (!a) throw new Error("Preencha o conteúdo do QR Code.");
    if (type === "url") {
      let u;
      try {
        u = new URL(a)
      } catch {
        throw new Error("Informe um endereço válido, incluindo https://")
      };
      if (!["http:", "https:"].includes(u.protocol)) throw new Error(
        "Use um link HTTP ou HTTPS.");
      return u.href;
    }
    if (type === "texto") return a;
    if (type === "whatsapp") {
      const n = a.replace(/\D/g, "");
      if (n.length < 8) throw new Error("Informe o número com DDI e DDD.");
      return `https://wa.me/${n}${b?"?text="+encodeURIComponent(b):""}`;
    }
    if (type === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) throw new Error("Informe um e-mail válido.");
      return `mailto:${a}${b||c?"?"+[b?"subject="+encodeURIComponent(b):"",c?"body="+encodeURIComponent(c):""].filter(Boolean).join("&"):""}`;
    }
    if (type === "wifi") {
      const sec = c || "WPA";
      return `WIFI:T:${sec};S:${a.replace(/[\\;,":]/g,"\\$&")};P:${(sec==="nopass"?"":b).replace(/[\\;,":]/g,"\\$&")};;`;
    }
    return a;
  }
  async function generateQR(event) {
    event?.preventDefault();
    const preview = getById("qr-preview"),
      btn = getById("qr-download");
    btn.disabled = true;
    qrCanvas = null;
    try {
      const content = getQRText(),
        size = Number(getById("qr-tamanho").value),
        margin = Number(getById("qr-margem").value);
      setStatus("qr-status", "Gerando QR Code…");
      preview.replaceChildren();
      // Primary generator: qrcodejs. If unavailable, try a secondary CDN.
      let QR = window.QRCode;
      if (!QR) {
        await ensureLibrary("QRCode", [
          "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
          "https://cdn.jsdelivr.net/gh/davidshimjs/qrcodejs/qrcode.min.js"
        ]);
        QR = window.QRCode;
      }
      const host = document.createElement("div");
      host.style.cssText = "background:white;padding:" + Math.max(4, margin * 2) +
        "px;display:inline-block;line-height:0";
      preview.append(host);
      let instance;
      try {
        instance = new QR(host, {
          text: content,
          width: size,
          height: size,
          colorDark: getById("qr-frente").value,
          colorLight: getById("qr-fundo").value,
          correctLevel: QR.CorrectLevel.H
        });
      } catch (e) {
        throw new Error(
          "Não foi possível gerar esse QR Code. Tente reduzir o texto ou usar cores com bom contraste."
        );
      }
      await new Promise((resolve, reject) => {
        let tries = 0;
        const check = () => {
          const canvas = host.querySelector("canvas"),
            img = host.querySelector("img");
          if (canvas) {
            qrCanvas = canvas;
            resolve();
          } else if (img) {
            const im = new Image();
            im.onload = () => {
              const c = document.createElement("canvas");
              c.width = size;
              c.height = size;
              c.getContext("2d").drawImage(im, 0, 0, size, size);
              qrCanvas = c;
              resolve();
            };
            im.onerror = () => reject(new Error(
              "A imagem do QR Code não pôde ser criada."));
            im.src = img.src;
          } else if (++tries > 30) reject(new Error(
            "A geração do QR Code demorou demais."));
          else setTimeout(check, 100);
        };
        check();
      });
      const logoFile = getById("qr-logo").files[0];
      if (logoFile) {
        if (logoFile.size > 4 * 1024 * 1024) throw new Error(
          "A imagem central deve ter no máximo 4 MB.");
        const img = new Image();
        img.src = URL.createObjectURL(logoFile);
        await img.decode();
        const ctx = qrCanvas.getContext("2d"),
          w = Math.round(size * .18),
          x = (size - w) / 2;
        ctx.fillStyle = getById("qr-fundo").value;
        ctx.fillRect(x - 5, x - 5, w + 10, w + 10);
        ctx.drawImage(img, x, x, w, w);
        URL.revokeObjectURL(img.src);
      }
      const old = preview.querySelector(".qr-result-label");
      if (old) old.remove();
      const label = document.createElement("div");
      label.className = "qr-result-label";
      label.style.cssText = "color:var(--muted);font-size:12px;margin-top:12px";
      label.textContent = "QR Code gerado — teste a leitura antes de compartilhar.";
      preview.append(label);
      btn.disabled = false;
      qrText = content;
      setStatus("qr-status", "QR Code gerado com sucesso.", "success");
    } catch (e) {
      preview.innerHTML =
        '<div class="empty-icon">▦</div><strong>Não foi possível gerar</strong><span>Confira os campos e tente novamente.</span>';
      setStatus("qr-status", e.message || "Erro ao gerar QR Code.", "error");
    }
  }
  getById("qr-tipo").addEventListener("change", () => {
    renderQRFields();
    getById("qr-pdf-hint").hidden = getById("qr-tipo").value !== "pdf";
  });
  getById("qr-form").addEventListener("submit", generateQR);
  getById("qr-download").addEventListener("click", () => {
    if (!qrCanvas) return;
    const c = document.createElement("canvas");
    const pad = 12;
    c.width = qrCanvas.width + pad * 2;
    c.height = qrCanvas.height + pad * 2;
    const ctx = c.getContext("2d");
    ctx.fillStyle = getById("qr-fundo").value;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(qrCanvas, pad, pad);
    downloadDataURL(c.toDataURL("image/png"), "qr-code.png");
  });
  renderQRFields();

  // Conversão de arquivos
  let convFiles = [],
    convResults = [];
  const imageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp",
    "image/svg+xml"
  ];

  function renderConvFiles() {
    const list = getById("conv-list");
    list.replaceChildren();
    getById("conv-count").textContent = convFiles.length;
    getById("conv-run").disabled = !convFiles.length;
    if (!convFiles.length) {
      list.innerHTML = '<p class="empty-note">Seus arquivos aparecerão aqui.</p>';
      return;
    }
    convFiles.forEach((f, i) => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML =
        `<span class="file-badge">${(f.name.split(".").pop()||"FILE").slice(0,4).toUpperCase()}</span><span class="file-meta"><strong></strong><small>${formatFileSize(f.size)}</small></span><button class="icon-button" type="button" aria-label="Remover arquivo">Remover</button>`;
      row.querySelector("strong").textContent = f.name;
      row.querySelector("button").onclick = () => {
        convFiles.splice(i, 1);
        renderConvFiles();
      };
      list.append(row);
    });
  }

  function addConvFiles(files) {
    for (const f of files) {
      if (!convFiles.some(x => x.name === f.name && x.size === f.size && x.lastModified === f
          .lastModified)) convFiles.push(f);
    }
    renderConvFiles();
    setStatus("conv-status", `${convFiles.length} arquivo(s) na lista.`);
  }
  getById("conv-files").addEventListener("change", e => {
    addConvFiles([...e.target.files]);
    e.target.value = "";
  });

  function setupDrop(zone, input, callback) {
    zone.addEventListener("dragover", e => {
      e.preventDefault();
      zone.classList.add("dragover")
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", e => {
      e.preventDefault();
      zone.classList.remove("dragover");
      callback([...e.dataTransfer.files]);
    });
  }
  setupDrop(getById("conv-drop"), getById("conv-files"), addConvFiles);
  getById("conv-tipo").addEventListener("change", () => {
    getById("conv-options").style.display = getById("conv-tipo").value.startsWith("img-") ?
      "block" :
      "none";
  });
  getById("conv-tipo").dispatchEvent(new Event("change"));
  getById("conv-qualidade").addEventListener("input", () => {
    getById("conv-qualidade-valor").textContent = getById("conv-qualidade").value + "%";
  });
  getById("conv-clear").onclick = () => {
    convFiles = [];
    convResults = [];
    renderConvFiles();
    renderConvResults();
    setStatus("conv-status", "Lista limpa.");
  };

  function renderConvResults() {
    const el = getById("conv-results");
    el.replaceChildren();
    getById("conv-download-all").disabled = !convResults.length;
    if (!convResults.length) {
      el.innerHTML = '<p class="empty-note">Os resultados aparecerão aqui após a conversão.</p>';
      return;
    }
    convResults.forEach(r => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML =
        `<span class="file-badge">${r.name.split(".").pop().toUpperCase()}</span><span class="file-meta"><strong></strong><small>${formatFileSize(r.blob.size)}</small></span><button class="icon-button" type="button">Baixar</button>`;
      row.querySelector("strong").textContent = r.name;
      row.querySelector("button").onclick = () => downloadBlob(r.blob, r.name);
      el.append(row);
    });
  }

  function parseCSV(text) {
    const rows = [];
    let row = [],
      field = "",
      quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i],
        next = text[i + 1];
      if (ch === '"' && quoted && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = !quoted;
      } else if (ch === "," && !quoted) {
        row.push(field);
        field = "";
      } else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && next === "\n") i++;
        row.push(field);
        if (row.some(v => v !== "")) rows.push(row);
        row = [];
        field = "";
      } else field += ch;
    }
    row.push(field);
    if (row.some(v => v !== "")) rows.push(row);
    if (!rows.length) return [];
    const headers = rows.shift().map((h, i) => h.trim() || `coluna_${i+1}`);
    return rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
  }

  function toCSV(data) {
    if (!Array.isArray(data) || !data.every(x => x && typeof x === "object" && !Array.isArray(x)))
      throw new Error(
        "O JSON precisa ser uma lista de objetos, por exemplo [{\"nome\":\"Ana\"}].");
    const keys = [...new Set(data.flatMap(Object.keys))];
    const cell = v => {
      let s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [keys.map(cell).join(","), ...data.map(o => keys.map(k => cell(o[k])).join(","))].join(
      "\r\n");
  }
  async function convertFile(file, kind) {
    const ext = (file.name.split(".").pop() || "").toLowerCase(),
      stem = sanitizeFileName(file.name.replace(/\.[^.]*$/, ""));
    if (kind.startsWith("img-")) {
      if (!file.type.startsWith("image/") && !imageTypes.includes(file.type)) throw new Error(
        "não parece ser uma imagem.");
      const bmp = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext("2d");
      if (kind === "img-jpg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const mime = {
        "img-png": "image/png",
        "img-jpg": "image/jpeg",
        "img-webp": "image/webp"
      } [kind];
      const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) :
        reject(new Error("formato não suportado pelo navegador.")), mime, Number(getById(
          "conv-qualidade").value) / 100));
      return {
        name: stem + ({
          "img-png": ".png",
          "img-jpg": ".jpg",
          "img-webp": ".webp"
        } [kind]),
        blob
      };
    }
    if (kind === "audio-wav") {
      if (!file.type.startsWith("audio/")) throw new Error("selecione um arquivo de áudio compatível.");
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error("Este navegador não oferece conversão de áudio.");
      const ctx = new Ctx();
      try { const audio = await ctx.decodeAudioData(await file.arrayBuffer()); return { name: stem + ".wav", blob: makeWavBlob(audio, 0, audio.duration) }; }
      finally { await ctx.close(); }
    }
    const text = await file.text();
    let out, name;
    if (kind === "csv-json") {
      if (ext !== "csv") throw new Error("selecione um arquivo CSV.");
      out = JSON.stringify(parseCSV(text), null, 2);
      name = stem + ".json";
    } else if (kind === "json-csv") {
      if (ext !== "json") throw new Error("selecione um arquivo JSON.");
      out = toCSV(JSON.parse(text));
      name = stem + ".csv";
    } else if (kind === "texto-txt") {
      if (!["txt", "html", "htm", "csv", "json", "md"].includes(ext)) throw new Error(
        "use TXT, HTML, CSV, JSON ou Markdown.");
      if (["html", "htm"].includes(ext)) {
        const doc = new DOMParser().parseFromString(text, "text/html");
        out = doc.body.textContent || "";
      } else out = text;
      name = stem + ".txt";
    } else {
      if (!["txt", "text/plain"].includes(ext) && file.type !== "text/plain") throw new Error(
        "selecione um arquivo TXT.");
      out = "<!doctype html>\n<html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>" + stem
        .replace(/[&<>"]/g, "") + "</title></head><body><pre>" + text.replace(/&/g, "&amp;")
        .replace(/</g, "&lt;").replace(/>/g, "&gt;") + "</pre></body></html>";
      name = stem + ".html";
    }
    return {
      name,
      blob: new Blob([out], {
        type: name.endsWith(".json") ? "application/json" : name.endsWith(".html") ?
          "text/html" : "text/plain;charset=utf-8"
      })
    };
  }
  getById("conv-run").onclick = async () => {
    if (!convFiles.length) return;
    convResults = [];
    renderConvResults();
    const kind = getById("conv-tipo").value;
    let ok = 0,
      errors = [];
    getById("conv-run").disabled = true;
    for (const f of convFiles) {
      try {
        const r = await convertFile(f, kind);
        convResults.push(r);
        ok++;
      } catch (e) {
        errors.push(`${f.name}: ${e.message}`);
      }
    }
    renderConvResults();
    getById("conv-run").disabled = false;
    setStatus("conv-status",
      `${ok} convertido(s).${errors.length?" Falhas: "+errors.join(" | "):""}`, errors
      .length ? "error" : "success");
  };
  getById("conv-download-all").onclick = () => {
    convResults.forEach((r, i) => setTimeout(() => downloadBlob(r.blob, r.name), i * 350));
  };

  // Editor de PDF
  let pdfDocs = [],
    activePdf = 0,
    pdfPages = [],
    pdfResults = [],
    pageRenderToken = 0;
  async function getPDFLib() {
    return ensureLibrary("PDFLib", ["https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js",
      "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js"
    ]);
  }
  async function getPDFJS() {
    const lib = await ensureLibrary("pdfjsLib", [
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js"
    ]);
    if (lib.GlobalWorkerOptions) lib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    return lib;
  }

  function renderPdfSources() {
    const el = getById("pdf-source-list");
    el.replaceChildren();
    if (!pdfDocs.length) {
      el.innerHTML = '<p class="empty-note">Nenhum PDF carregado.</p>';
      return;
    }
    pdfDocs.forEach((d, i) => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML =
        `<span class="file-badge">PDF</span><span class="file-meta"><strong></strong><small>${d.pages} páginas · ${formatFileSize(d.file.size)}</small></span><button class="icon-button" type="button">${i===activePdf?"Aberto":"Abrir"}</button><button class="icon-button" type="button">×</button>`;
      row.querySelector("strong").textContent = d.file.name;
      row.querySelectorAll("button")[0].onclick = () => {
        activePdf = i;
        pdfPages = [];
        loadActivePDF();
        renderPdfSources();
      };
      row.querySelectorAll("button")[1].onclick = () => {
        pdfDocs.splice(i, 1);
        activePdf = Math.max(0, Math.min(activePdf, pdfDocs.length - 1));
        if (pdfDocs.length) loadActivePDF();
        else {
          pdfPages = [];
          renderPages();
          updatePdfControls();
        }
        renderPdfSources();
      };
      el.append(row);
    });
  }
  async function addPdfFiles(files) {
    const valid = files.filter(f => f.type === "application/pdf" || f.name.toLowerCase()
      .endsWith(".pdf"));
    if (!valid.length) {
      setStatus("pdf-status", "Selecione arquivos PDF válidos.", "error");
      return;
    }
    try {
      const pdfjs = await getPDFJS();
      for (const file of valid) {
        if (pdfDocs.some(d => d.file.name === file.name && d.file.size === file.size)) continue;
        const bytes = new Uint8Array(await file.arrayBuffer());
        const task = pdfjs.getDocument({
          data: bytes.slice()
        });
        const doc = await task.promise;
        pdfDocs.push({
          file,
          bytes,
          pages: doc.numPages
        });
      }
      activePdf = pdfDocs.length - 1;
      pdfPages = [];
      renderPdfSources();
      await loadActivePDF();
      setStatus("pdf-status",
        `${valid.length} arquivo(s) carregado(s). Selecione as páginas desejadas.`, "success");
    } catch (e) {
      setStatus("pdf-status", "Não foi possível abrir o PDF: " + e.message, "error");
    }
  }
  setupDrop(getById("pdf-drop"), getById("pdf-files"), addPdfFiles);
  getById("pdf-files").addEventListener("change", e => {
    addPdfFiles([...e.target.files]);
    e.target.value = "";
  });
  async function loadActivePDF() {
    const token = ++pageRenderToken;
    if (!pdfDocs.length) {
      pdfPages = [];
      renderPages();
      updatePdfControls();
      return;
    }
    try {
      const pdfjs = await getPDFJS(),
        d = pdfDocs[activePdf],
        pdf = await pdfjs.getDocument({
          data: d.bytes.slice()
        }).promise;
      if (pdfPages.length !== pdf.numPages) pdfPages = Array.from({
        length: pdf.numPages
      }, (_, i) => ({
        originalIndex: i,
        selected: true
      }));
      getById("pdf-page-count").textContent = `${pdf.numPages} páginas`;
      renderPages();
      const grid = getById("pdf-pages");
      for (let i = 0; i < pdf.numPages; i++) {
        if (token !== pageRenderToken) return;
        const page = await pdf.getPage(pdfPages[i].originalIndex + 1),
          viewport = page.getViewport({
            scale: 0.55
          }),
          card = grid.querySelector(`[data-page="${i}"]`),
          canvas = card?.querySelector("canvas");
        if (!canvas) continue;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({
          canvasContext: canvas.getContext("2d"),
          viewport
        }).promise;
      }
      updatePdfControls();
    } catch (e) {
      setStatus("pdf-status", "Erro ao renderizar páginas: " + e.message, "error");
    }
  }

  function renderPages() {
    const grid = getById("pdf-pages");
    grid.replaceChildren();
    if (!pdfPages.length) {
      grid.innerHTML =
        '<div class="empty-state"><div class="empty-icon">▤</div><strong>Prévia das páginas</strong><span>Carregue um PDF para ver e organizar as páginas.</span></div>';
      getById("pdf-page-count").textContent = "0 páginas";
      return;
    }
    pdfPages.forEach((p, pos) => {
      const card = document.createElement("div");
      card.className = "page-card" + (p.selected ? " selected" : "");
      card.dataset.page = pos;
      card.innerHTML =
        `<div class="page-card-top"><label><input type="checkbox" ${p.selected?"checked":""}> Página ${p.originalIndex+1}</label></div><canvas></canvas><div class="page-order"><button class="icon-button up" type="button" title="Mover para cima">↑</button><button class="icon-button down" type="button" title="Mover para baixo">↓</button></div>`;
      card.querySelector("input").onchange = e => {
        p.selected = e.target.checked;
        card.classList.toggle("selected", p.selected);
        updatePdfControls();
      };
      card.querySelector(".up").disabled = pos === 0;
      card.querySelector(".down").disabled = pos === pdfPages.length - 1;
      card.querySelector(".up").onclick = () => movePage(pos, -1);
      card.querySelector(".down").onclick = () => movePage(pos, 1);
      grid.append(card);
    });
  }

  function movePage(pos, delta) {
    const next = pos + delta;
    if (next < 0 || next >= pdfPages.length) return;
    [pdfPages[pos], pdfPages[next]] = [pdfPages[next], pdfPages[pos]];
    renderPages();
    loadActivePDF();
  }

  function updatePdfControls() {
    const has = pdfDocs.length > 0 && pdfPages.length > 0;
    getById("pdf-process").disabled = !has;
    getById("pdf-select-all").disabled = !has;
    getById("pdf-select-none").disabled = !has;
  }
  getById("pdf-select-all").onclick = () => {
    pdfPages.forEach(p => p.selected = true);
    renderPages();
    loadActivePDF();
  };
  getById("pdf-select-none").onclick = () => {
    pdfPages.forEach(p => p.selected = false);
    renderPages();
    loadActivePDF();
  };
  getById("pdf-operation").addEventListener("change", () => {
    const merge = getById("pdf-operation").value === "merge";
    getById("pdf-select-all").disabled = merge || !pdfPages.length;
    getById("pdf-select-none").disabled = merge || !pdfPages.length;
  });
  getById("pdf-process").onclick = async () => {
    if (!pdfDocs.length) return;
    try {
      setStatus("pdf-status", "Processando PDF…");
      getById("pdf-process").disabled = true;
      const lib = await getPDFLib(),
        {
          PDFDocument
        } = lib,
        op = getById("pdf-operation").value;
      let outDoc;
      if (op === "merge") {
        outDoc = await PDFDocument.create();
        for (const d of pdfDocs) {
          const src = await PDFDocument.load(d.bytes);
          const pages = await outDoc.copyPages(src, src.getPageIndices());
          pages.forEach(p => outDoc.addPage(p));
        }
      } else if (op === "split") {
        const source = pdfDocs[activePdf], src = await PDFDocument.load(source.bytes);
        if (!window.JSZip) throw new Error("A biblioteca ZIP não carregou; recarregue a página e tente novamente.");
        const zip = new JSZip(), base = sanitizeFileName((source.file?.name || "documento.pdf").replace(/\.pdf$/i, ""));
        for (let i = 0; i < src.getPageCount(); i++) { const one = await PDFDocument.create(), [page] = await one.copyPages(src, [i]); one.addPage(page); zip.file(`${base}-pagina-${i + 1}.pdf`, await one.save()); }
        const archive = await zip.generateAsync({ type: "blob" }); downloadBlob(archive, `${base}-paginas-separadas.zip`);
        setStatus("pdf-status", `ZIP criado com ${src.getPageCount()} PDFs, um por página.`, "success");
        return;
      } else {
        const source = pdfDocs[activePdf],
          src = await PDFDocument.load(source.bytes);
        const selected = pdfPages.filter(p => p.selected).map(p => p.originalIndex);
        if (!selected.length) throw new Error("Selecione pelo menos uma página.");
        let indices;
        if (op === "keep" || op === "extract") indices = selected;
        else if (op === "delete") indices = pdfPages.filter(p => !p.selected).map(p => p
          .originalIndex);
        else indices = selected;
        if (!indices.length) throw new Error("A operação deixaria o PDF sem páginas.");
        outDoc = await PDFDocument.create();
        const pages = await outDoc.copyPages(src, indices);
        pages.forEach(p => outDoc.addPage(p));
      }
      const bytes = await outDoc.save(),
        blob = new Blob([bytes], {
          type: "application/pdf"
        });
      let name = op === "merge" ? "pdfs-juntados.pdf" : op === "extract" ?
        "paginas-extraidas.pdf" : op === "delete" ? "pdf-sem-paginas.pdf" :
        "pdf-paginas-selecionadas.pdf";
      downloadBlob(blob, name);
      setStatus("pdf-status",
        `Pronto: ${name} (${outDoc.getPageCount()} páginas). O download começou.`, "success"
      );
    } catch (e) {
      setStatus("pdf-status", e.message || "Erro ao processar PDF.", "error");
    } finally {
      getById("pdf-process").disabled = !pdfDocs.length;
    }
  };

  // União de arquivos de áudio
  async function joinAudioFiles(files) {
    const chosen = Array.from(files || []);
    if (chosen.length < 2) {
      audioSetStatus("Selecione pelo menos dois arquivos para juntar.", "error");
      return;
    }
    const totalBytes = chosen.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > 200 * 1024 * 1024) {
      audioSetStatus(
        "Para proteger a memória do navegador, a união está limitada a 200 MB por operação.",
        "error");
      return;
    }
    try {
      const ctx = audioCtx();
      if (ctx.state === "suspended") await ctx.resume();
      audioSetStatus(`Decodificando ${chosen.length} arquivos de áudio…`);
      const decoded = [];
      for (const file of chosen) decoded.push({
        file,
        buffer: await ctx.decodeAudioData(await file.arrayBuffer())
      });
      const sampleRate = decoded[0].buffer.sampleRate;
      const channels = Math.min(2, Math.max(...decoded.map(item => item.buffer
        .numberOfChannels)));
      const frameCounts = decoded.map(item => Math.ceil(item.buffer.duration * sampleRate));
      const totalFrames = frameCounts.reduce((sum, frames) => sum + frames, 0);
      if (totalFrames * channels > 80_000_000) throw new Error(
        "O áudio final ficaria grande demais para a memória disponível no navegador.");
      const merged = ctx.createBuffer(channels, totalFrames, sampleRate);
      let offset = 0;
      decoded.forEach(({
        buffer
      }, index) => {
        const frames = frameCounts[index];
        for (let channel = 0; channel < channels; channel++) {
          const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels -
            1));
          const target = merged.getChannelData(channel);
          const ratio = buffer.sampleRate / sampleRate;
          for (let i = 0; i < frames; i++) {
            const pos = i * ratio,
              left = Math.min(source.length - 1, Math.floor(pos));
            const right = Math.min(source.length - 1, left + 1),
              fraction = pos - left;
            target[offset + i] = source[left] * (1 - fraction) + source[right] * fraction;
          }
        }
        offset += frames;
      });
      stopAudioPlayback();
      audioBuffer = merged;
      audioFileName = "audios-juntos";
      audioStart = 0;
      audioEnd = merged.duration;
      getById("audio-file-info").hidden = false;
      getById("audio-file-name").textContent =
        `${chosen.length} arquivos unidos: ${chosen.map(file => file.name).join(" + ")}`;
      getById("audio-duration-label").textContent =
        `${formatFileSize(totalBytes)} · ${sampleRate.toLocaleString("pt-BR")} Hz`;
      getById("audio-duration").textContent = audioFmt(merged.duration);
      getById("audio-current-time").dataset.seconds = "0";
      getById("audio-current-time").textContent = audioFmt(0);
      audioSetEnabled(true);
      audioClampSelection();
      audioSetStatus(
        `${chosen.length} áudios unidos na ordem selecionada. Você pode ouvir, cortar e exportar o resultado em WAV.`,
        "success");
    } catch (error) {
      audioSetStatus(error.message || "Não foi possível juntar os arquivos.", "error");
    }
  }
  getById("audio-join").addEventListener("click", () => joinAudioFiles(getById("audio-join-files")
    .files));
  // Editor de áudio: forma de onda, seleção e exportação WAV
  let audioContext = null,
    audioBuffer = null,
    audioSource = null,
    audioFileName = "audio";
  let audioStart = 0,
    audioEnd = 0,
    audioPlaybackFrame = 0,
    audioPlaybackStartedAt = 0,
    audioPlaybackOffset = 0;
  let audioPlaybackMode = "",
    audioWaveResizeObserver = null,
    audioDragMarker = null;
  const audioCanvas = getById("audio-waveform");
  const audioCtx = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error("Este navegador não oferece suporte à edição de áudio.");
    if (!audioContext) audioContext = new Ctx();
    return audioContext;
  };

  function audioFmt(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60),
      s = seconds % 60;
    return `${String(m).padStart(2,"0")}:${s.toFixed(2).padStart(5,"0")}`;
  }

  function audioSetStatus(message, type = "") {
    setStatus("audio-status", message, type);
  }

  function audioSetEnabled(enabled) {
    ["audio-play-all", "audio-play-selection", "audio-stop", "audio-start", "audio-end",
      "audio-reset-selection", "audio-export"
    ].forEach(id => getById(id).disabled = !enabled);
  }

  function audioClampSelection(changed = "") {
    if (!audioBuffer) return;
    const duration = audioBuffer.duration;
    audioStart = Math.max(0, Math.min(duration, Number.isFinite(audioStart) ? audioStart : 0));
    audioEnd = Math.max(0, Math.min(duration, Number.isFinite(audioEnd) ? audioEnd : duration));
    if (audioEnd - audioStart < 0.01) {
      if (changed === "start") audioStart = Math.max(0, audioEnd - 0.01);
      else audioEnd = Math.min(duration, audioStart + 0.01);
      if (audioEnd - audioStart < 0.01) {
        audioStart = 0;
        audioEnd = duration;
      }
    }
    getById("audio-start").value = audioStart.toFixed(2);
    getById("audio-end").value = audioEnd.toFixed(2);
    getById("audio-start").max = duration;
    getById("audio-end").max = duration;
    drawAudioWaveform();
  }

  function drawAudioWaveform() {
    if (!audioCanvas) return;
    const rect = audioCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width)),
      height = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (audioCanvas.width !== Math.round(width * dpr) || audioCanvas.height !== Math.round(
        height * dpr)) {
      audioCanvas.width = Math.round(width * dpr);
      audioCanvas.height = Math.round(height * dpr);
    }
    const ctx = audioCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0c1016";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#27313d";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = Math.round(height * i / 4) + .5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (!audioBuffer) {
      ctx.fillStyle = "#9098a3";
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("A forma de onda aparecerá aqui", width / 2, height / 2);
      return;
    }
    const duration = audioBuffer.duration,
      xStart = audioStart / duration * width,
      xEnd = audioEnd / duration * width;
    ctx.fillStyle = "rgba(88,123,169,.16)";
    ctx.fillRect(xStart, 0, Math.max(0, xEnd - xStart), height);
    const channels = Array.from({
      length: audioBuffer.numberOfChannels
    }, (_, i) => audioBuffer.getChannelData(i));
    const samplesPerPixel = Math.max(1, Math.floor(audioBuffer.length / width));
    const mid = height / 2,
      amp = height * .43;
    for (let x = 0; x < width; x++) {
      const from = x * samplesPerPixel,
        to = Math.min(audioBuffer.length, from + samplesPerPixel);
      let peak = 0;
      for (let c = 0; c < channels.length; c++)
        for (let i = from; i < to; i += Math.max(1, Math.floor((to - from) / 48))) peak = Math
          .max(peak, Math.abs(channels[c][i] || 0));
      const selected = (x / width >= audioStart / duration && x / width <= audioEnd / duration);
      ctx.strokeStyle = selected ? "#8fa3bd" : "#394b61";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + .5, mid - peak * amp);
      ctx.lineTo(x + .5, mid + peak * amp);
      ctx.stroke();
    }
    const playX = (Number(getById("audio-current-time").dataset.seconds) || 0) / duration * width;
    if (audioPlaybackMode) {
      ctx.strokeStyle = "#dce0e6";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height);
      ctx.stroke();
    }
    [xStart, xEnd].forEach((x, i) => {
      ctx.fillStyle = "#587ba9";
      ctx.fillRect(x - 2, 0, 4, height);
      ctx.beginPath();
      ctx.moveTo(x - 7, 0);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#dce0e6";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = i === 0 ? "left" : "right";
      ctx.fillText(i === 0 ? "INÍCIO" : "FIM", Math.max(4, Math.min(width - 4, x + (i === 0 ?
        7 : -7))), height - 7);
    });
  }
  async function loadAudioFile(file) {
    if (!file) return;
    stopAudioPlayback();
    audioSetEnabled(false);
    audioSetStatus("Lendo e decodificando o áudio…");
    try {
      const bytes = await file.arrayBuffer();
      const ctx = audioCtx();
      if (ctx.state === "suspended") await ctx.resume();
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      audioBuffer = decoded;
      audioFileName = sanitizeFileName(file.name.replace(/\.[^.]*$/, "")) || "audio";
      audioStart = 0;
      audioEnd = decoded.duration;
      getById("audio-file-info").hidden = false;
      getById("audio-file-name").textContent = file.name;
      getById("audio-duration-label").textContent =
        `${formatFileSize(file.size)} · ${decoded.sampleRate.toLocaleString("pt-BR")} Hz`;
      getById("audio-duration").textContent = audioFmt(decoded.duration);
      getById("audio-current-time").textContent = audioFmt(0);
      getById("audio-current-time").dataset.seconds = "0";
      audioSetEnabled(true);
      audioClampSelection();
      audioSetStatus(
        `Áudio carregado: ${decoded.numberOfChannels} canal(is), ${decoded.sampleRate.toLocaleString("pt-BR")} Hz. A exportação disponível é WAV PCM.`,
        "success");
    } catch (e) {
      audioBuffer = null;
      audioSetEnabled(false);
      drawAudioWaveform();
      audioSetStatus(
        "Não foi possível decodificar este arquivo. Tente outro formato de áudio compatível com o navegador.",
        "error");
    }
  }

  function stopAudioPlayback() {
    if (audioPlaybackFrame) cancelAnimationFrame(audioPlaybackFrame);
    audioPlaybackFrame = 0;
    if (audioSource) {
      try {
        audioSource.stop();
      } catch (e) {}
      try {
        audioSource.disconnect();
      } catch (e) {}
      audioSource = null;
    }
    audioPlaybackMode = "";
    if (audioBuffer) {
      getById("audio-current-time").dataset.seconds = String(audioPlaybackOffset);
      getById("audio-current-time").textContent = audioFmt(audioPlaybackOffset);
    }
    if (getById("audio-stop")) getById("audio-stop").disabled = true;
    if (audioBuffer) {
      getById("audio-play-all").disabled = false;
      getById("audio-play-selection").disabled = false;
    }
    drawAudioWaveform();
  }

  function updateAudioPlaybackUI() {
    if (!audioPlaybackMode || !audioContext) return;
    const elapsed = audioContext.currentTime - audioPlaybackStartedAt;
    const current = audioPlaybackOffset + elapsed;
    getById("audio-current-time").dataset.seconds = String(current);
    getById("audio-current-time").textContent = audioFmt(current);
    drawAudioWaveform();
    const limit = audioPlaybackMode === "all" ? audioBuffer.duration : audioEnd;
    if (current >= limit) {
      stopAudioPlayback();
      getById("audio-current-time").dataset.seconds = String(limit);
      getById("audio-current-time").textContent = audioFmt(limit);
      drawAudioWaveform();
      return;
    }
    audioPlaybackFrame = requestAnimationFrame(updateAudioPlaybackUI);
  }
  async function playAudio(mode) {
    if (!audioBuffer) return;
    stopAudioPlayback();
    try {
      const ctx = audioCtx();
      if (ctx.state === "suspended") await ctx.resume();
      const start = mode === "all" ? 0 : audioStart,
        end = mode === "all" ? audioBuffer.duration : audioEnd;
      if (end - start < 0.01) throw new Error(
        "Selecione um trecho com duração maior que zero.");
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      audioSource = source;
      audioPlaybackMode = mode;
      audioPlaybackOffset = start;
      audioPlaybackStartedAt = ctx.currentTime;
      getById("audio-current-time").dataset.seconds = String(start);
      getById("audio-current-time").textContent = audioFmt(start);
      getById("audio-stop").disabled = false;
      getById("audio-play-all").disabled = true;
      getById("audio-play-selection").disabled = true;
      source.onended = () => {
        if (audioSource === source) {
          stopAudioPlayback();
          getById("audio-current-time").dataset.seconds = String(end);
          getById("audio-current-time").textContent = audioFmt(end);
          drawAudioWaveform();
        }
      };
      source.start(0, start, end - start);
      audioPlaybackFrame = requestAnimationFrame(updateAudioPlaybackUI);
    } catch (e) {
      stopAudioPlayback();
      audioSetStatus(e.message || "Não foi possível reproduzir o áudio.", "error");
    }
  }

  function audioPointerSeconds(event) {
    const rect = audioCanvas.getBoundingClientRect();
    return Math.max(0, Math.min(audioBuffer.duration, (event.clientX - rect.left) / rect.width *
      audioBuffer.duration));
  }
  audioCanvas.addEventListener("pointerdown", e => {
    if (!audioBuffer) return;
    const t = audioPointerSeconds(e),
      ds = Math.abs(t - audioStart),
      de = Math.abs(t - audioEnd);
    audioDragMarker = ds <= de ? "start" : "end";
    audioCanvas.setPointerCapture?.(e.pointerId);
    const next = audioPointerSeconds(e);
    if (audioDragMarker === "start") audioStart = Math.min(next, audioEnd - .01);
    else audioEnd = Math.max(next, audioStart + .01);
    audioClampSelection(audioDragMarker);
    e.preventDefault();
  });
  audioCanvas.addEventListener("pointermove", e => {
    if (!audioBuffer || !audioDragMarker) return;
    const t = audioPointerSeconds(e);
    if (audioDragMarker === "start") audioStart = Math.min(t, audioEnd - .01);
    else audioEnd = Math.max(t, audioStart + .01);
    audioClampSelection(audioDragMarker);
    e.preventDefault();
  });
  const finishAudioDrag = () => {
    audioDragMarker = null;
  };
  audioCanvas.addEventListener("pointerup", finishAudioDrag);
  audioCanvas.addEventListener("pointercancel", finishAudioDrag);
  audioCanvas.addEventListener("lostpointercapture", finishAudioDrag);
  getById("audio-start").addEventListener("change", () => {
    if (!audioBuffer) return;
    const v = Number(getById("audio-start").value);
    audioStart = Number.isFinite(v) ? v : 0;
    audioClampSelection("start");
  });
  getById("audio-end").addEventListener("change", () => {
    if (!audioBuffer) return;
    const v = Number(getById("audio-end").value);
    audioEnd = Number.isFinite(v) ? v : audioBuffer.duration;
    audioClampSelection("end");
  });
  getById("audio-file").addEventListener("change", e => {
    loadAudioFile(e.target.files[0]);
    e.target.value = "";
  });
  setupDrop(getById("audio-drop"), getById("audio-file"), files => {
    if (files[0]) loadAudioFile(files[0]);
  });
  getById("audio-play-all").addEventListener("click", () => playAudio("all"));
  getById("audio-play-selection").addEventListener("click", () => playAudio("selection"));
  getById("audio-stop").addEventListener("click", stopAudioPlayback);
  getById("audio-reset-selection").addEventListener("click", () => {
    if (!audioBuffer) return;
    audioStart = 0;
    audioEnd = audioBuffer.duration;
    audioClampSelection();
  });

  function makeWavBlob(buffer, start, end) {
    const sampleRate = buffer.sampleRate,
      startFrame = Math.max(0, Math.floor(start * sampleRate)),
      endFrame = Math.min(buffer.length, Math.ceil(end * sampleRate));
    const frameCount = endFrame - startFrame,
      channels = buffer.numberOfChannels;
    if (frameCount < 1) throw new Error("O trecho selecionado está vazio.");
    const bytesPerSample = 2,
      blockAlign = channels * bytesPerSample,
      dataSize = frameCount * blockAlign;
    const out = new ArrayBuffer(44 + dataSize),
      view = new DataView(out);
    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeString(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, dataSize, true);
    let offset = 44;
    for (let i = startFrame; i < endFrame; i++)
      for (let c = 0; c < channels; c++) {
        const sample = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i] || 0));
        view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
        offset += 2;
      }
    return new Blob([out], {
      type: "audio/wav"
    });
  }
  getById("audio-export").addEventListener("click", () => {
    if (!audioBuffer) return;
    try {
      const blob = makeWavBlob(audioBuffer, audioStart, audioEnd);
      downloadBlob(blob, `${audioFileName}-corte.wav`);
      audioSetStatus(`Trecho exportado em WAV PCM: ${audioFmt(audioEnd-audioStart)}.`,
        "success");
    } catch (e) {
      audioSetStatus(e.message || "Falha ao exportar o trecho.", "error");
    }
  });

  // Shared tool pages for image, video, transcription, transfer, and utility tools.
  const imageRoutes = new Set(["background-remover", "object-remover", "image-upscaler", "compressor", "image-cropper"]);
  const studioPanels = {
    "video-cutter": "studio-video", "background-remover": "studio-image", "object-remover": "studio-image",
    "image-upscaler": "studio-image", compressor: "studio-image", "image-cropper": "studio-image",
    "video-frames": "studio-frames", transcriber: "studio-transcriber", "text-formatter": "studio-text",
    "word-counter": "studio-text", "asset-bank": "studio-assets", "screen-recorder": "studio-recorder",
    "password-generator": "studio-password"
  };
  function configureStudio(route) {
    const meta = studioTitles[route];
    if (!meta) return;
    getById("studio-title").textContent = meta[0];
    getById("studio-description").textContent = meta[1];
    document.querySelectorAll(".studio-panel").forEach(panel => panel.hidden = panel.id !== studioPanels[route]);
    const studioTag = getById("studio-tag");
    if (studioTag) studioTag.textContent = imageRoutes.has(route) ? "IMAGEM" : "";
    if (imageRoutes.has(route)) configureImageRoute(route);
    if (route === "asset-bank") renderAssetBank();
    if (route === "text-formatter" || route === "word-counter") { getById("text-format-actions").hidden = route !== "text-formatter"; getById("word-count-results").hidden = route !== "word-counter"; updateWordCounts(); }
  }

  let sourceImage = null, sourceImageName = "imagem", imageChanged = false, cloneSource = null, cloneAnchor = null, cropStart = null, cropRect = null, cropOverlay = null;
  const imageCanvas = getById("image-canvas"), imageCtx = imageCanvas.getContext("2d", { willReadFrequently: true });
  const imageControl = getById("image-controls");
  function makeModelCanvas(canvas, maxEdge) {
    const scale=Math.min(1,maxEdge/Math.max(canvas.width,canvas.height)), out=document.createElement("canvas");
    out.width=Math.max(1,Math.round(canvas.width*scale)); out.height=Math.max(1,Math.round(canvas.height*scale));
    out.getContext("2d").drawImage(canvas,0,0,out.width,out.height); return out;
  }
  function setModelProgress(statusId, label, info) {
    if (info?.status === "progress" && Number.isFinite(info.progress)) setStatus(statusId, `${label}: ${Math.round(info.progress)}%`);
    else if (info?.status === "done") setStatus(statusId, `${label}: finalizando…`);
    else setStatus(statusId, `${label}…`);
  }
  function configureImageRoute(route) {
    const imageToolMarkup = {
      "background-remover": '<p class="hint">O modelo MODNet, executado no aparelho, é especializado em recortar pessoas. O primeiro uso baixa o modelo e pode demorar um pouco.</p>',
      "object-remover": '<p class="hint">Clique em uma área limpa para copiar. Depois pinte sobre a área que deseja cobrir. Repita a amostra quando precisar.</p><label for="clone-size">Tamanho do pincel</label><input id="clone-size" type="range" min="8" max="120" value="36">',
      "image-upscaler": '<p class="hint">Modelo Swin2SR local: amplia 2× e recria detalhes. Para manter o uso de memória sob controle, imagens acima de 512 px no lado maior são reduzidas antes do modelo.</p>',
      compressor: '<label for="compress-format">Formato</label><select id="compress-format"><option value="image/webp">WebP</option><option value="image/jpeg">JPG</option></select><label for="compress-quality">Qualidade</label><input id="compress-quality" type="range" min="20" max="100" value="82"><span id="compress-quality-label">82%</span>',
      "image-cropper": '<p class="hint">Arraste sobre a imagem para marcar a área. Depois toque em “Aplicar recorte”.</p>'
    };
    imageControl.innerHTML = imageToolMarkup[route];
    imageControl.hidden = false;
    getById("image-workspace").hidden = !sourceImage;
    getById("image-run").textContent = ({"background-remover":"Remover fundo com IA local","object-remover":"Ativar pincel de clonagem","image-upscaler":"Ampliar 2× com IA local",compressor:"Comprimir imagem","image-cropper":"Recortar imagem"})[route];
    getById("image-run").disabled = !sourceImage || route === "object-remover";
    getById("image-download").disabled = !sourceImage;
    if (sourceImage) {
      drawSourceImage();
    }
    if (route === "image-cropper") ensureCropOverlay();
    else { cropStart = null; cropRect = null; cropOverlay?.remove(); cropOverlay = null; }
    if (route === "compressor") getById("compress-quality").oninput = e => getById("compress-quality-label").textContent = `${e.target.value}%`;
  }
  function drawSourceImage() {
    const maxEdge = 4096, ratio = Math.min(1, maxEdge / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
    imageCanvas.width = Math.round(sourceImage.naturalWidth * ratio);
    imageCanvas.height = Math.round(sourceImage.naturalHeight * ratio);
    imageCtx.clearRect(0, 0, imageCanvas.width, imageCanvas.height);
    imageCtx.drawImage(sourceImage, 0, 0, imageCanvas.width, imageCanvas.height);
    getById("image-workspace").hidden = false;
  }
  function ensureCropOverlay() {
    if (!cropOverlay) {
      cropOverlay = document.createElement("div");
      cropOverlay.className = "crop-selection";
      cropOverlay.setAttribute("aria-hidden", "true");
      getById("image-workspace").appendChild(cropOverlay);
    }
    cropOverlay.hidden = !cropRect;
  }
  function updateCropOverlay() {
    if (!cropRect || !cropOverlay) return;
    const box = imageCanvas.getBoundingClientRect();
    const scaleX = box.width / imageCanvas.width, scaleY = box.height / imageCanvas.height;
    cropOverlay.hidden = false;
    cropOverlay.style.left = `${imageCanvas.offsetLeft + cropRect.x * scaleX}px`;
    cropOverlay.style.top = `${imageCanvas.offsetTop + cropRect.y * scaleY}px`;
    cropOverlay.style.width = `${cropRect.width * scaleX}px`;
    cropOverlay.style.height = `${cropRect.height * scaleY}px`;
  }
  function imagePoint(event) {
    const box = imageCanvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(imageCanvas.width, (event.clientX - box.left) * imageCanvas.width / box.width)), y: Math.max(0, Math.min(imageCanvas.height, (event.clientY - box.top) * imageCanvas.height / box.height)) };
  }
  getById("image-input").addEventListener("change", event => {
    const file = event.target.files?.[0]; if (!file) return;
    sourceImageName = sanitizeFileName(file.name.replace(/\.[^.]+$/, "")) || "imagem"; cloneAnchor=null; cloneSource=null;
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { sourceImage = image; URL.revokeObjectURL(url); cropRect = null; drawSourceImage(); getById("image-controls").hidden = false; getById("image-run").disabled = currentView === "object-remover"; getById("image-download").disabled = false; setStatus("image-status", `Imagem carregada: ${imageCanvas.width} × ${imageCanvas.height} px.`, "success"); if (currentView === "image-cropper") ensureCropOverlay(); };
    image.onerror = () => { URL.revokeObjectURL(url); setStatus("image-status", "Não foi possível abrir esta imagem.", "error"); };
    image.src = url;
  });
  function imageBlob(type = "image/png", quality) { return new Promise((resolve, reject) => imageCanvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Não foi possível exportar esta imagem.")), type, quality)); }
  getById("image-run").addEventListener("click", async () => {
    if (!sourceImage) return;
    try {
      if (currentView === "background-remover") {
        setStatus("image-status", "Preparando o modelo local…");
        const segmenter = await getLocalPipeline("modnet", "background-removal", "Xenova/modnet", info => setModelProgress("image-status", "Baixando modelo de recorte", info));
        setStatus("image-status", "Recortando a pessoa no aparelho…");
        const inputCanvas = makeModelCanvas(imageCanvas, 768);
        const result = await segmenter(inputCanvas);
        const maskResult = Array.isArray(result) ? result[0] : result;
        const mask = typeof maskResult?.toCanvas === "function" ? maskResult.toCanvas() : maskResult?.mask?.toCanvas?.();
        if (!mask) throw new Error("O modelo não retornou uma máscara válida. Tente outra foto de uma pessoa bem visível.");
        const maskCanvas = document.createElement("canvas"); maskCanvas.width=imageCanvas.width; maskCanvas.height=imageCanvas.height;
        const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true }); maskCtx.drawImage(mask,0,0,maskCanvas.width,maskCanvas.height);
        const maskData = maskCtx.getImageData(0,0,maskCanvas.width,maskCanvas.height);
        let minMask=255,maxMask=0;
        for(let i=0;i<maskData.data.length;i+=4){const value=Math.round(maskData.data[i]*.299+maskData.data[i+1]*.587+maskData.data[i+2]*.114);maskData.data[i+3]=value;minMask=Math.min(minMask,value);maxMask=Math.max(maxMask,value);}
        if(maxMask<20 || maxMask-minMask<20) throw new Error("Não foi possível identificar a pessoa nesta imagem. O original foi preservado; tente uma foto com a pessoa mais nítida e separada do fundo.");
        maskCtx.putImageData(maskData,0,0);
        const original = document.createElement("canvas"); original.width=imageCanvas.width; original.height=imageCanvas.height; original.getContext("2d").drawImage(imageCanvas,0,0);
        const out = document.createElement("canvas"); out.width=imageCanvas.width; out.height=imageCanvas.height;
        const outCtx=out.getContext("2d"); outCtx.drawImage(original,0,0); outCtx.globalCompositeOperation="destination-in"; outCtx.drawImage(maskCanvas,0,0); outCtx.globalCompositeOperation="source-over";
        imageCanvas.width=out.width; imageCanvas.height=out.height; imageCtx.drawImage(out,0,0); imageChanged=true;
        setStatus("image-status", "Fundo removido. A transparência aparece no quadriculado; baixe em PNG para preservá-la.", "success");
      } else if (currentView === "image-upscaler") {
        setStatus("image-status", "Preparando o modelo local…");
        const upscaler = await getLocalPipeline("swin2sr", "image-to-image", "Xenova/swin2SR-classical-sr-x2-64", info => setModelProgress("image-status", "Baixando modelo de ampliação", info));
        setStatus("image-status", "Ampliando a imagem no aparelho…");
        const inputCanvas = makeModelCanvas(imageCanvas, 512);
        const result = await upscaler(inputCanvas);
        const output = (Array.isArray(result) ? result[0] : result).toCanvas();
        if (output.width > 4096 || output.height > 4096) throw new Error("O resultado excede o limite seguro de 4096 px.");
        imageCanvas.width=output.width; imageCanvas.height=output.height; imageCtx.drawImage(output,0,0); imageChanged=true;
        setStatus("image-status", `Imagem ampliada com IA local: ${output.width} × ${output.height} px.`, "success");
      } else if (currentView === "compressor") {
        const type = getById("compress-format").value, quality = Number(getById("compress-quality").value)/100, blob=await imageBlob(type,quality); downloadBlob(blob,`${sourceImageName}-comprimida.${type==="image/webp"?"webp":"jpg"}`); setStatus("image-status", `Arquivo exportado: ${formatFileSize(blob.size)}.`, "success"); return;
      } else if (currentView === "image-cropper") {
        if (!cropRect || cropRect.width < 2 || cropRect.height < 2) throw new Error("Arraste na imagem para escolher a área que deseja cortar.");
        const {x,y,width,height}=cropRect, original=document.createElement("canvas"); original.width=imageCanvas.width;original.height=imageCanvas.height;original.getContext("2d").drawImage(imageCanvas,0,0);imageCanvas.width=width;imageCanvas.height=height;imageCtx.drawImage(original,x,y,width,height,0,0,width,height);imageChanged=true;cropRect=null;cropOverlay?.remove();cropOverlay=null;setStatus("image-status",`Recorte aplicado: ${width} × ${height} px.`,"success");
      }
      getById("image-download").disabled=false;
    } catch (error) { setStatus("image-status",error.message||"Falha ao processar imagem.","error"); }
  });
  getById("image-download").addEventListener("click", async () => { try { const blob=await imageBlob("image/png"); downloadBlob(blob,`${sourceImageName}-${currentView}.png`); setStatus("image-status",`Imagem salva (${formatFileSize(blob.size)}).`,"success"); } catch(e) { setStatus("image-status",e.message,"error"); } });
  imageCanvas.addEventListener("pointerdown", e => {
    if(currentView==="image-cropper"&&sourceImage){e.preventDefault();cropStart=imagePoint(e);cropRect={x:cropStart.x,y:cropStart.y,width:1,height:1};ensureCropOverlay();imageCanvas.setPointerCapture(e.pointerId);updateCropOverlay();setStatus("image-status","Arraste para ajustar o recorte.");return;}
    if(currentView!=="object-remover"||!sourceImage)return;
    if(e.button===2||e.shiftKey){e.preventDefault();const box=imageCanvas.getBoundingClientRect();cloneAnchor={x:(e.clientX-box.left)*imageCanvas.width/box.width,y:(e.clientY-box.top)*imageCanvas.height/box.height};setStatus("image-status","Nova amostra definida.","success");return;}
    const r=imageCanvas.getBoundingClientRect(), x=(e.clientX-r.left)*imageCanvas.width/r.width, y=(e.clientY-r.top)*imageCanvas.height/r.height;
    if(!cloneAnchor){cloneAnchor={x,y};setStatus("image-status","Amostra definida. Pinte sobre a área para cloná-la.","success");return;}
    cloneSource=document.createElement("canvas");cloneSource.width=imageCanvas.width;cloneSource.height=imageCanvas.height;cloneSource.getContext("2d").drawImage(imageCanvas,0,0);imageCanvas.setPointerCapture(e.pointerId);imageCanvas.dataset.cloneActive="1";imageCanvas.dataset.cloneX=x;imageCanvas.dataset.cloneY=y;
  });
  imageCanvas.addEventListener("pointermove", e => { if(imageCanvas.dataset.cloneActive!=="1"||!cloneSource)return; const r=imageCanvas.getBoundingClientRect(),x=(e.clientX-r.left)*imageCanvas.width/r.width,y=(e.clientY-r.top)*imageCanvas.height/r.height,size=Number(getById("clone-size").value),dx=x-Number(imageCanvas.dataset.cloneX),dy=y-Number(imageCanvas.dataset.cloneY),sx=cloneAnchor.x+dx-size/2,sy=cloneAnchor.y+dy-size/2;imageCtx.save();imageCtx.beginPath();imageCtx.arc(x,y,size/2,0,Math.PI*2);imageCtx.clip();imageCtx.drawImage(cloneSource,sx,sy,size,size,x-size/2,y-size/2,size,size);imageCtx.restore();getById("image-download").disabled=false; });
  imageCanvas.addEventListener("pointermove", e => { if(currentView!=="image-cropper"||!cropStart)return;const p=imagePoint(e);cropRect={x:Math.min(cropStart.x,p.x),y:Math.min(cropStart.y,p.y),width:Math.abs(p.x-cropStart.x),height:Math.abs(p.y-cropStart.y)};updateCropOverlay(); });
  ["pointerup","pointercancel","lostpointercapture"].forEach(name=>imageCanvas.addEventListener(name,()=>{if(currentView==="image-cropper"&&cropStart){cropStart=null;setStatus("image-status",cropRect&&cropRect.width>1&&cropRect.height>1?`Área marcada: ${Math.round(cropRect.width)} × ${Math.round(cropRect.height)} px.`:"Arraste uma área maior sobre a imagem.");}}));
  ["pointerup","pointercancel","lostpointercapture"].forEach(name=>imageCanvas.addEventListener(name,()=>{imageCanvas.dataset.cloneActive="0";}));
  imageCanvas.addEventListener("contextmenu",e=>{if(currentView==="object-remover"){e.preventDefault();const r=imageCanvas.getBoundingClientRect();cloneAnchor={x:(e.clientX-r.left)*imageCanvas.width/r.width,y:(e.clientY-r.top)*imageCanvas.height/r.height};setStatus("image-status","Nova amostra definida.","success");}});

  // Local video trimming via canvas capture and MediaRecorder.
  const videoPreview=getById("video-preview");
  const videoStart=getById("video-start"),videoEnd=getById("video-end"),videoFmtTime=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,"0")}`;
  function updateVideoTrim(){let start=Number(videoStart.value),end=Number(videoEnd.value);if(start>=end){if(document.activeElement===videoStart)videoEnd.value=Math.min(Number(videoEnd.max),start+.1);else videoStart.value=Math.max(0,end-.1);start=Number(videoStart.value);end=Number(videoEnd.value);}getById("video-start-label").textContent=videoFmtTime(start);getById("video-end-label").textContent=videoFmtTime(end);const sel=getById("trim-selection");if(sel){sel.style.left=`${start/Number(videoStart.max)*100}%`;sel.style.width=`${(end-start)/Number(videoStart.max)*100}%`;}}
  [videoStart,videoEnd].forEach(input=>input.addEventListener("input",()=>{updateVideoTrim();if(videoPreview.duration){videoPreview.currentTime=Number(input.value);}}));
  async function buildFilmstrip(){const strip=getById("video-filmstrip");strip.querySelectorAll("img").forEach(x=>x.remove());const saved=videoPreview.currentTime;for(let i=0;i<8;i++){const t=videoPreview.duration*i/8;await new Promise(resolve=>{videoPreview.addEventListener("seeked",resolve,{once:true});videoPreview.currentTime=t;});const c=document.createElement("canvas");c.width=120;c.height=68;c.getContext("2d").drawImage(videoPreview,0,0,c.width,c.height);const img=document.createElement("img");img.src=c.toDataURL("image/jpeg",.55);img.alt="";strip.insertBefore(img,getById("trim-selection"));}videoPreview.currentTime=saved;}
  getById("video-input").addEventListener("change",e=>{const file=e.target.files?.[0];if(!file)return;videoPreview.src=URL.createObjectURL(file);videoPreview.hidden=false;videoPreview.onloadedmetadata=async()=>{for(const slider of [videoStart,videoEnd])slider.max=videoPreview.duration;videoStart.value=0;videoEnd.value=videoPreview.duration;getById("video-trim-controls").hidden=false;await buildFilmstrip();updateVideoTrim();getById("video-cut").disabled=false;setStatus("video-status",`Vídeo carregado · ${videoFmtTime(videoPreview.duration)}. Arraste as alças na faixa para escolher o trecho.`,"success");};});
  getById("video-cut").addEventListener("click",async()=>{let stream;try{if(!window.MediaRecorder)throw new Error("Este navegador não oferece exportação de vídeo.");const mime=["video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));if(!mime)throw new Error("Este navegador não oferece um formato de exportação compatível.");const start=Number(videoStart.value),end=Number(videoEnd.value),canvas=document.createElement("canvas"),scale=Math.min(1,1280/videoPreview.videoWidth);canvas.width=Math.round(videoPreview.videoWidth*scale);canvas.height=Math.round(videoPreview.videoHeight*scale);const ctx=canvas.getContext("2d");stream=canvas.captureStream(30);const capture=videoPreview.captureStream?.()||videoPreview.mozCaptureStream?.();capture?.getAudioTracks().forEach(t=>stream.addTrack(t));if(Math.abs(videoPreview.currentTime-start)>.02)await new Promise(resolve=>{videoPreview.addEventListener("seeked",resolve,{once:true});videoPreview.currentTime=start;});const chunks=[],recorder=new MediaRecorder(stream,{mimeType:mime});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{const ext=mime.includes("mp4")?"mp4":"webm";downloadBlob(new Blob(chunks,{type:mime}),`video-cortado.${ext}`);stream.getTracks().forEach(t=>t.stop());setStatus("video-status",`Trecho exportado em ${ext.toUpperCase()}.`,"success");getById("video-cut").disabled=false;};getById("video-cut").disabled=true;recorder.start();let frame;const draw=()=>{ctx.drawImage(videoPreview,0,0,canvas.width,canvas.height);if(videoPreview.currentTime>=end||videoPreview.ended){cancelAnimationFrame(frame);videoPreview.pause();recorder.stop();}else frame=requestAnimationFrame(draw);};await videoPreview.play();draw();setStatus("video-status",`Exportando em ${mime.includes("mp4")?"MP4":"WebM"}…`);}catch(error){stream?.getTracks().forEach(t=>t.stop());setStatus("video-status",error.message||"Não foi possível exportar o vídeo.","error");getById("video-cut").disabled=false;}});

  // Screen recorder.
  let screenStream=null, screenRecorder=null, screenChunks=[];
  getById("record-start").addEventListener("click",async()=>{try{if(!navigator.mediaDevices?.getDisplayMedia)throw new Error("A gravação de tela exige HTTPS ou localhost e um navegador compatível.");screenStream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});screenChunks=[];screenRecorder=new MediaRecorder(screenStream);screenRecorder.ondataavailable=e=>{if(e.data.size)screenChunks.push(e.data);};screenRecorder.onstop=()=>{downloadBlob(new Blob(screenChunks,{type:screenRecorder.mimeType||"video/webm"}),"gravacao-de-tela.webm");screenStream?.getTracks().forEach(t=>t.stop());getById("record-start").disabled=false;getById("record-stop").disabled=true;setStatus("record-status","Gravação salva em WebM.","success");};screenRecorder.start();getById("record-start").disabled=true;getById("record-stop").disabled=false;setStatus("record-status","Gravando tela…");}catch(e){setStatus("record-status",e.message,"error");}});
  getById("record-stop").addEventListener("click",()=>{if(screenRecorder?.state==="recording")screenRecorder.stop();});

  // Whisper transcription runs locally in the browser after the model is cached.
  let transcriptionFile=null;
  getById("transcriber-file").addEventListener("change",e=>{transcriptionFile=e.target.files?.[0]||null;getById("transcriber-run").disabled=!transcriptionFile;if(transcriptionFile)setStatus("transcriber-status",`${transcriptionFile.name} · ${formatFileSize(transcriptionFile.size)}. O modelo baixa no primeiro uso.`);});
  getById("transcriber-run").addEventListener("click",async()=>{if(!transcriptionFile)return;if(transcriptionFile.size>20*1024*1024){setStatus("transcriber-status","O limite por áudio é 20 MB.","error");return;}let audioContext=null;try{getById("transcriber-run").disabled=true;setStatus("transcriber-status","Abrindo o áudio local…");audioContext=new (window.AudioContext||window.webkitAudioContext)();const decoded=await audioContext.decodeAudioData(await transcriptionFile.arrayBuffer());if(decoded.duration>900)throw new Error("O limite por áudio é 15 minutos para manter o processamento viável em celulares.");const targetRate=16000,offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*targetRate),targetRate),source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start(0);const mono=await offline.startRendering();setStatus("transcriber-status","Preparando o modelo Whisper local…");const transcriber=await getLocalPipeline("whisper-tiny","automatic-speech-recognition","Xenova/whisper-tiny",info=>setModelProgress("transcriber-status","Baixando modelo Whisper",info));setStatus("transcriber-status","Transcrevendo no aparelho. Isso pode levar alguns minutos…");const result=await transcriber(mono.getChannelData(0),{language:getById("transcriber-language").value,task:"transcribe",chunk_length_s:30,stride_length_s:5});getById("transcriber-output").value=result.text||"";setStatus("transcriber-status","Transcrição concluída no aparelho.","success");}catch(e){setStatus("transcriber-status",e.message||"Não foi possível transcrever este arquivo.","error");}finally{audioContext?.close();getById("transcriber-run").disabled=!transcriptionFile;}});
  getById("transcriber-copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(getById("transcriber-output").value);setStatus("transcriber-status","Transcrição copiada.","success");}catch(e){setStatus("transcriber-status","Selecione o texto para copiá-lo manualmente.","error");}});
  getById("transcriber-download").addEventListener("click",()=>downloadBlob(new Blob([getById("transcriber-output").value],{type:"text/plain;charset=utf-8"}),"transcricao.txt"));

  // Extract a still frame from a local video.
  const frameVideo = getById("frame-video");
  getById("frame-video-input").addEventListener("change", e => { const file=e.target.files?.[0];if(!file)return;frameVideo.src=URL.createObjectURL(file);frameVideo.hidden=false;frameVideo.onloadedmetadata=()=>{getById("frame-time").max=frameVideo.duration;getById("frame-time").value=0;getById("frame-time").disabled=false;getById("frame-time-label").textContent=videoFmtTime(0);getById("frame-save").disabled=false;setStatus("frame-status",`${frameVideo.videoWidth} × ${frameVideo.videoHeight} · ${frameVideo.duration.toFixed(1)} s`,"success");}; });
  getById("frame-time").addEventListener("input",e=>{const t=Number(e.target.value);getById("frame-time-label").textContent=videoFmtTime(t);frameVideo.currentTime=t;});
  getById("frame-save").addEventListener("click",async()=>{try{const time=Math.max(0,Math.min(frameVideo.duration,Number(getById("frame-time").value)||0));if(Math.abs(frameVideo.currentTime-time)>0.02)await new Promise(resolve=>{frameVideo.addEventListener("seeked",resolve,{once:true});frameVideo.currentTime=time;});const canvas=getById("frame-canvas"),scale=Math.min(1,2560/Math.max(frameVideo.videoWidth,frameVideo.videoHeight));canvas.width=Math.round(frameVideo.videoWidth*scale);canvas.height=Math.round(frameVideo.videoHeight*scale);canvas.getContext("2d").drawImage(frameVideo,0,0,canvas.width,canvas.height);const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Não foi possível exportar o quadro.")),"image/png"));downloadBlob(blob,`quadro-${time.toFixed(1).replace(".","-")}s.png`);setStatus("frame-status","Quadro salvo em PNG.","success");}catch(e){setStatus("frame-status",e.message,"error");}});

  // Microphone recording stays on-device and is only activated after a click.
  let voiceStream=null,voiceRecorder=null,voiceChunks=[];
  getById("voice-start").addEventListener("click",async()=>{try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Este navegador não permite gravar áudio. Abra o app em HTTPS ou localhost.");voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});voiceChunks=[];let options={};if(MediaRecorder.isTypeSupported("audio/webm;codecs=opus"))options.mimeType="audio/webm;codecs=opus";else if(MediaRecorder.isTypeSupported("audio/mp4"))options.mimeType="audio/mp4";voiceRecorder=new MediaRecorder(voiceStream,options);voiceRecorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data);};voiceRecorder.onstop=()=>{const type=voiceRecorder.mimeType||"audio/webm",ext=type.includes("mp4")?"m4a":"webm";downloadBlob(new Blob(voiceChunks,{type}),`gravacao-de-voz.${ext}`);voiceStream?.getTracks().forEach(t=>t.stop());getById("voice-start").disabled=false;getById("voice-stop").disabled=true;setStatus("voice-status","Áudio salvo neste dispositivo.","success");};voiceRecorder.start();getById("voice-start").disabled=true;getById("voice-stop").disabled=false;setStatus("voice-status","Gravando… toque em parar quando terminar.","success");}catch(e){setStatus("voice-status",e.message,"error");}});
  getById("voice-stop").addEventListener("click",()=>{if(voiceRecorder?.state==="recording")voiceRecorder.stop();});

  // Text formatter and word counter are entirely local.
  function updateWordCounts(){const value=getById("text-tool-input").value,words=value.trim()?value.trim().split(/\s+/u).length:0,paragraphs=value.trim()?value.trim().split(/\n\s*\n/u).filter(Boolean).length:0;getById("word-count-words").textContent=words.toLocaleString("pt-BR");getById("word-count-chars").textContent=value.length.toLocaleString("pt-BR");getById("word-count-chars-no-space").textContent=value.replace(/\s/gu,"").length.toLocaleString("pt-BR");getById("word-count-paragraphs").textContent=paragraphs.toLocaleString("pt-BR");}
  getById("text-tool-input").addEventListener("input",updateWordCounts);
  getById("text-format-actions").addEventListener("click",e=>{const action=e.target.closest("[data-text-action]")?.dataset.textAction;if(!action)return;const field=getById("text-tool-input"),value=field.value;field.value=({upper:()=>value.toLocaleUpperCase("pt-BR"),lower:()=>value.toLocaleLowerCase("pt-BR"),trim:()=>value.split("\n").map(line=>line.trim().replace(/[ \t]+/gu," ")).join("\n").trim(),lines:()=>value.split("\n").filter(line=>line.trim()).join("\n"),dedupe:()=>[...new Set(value.split("\n"))].join("\n")})[action]();updateWordCounts();setStatus("text-status","Texto atualizado localmente.","success");});
  getById("text-copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(getById("text-tool-input").value);setStatus("text-status","Texto copiado.","success");}catch(e){setStatus("text-status","Selecione o texto e copie manualmente.","error");}});
  getById("text-download").addEventListener("click",()=>downloadBlob(new Blob([getById("text-tool-input").value],{type:"text/plain;charset=utf-8"}),"texto.txt"));

  // Cryptographically generated passwords. Nothing is stored or sent.
  getById("password-length").addEventListener("input",e=>getById("password-length-label").textContent=e.target.value);
  getById("password-generate").addEventListener("click",()=>{const groups=[];if(getById("password-upper").checked)groups.push("ABCDEFGHJKLMNPQRSTUVWXYZ");if(getById("password-lower").checked)groups.push("abcdefghijkmnopqrstuvwxyz");if(getById("password-numbers").checked)groups.push("23456789");if(getById("password-symbols").checked)groups.push("!@#$%^&*()-_=+[]{}");if(!groups.length){setStatus("password-status","Escolha pelo menos um tipo de caractere.","error");return;}const all=groups.join("");function pick(max){const v=new Uint32Array(1),limit=Math.floor(0x100000000/max)*max;do{crypto.getRandomValues(v);}while(v[0]>=limit);return v[0]%max;}const chars=groups.map(group=>group[pick(group.length)]);while(chars.length<Number(getById("password-length").value))chars.push(all[pick(all.length)]);for(let i=chars.length-1;i>0;i--){const j=pick(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];}getById("password-output").value=chars.join("");setStatus("password-status","Senha criada neste dispositivo.","success");});
  getById("password-copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(getById("password-output").value);setStatus("password-status","Senha copiada. Guarde-a em um gerenciador seguro.","success");}catch(e){getById("password-output").select();setStatus("password-status","Senha selecionada para cópia manual.","error");}});

  // Small built-in SVG asset library.
  const assetDefs=[['Aurora','#6046d8','#ff65b5','circle'],['Sol','#f29c38','#ffe078','sun'],['Onda','#087e8b','#2fd3bf','wave'],['Folha','#177245','#7bd88f','leaf'],['Noite','#142a55','#62a8ff','moon'],['Flor','#9a3b8f','#ff91ce','flower'],['Fogo','#d34224','#ffc44b','flame'],['Menta','#127c72','#9df0c3','circle']];
  function makeAssetSvg(item){const [name,a,b,type]=item,shape=type==='sun'?'<circle cx="160" cy="120" r="48" fill="#fff1b5"/><path d="M30 255 Q100 170 180 245 T290 215 V320 H30Z" fill="url(#g)"/>':type==='wave'?'<path d="M0 190 Q80 100 160 190 T320 190 V320 H0Z" fill="url(#g)"/><path d="M0 245 Q80 155 160 245 T320 245 V320 H0Z" fill="#ffffff55"/>':type==='leaf'?'<path d="M60 260 Q70 50 270 55 Q255 250 60 260Z" fill="url(#g)"/><path d="M68 260 230 95" stroke="#fff" stroke-width="8"/>':type==='moon'?'<circle cx="160" cy="160" r="92" fill="url(#g)"/><circle cx="205" cy="120" r="82" fill="#182849"/>':type==='flower'?'<g fill="url(#g)"><circle cx="160" cy="92" r="45"/><circle cx="95" cy="150" r="45"/><circle cx="225" cy="150" r="45"/><circle cx="115" cy="222" r="45"/><circle cx="205" cy="222" r="45"/></g><circle cx="160" cy="165" r="35" fill="#ffe58a"/>':type==='flame'?'<path d="M160 30 Q260 155 205 235 Q190 275 140 280 Q45 265 95 160 Q105 135 130 105 Q128 175 160 185 Q205 130 160 30Z" fill="url(#g)"/>':'<circle cx="160" cy="160" r="115" fill="url(#g)"/><circle cx="105" cy="95" r="28" fill="#ffffff55"/>';return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="320" rx="48" fill="#10131a"/>${shape}</svg>`;}
  function renderAssetBank(){const grid=getById("asset-grid");grid.replaceChildren();assetDefs.forEach(item=>{const card=document.createElement("div");card.className="asset-card";const img=document.createElement("img"),svg=makeAssetSvg(item),url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));img.src=url;img.alt=item[0];const label=document.createElement("strong");label.textContent=item[0];const button=document.createElement("button");button.className="button secondary";button.type="button";button.textContent="Baixar SVG";button.addEventListener("click",()=>downloadBlob(new Blob([svg],{type:"image/svg+xml"}),`${item[0].toLowerCase()}.svg`));card.append(img,label,button);grid.append(card);});}

  if ("ResizeObserver" in window) {
    audioWaveResizeObserver = new ResizeObserver(drawAudioWaveform);
    audioWaveResizeObserver.observe(audioCanvas);
  } else window.addEventListener("resize", drawAudioWaveform);
  drawAudioWaveform();

  renderConvFiles();
  renderConvResults();
  renderPdfSources();
  updatePdfControls();
  syncViewFromHash();
})();
