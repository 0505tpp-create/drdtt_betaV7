(() => {
"use strict";
const $ = id => document.getElementById(id);
const outputIds = ["out1", "out2", "out3", "out4", "out5", "out6", "out7", "out8"];
const outputLabels = [
  "Hướng điều trị",
  "Chẩn đoán",
  "Bệnh nhân",
  "Tóm tắt khám",
  "Xét nghiệm / CĐHA",
  "Sinh hiệu",
  "Tiền sử",
  "LDVV"
];
const LIB_GROUPS = ["imaging", "medications"];
let libraries = null;
let toastTimer = null;

const oneLine = value => String(value || "")
  .replace(/[\r\n\t\f]+/g, " ")
  .replace(/\s+/g, " ")
  .replace(/\s+([,.;:])/g, "$1")
  .trim();
const norm = value => oneLine(value)
  .toLocaleLowerCase("vi")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d");

const COMMON_ICD10_CODES = new Set([
  "I10", "I11", "I12", "I13", "I20", "I21", "I25", "I48", "I50", "I63", "I64", "I67",
  "E10", "E11", "E13", "E14", "E78", "E03", "E05", "E87",
  "K25", "K25.3", "K26", "K27", "K29", "K29.7", "K21", "K30", "K59", "K70", "K74", "K76", "K80",
  "J06", "J18", "J20", "J40", "J42", "J44", "J45",
  "N18", "N19", "N20", "N30", "N39",
  "M10", "M15", "M19", "M47", "M54",
  "H81", "H81.9", "R42", "R51", "R10", "R50", "A04", "A09", "B34.9", "G43", "G44", "G45"
]);

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
}

function stripDoctorNames(str) {
  return oneLine(
    String(str || "")
      .replace(/(?:^|[\s,;\-–—(])(?:bs\.?\s*ck[i12]+|bs\.?\s*cki|bs\.?\s*ckii|bác\s*sĩ|bs\.?)\s+[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÉÈẺẼẸÊỀẾỆỂỄÍÌỈĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵĐ][a-zàáạảãâầấậẩẫăằắặẳẵéèẻẽẹêềếệểễíìỉĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵđ]+(?:\s+[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÉÈẺẼẸÊỀẾỆỂỄÍÌỈĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵĐ][a-zàáạảãâầấậẩẫăằắặẳẵéèẻẽẹêềếệểễíìỉĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵđ]+){0,3}/g, " ")
  );
}

/* ================= TỰ TÁCH OCR 2 & OCR 3 ================= */
function splitCombinedInput(rawText) {
  const text = String(rawText || "");
  if (!text.trim()) return { progress: "", orders: "", foundMarker: false };

  // Ưu tiên 1: tách ngay trước từ "Xét nghiệm:" (không phân biệt hoa/thường)
  const mXn = /xét\s*nghiệm\s*:/i.exec(text);
  if (mXn) {
    return {
      progress: text.slice(0, mXn.index).trim(),
      orders: text.slice(mXn.index).trim(),
      foundMarker: true
    };
  }

  // Dự phòng: dấu tab hoặc các nhãn chỉ định phổ biến
  const mTab = /\t/.exec(text);
  if (mTab) {
    return {
      progress: text.slice(0, mTab.index).trim(),
      orders: text.slice(mTab.index + 1).trim(),
      foundMarker: true
    };
  }

  const mFallback = /(?:chẩn\s*đoán\s*hình\s*ảnh|pha\s*thuốc|thuốc\s*\/?\s*dịch\s*truyền)\s*:/i.exec(text);
  if (mFallback) {
    return {
      progress: text.slice(0, mFallback.index).trim(),
      orders: text.slice(mFallback.index).trim(),
      foundMarker: true
    };
  }

  return { progress: text.trim(), orders: "", foundMarker: false };
}

function applyCombinedSplit() {
  const raw = $("ocrCombined").value;
  const { progress, orders, foundMarker } = splitCombinedInput(raw);
  $("ocrProgress").value = progress;
  $("ocrOrders").value = orders;
  const badge = $("splitStatus");
  if (badge) {
    if (!raw.trim()) badge.textContent = 'Tự tách tại "Xét nghiệm:"';
    else if (foundMarker) badge.textContent = "Đã tách OCR 2 & OCR 3";
    else badge.textContent = 'Chưa thấy "Xét nghiệm:" (toàn bộ ở OCR 2)';
  }
}

/* ================= CÁC HÀM TRÍCH XUẤT ================= */
function extractPatient(text) {
  const t = oneLine(text);
  if (!t) return "";

  let age = (
    t.match(/tuổi\s*[:：]?\s*(\d{1,3})\b/i) ||
    t.match(/\b(\d{1,3})\s*tuổi\b/i) ||
    t.match(/\b[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÉÈẺẼẸÊỀẾỆỂỄÍÌỈĨỊÓÒỎÕỌÔỒỐỘỔỖƠỜỚỢỞỠÚÙỦŨỤƯỪỨỰỬỮÝỲỶỸỴĐ]{2,}(?:\s+[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÉÈẺẼẸÊỀẾỆỂỄÍÌỈĨỊÓÒỎÕỌÔỒỐỘỔỖƠỜỚỢỞỠÚÙỦŨỤƯỪỨỰỬỮÝỲỶỸỴĐ]+){1,4}\s+(\d{1,3})\b/) ||
    []
  )[1];
  let gender = "";

  // Quy tắc mới theo yêu cầu:
  // "Giới tính: Nam X Nữ" -> nữ
  // "Giới tính: X Nam Nữ" -> nam
  if (/giới\s*tính\s*[:：]?\s*nam\s+[xX✗✓✔]\s*n[uữ]/i.test(t) || /\bnam\s+[xX✗✓✔]\s*n[uữ]\b/i.test(t)) {
    gender = "nữ";
  } else if (/giới\s*tính\s*[:：]?\s*[xX✗✓✔]\s*nam\s+n[uữ]/i.test(t) || /\b[xX✗✓✔]\s*nam\s+n[uữ]\b/i.test(t)) {
    gender = "nam";
  }

  // Hỗ trợ thêm định dạng checkbox kiểu cũ [x|Nam], [ |Nữ]...
  if (!gender) {
    const normalizedScan = t.replace(/\[\s+\|/g, "[ |");
    const tokenRegex = /(\[\s?\||\[x\|)\s*(nam|nữ|nu)(?![a-zàáạảãâầấậẩẫăằắặẳẵéèẻẽẹêềếệểễíìỉĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵđ])/gi;
    let m;
    while ((m = tokenRegex.exec(normalizedScan)) !== null) {
      const rawPrefix = m[1].toLowerCase();
      const rawSex = m[2].toLowerCase() === "nu" ? "nữ" : m[2].toLowerCase();
      const exactToken = `${rawPrefix === "[ |" ? "[ |" : "[x|"}${rawSex === "nữ" ? "Nữ" : "Nam"}`;
      if (exactToken === "[ |Nữ" || exactToken === "[x|Nam") { gender = "nam"; break; }
      if (exactToken === "[ |Nam" || exactToken === "[x|Nữ") { gender = "nữ"; break; }
    }
  }

  // Dự phòng cuối: từ khóa nam / nữ đứng riêng
  if (!gender) {
    const hasNam = /\bnam\b/i.test(t);
    const hasNu = /\bn[uữ]\b/i.test(t);
    if (hasNam && !hasNu) gender = "nam";
    else if (hasNu && !hasNam) gender = "nữ";
  }

  if (gender && age) return `Bệnh nhân ${gender}, ${age} tuổi`;
  if (gender) return `Bệnh nhân ${gender}, ? tuổi`;
  if (age) return `Bệnh nhân, ${age} tuổi`;
  return "";
}

function extractLDVV(text) {
  const t = oneLine(text);
  let s = t;
  const anchor = /(?:nội\s*th\s*nhận|nội\s*tổng\s*hợp\s*nhận|khoa\s*nội\s*tổng\s*hợp\s*nhận)/ig;
  let a, last = -1;
  while ((a = anchor.exec(t)) !== null) last = a.index + a[0].length;
  if (last >= 0) s = t.slice(last);
  const starts = [/cách\s*nhập\s*viện/i, /bệnh\s*nhân\s*khai/i, /bệnh\s*phát/i, /cách\s*\d+\s*ngày/i, /cùng\s*ngày\s*nhập\s*viện/i];
  let start = -1;
  for (const re of starts) {
    const m = re.exec(s);
    if (m && (start < 0 || m.index < start)) start = m.index;
  }
  if (start >= 0) s = s.slice(start);
  const end = s.toLocaleLowerCase("vi").lastIndexOf("nhập viện");
  if (end >= 0) s = s.slice(0, end + "nhập viện".length);
  else {
    const stop = /\bkhám\s*:|\btiền\s*sử\b|\bts\s*:/i.exec(s);
    if (stop) s = s.slice(0, stop.index);
  }
  return oneLine(s);
}

function extractHistory(text) {
  const t = oneLine(text);
  const re = /(?:tiền\s*sử\s*:|tiền\s*sử\b|\bts\s*:)/ig;
  let m, last = null;
  while ((m = re.exec(t)) !== null) last = m;
  if (!last) return "";
  let s = t.slice(last.index + last[0].length), end = s.length;
  for (const stop of [/\bkhám\s*:/i, /\s-\s*chẩn\s*đoán\s*:/i, /\bchẩn\s*đoán\s*:/i]) {
    const x = stop.exec(s);
    if (x && x.index < end) end = x.index;
  }
  return oneLine(s.slice(0, end).replace(/^[\s:,-]+/, ""));
}

function extractVitals(text) {
  const labels = [
    ["Mạch", /mạch\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:nhiệt độ|huyết áp|nhịp thở|cân nặng|chiều cao|bmi)\s*:|$)/i],
    ["Nhiệt độ", /nhiệt độ\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:mạch|huyết áp|nhịp thở|cân nặng|chiều cao|bmi)\s*:|$)/i],
    ["Huyết áp", /huyết áp\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:mạch|nhiệt độ|nhịp thở|cân nặng|chiều cao|bmi)\s*:|$)/i],
    ["Nhịp thở", /nhịp thở\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:mạch|nhiệt độ|huyết áp|cân nặng|chiều cao|bmi)\s*:|$)/i],
    ["Cân nặng", /cân nặng\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:mạch|nhiệt độ|huyết áp|nhịp thở|chiều cao|bmi)\s*:|$)/i],
    ["Chiều cao", /chiều cao\s*:\s*([^,;]+?)(?=\s*[,;]?\s*-?\s*(?:mạch|nhiệt độ|huyết áp|nhịp thở|cân nặng|bmi)\s*:|$)/i]
  ];
  return labels.flatMap(([label, re]) => {
    const m = re.exec(text);
    return m ? [`- ${label}: ${oneLine(m[1])}`] : [];
  }).join(", ");
}

function extractDiagnosis(text) {
  const t = oneLine(text);
  if (!t) return "";

  const re = /-\s*chẩn\s*đoán\s*:/ig;
  let m, last = null;
  while ((m = re.exec(t)) !== null) last = m;
  if (!last) {
    const alt = /chẩn\s*đoán\s*:/ig;
    while ((m = alt.exec(t)) !== null) last = m;
  }
  if (last) {
    return stripDoctorNames(t.slice(last.index + last[0].length));
  }

  const icdRegex = /\b([A-TV-Z][0-9]{2}(?:\.[0-9]{1,2})?)\b/g;
  let match;
  while ((match = icdRegex.exec(t)) !== null) {
    const code = match[1].toUpperCase();
    const baseCode = code.split(".")[0];
    if (COMMON_ICD10_CODES.has(code) || COMMON_ICD10_CODES.has(baseCode)) {
      return stripDoctorNames(t.slice(match.index).replace(/^[,;\s-]+/, ""));
    }
  }

  const anyIcd = /\b([A-TV-Z][0-9]{2}(?:\.[0-9]{1,2})?)\b/.exec(t);
  if (anyIcd) {
    return stripDoctorNames(t.slice(anyIcd.index).replace(/^[,;\s-]+/, ""));
  }
  return "";
}

function extractExamination(rawText) {
  const raw = String(rawText || "").replace(/\r\n?/g, "\n");
  if (!raw.trim()) return "";

  // Tách đoạn từ sau "Khám:" / "Thăm khám:" đến trước "Tiền sử:" / "ts:" / "Chẩn đoán:" / mã ICD-10
  const mStart = /(?:thăm\s*khám|khám)\s*:/i.exec(raw);
  let seg = "";
  if (mStart) {
    seg = raw.slice(mStart.index + mStart[0].length);
  } else {
    const afterNv = /nhập\s*viện\b/ig;
    let x, lastEnd = -1;
    while ((x = afterNv.exec(raw)) !== null) lastEnd = x.index + x[0].length;
    seg = lastEnd >= 0 ? raw.slice(lastEnd) : raw;
  }

  const mStop = /(?:\btiền\s*sử\s*:|\btiền\s*sử\b|\bts\s*:|-\s*chẩn\s*đoán\s*:|\bchẩn\s*đoán\s*:|\b[A-TV-Z][0-9]{2}(?:\.[0-9]{1,2})?\s*[-–—:])/i.exec(seg);
  if (mStop) seg = seg.slice(0, mStop.index);

  // Nếu có nhiều dòng sẵn, gộp các dòng bị ngắt giữa câu
  const rawLines = seg.split("\n").map(l => oneLine(l)).filter(Boolean);
  const merged = [];
  for (const ln of rawLines) {
    const cleanLn = ln.replace(/^[\s•\-]+/, "").trim();
    if (!cleanLn) continue;
    if (merged.length > 0 && /^[a-zàáạảãâầấậẩẫăằắặẳẵéèẻẽẹêềếệểễíìỉĩịóòỏõọôồốộổỗơờớợởỡúùủũụưừứựửữýỳỷỹỵđ]/.test(cleanLn)) {
      merged[merged.length - 1] = oneLine(merged[merged.length - 1] + " " + cleanLn);
    } else {
      merged.push(cleanLn);
    }
  }

  // Nếu nằm trên 1 dòng dài (như khi dán trực tiếp từ EMR), tách xuống hàng theo các cụm thăm khám
  const splitPhraseRegex = /\s+(?=(?:Bệnh\s+tỉnh|Da\s+niêm|Chi\s+ấm|Chóng\s+mặt|Đi\s+đứng|Tê\s+bì|Đau\s+thượng|Buồn\s+nôn|Nôn\s+ói|Tiêu\s+lỏng|Uống\s+nước|Tiểu\s+nhiều|Tiểu\s+ít|Sốt|Ho\s|Khó\s+thở|Tim\s+đều|Tim\s+không|Phổi\s+trong|Phổi\s+không|Phổi\s+ran|Bụng\s+mềm|Bụng\s+chướng|Bụng\s+ấn|Ấn\s+đau|Cổ\s+mềm|Họng\s+đỏ|Hạch\s+ngoại|Tuyến\s+giáp|Thần\s+kinh|Phù\b))/g;

  const finalItems = [];
  for (const item of merged) {
    const parts = item.split(splitPhraseRegex)
      .map(p => oneLine(p.replace(/^[\s,.;\-]+/, "")))
      .filter(Boolean);
    for (const p of parts) finalItems.push(p);
  }
  return finalItems.map(item => "- " + item).join("\n");
}

function extractImaging(text) {
  const t = oneLine(text);
  if (!t) return "";
  // Quét từ "Xét nghiệm:" (hoặc "Chẩn đoán hình ảnh:" / "Cận lâm sàng:") cho tới trước "Pha thuốc:" / "Thuốc/dịch truyền:"
  const mStart = /xét\s*nghiệm\s*:|chẩn\s*đoán\s*hình\s*ảnh\s*:|cận\s*lâm\s*sàng\s*:|chỉ\s*định\s*:/i.exec(t);
  let part = mStart ? t.slice(mStart.index) : t;
  const end = /pha\s*thuốc\s*:|thuốc\s*\/?\s*dịch\s*truyền\s*:/i.exec(part);
  if (end) part = part.slice(0, end.index);
  const nPart = norm(part);
  return [...new Set(
    (libraries?.imaging || [])
      .filter(x => termsOf(x, "imaging").some(k => {
        const nk = norm(k);
        return nk && nPart.includes(nk);
      }))
      .map(x => x.name)
  )].join("; ");
}

function extractTreatment(text) {
  const t = oneLine(text);
  const m = /pha\s*thuốc\s*:|thuốc\s*\/?\s*dịch\s*truyền\s*:/i.exec(t);
  const s = m ? t.slice(m.index + m[0].length) : t;
  const nPart = norm(s);
  const found = [];

  for (const item of (libraries?.medications || [])) {
    const rawTerms = [item.original, ...(item.aliases || [])]
      .flatMap(v => String(v || "").split(/[;,]/))
      .map(x => norm(x))
      .filter(Boolean);
    const hasMatch = rawTerms.some(k => nPart.includes(k));
    const outGroup = oneLine(item.output);
    if (hasMatch && outGroup && !found.includes(outGroup)) {
      found.push(outGroup);
    }
  }

  const symptomTx = "Điều trị triệu chứng";
  const withoutTx = found.filter(x => norm(x) !== norm(symptomTx));
  withoutTx.push(symptomTx);
  return withoutTx.join("; ");
}

function clearAll() {
  ["ocrPatient", "ocrCombined", "ocrProgress", "ocrOrders", ...outputIds].forEach(id => {
    const el = $(id);
    if (el) el.value = "";
  });
  const badge = $("splitStatus");
  if (badge) badge.textContent = 'Tự tách tại "Xét nghiệm:"';
  autoSizeResultFields();
  $("ocrCombined")?.focus();
}

function showCopyFallbackBox(text) {
  let box = document.getElementById("copyFallbackModal");
  if (!box) {
    box = document.createElement("div");
    box.id = "copyFallbackModal";
    box.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;";
    box.innerHTML = `<div style="width:min(680px,96vw);background:#0f172a;border:1px solid rgba(255,255,255,.22);border-radius:14px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,.5);color:#f8fafc;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <strong style="font-size:14px;">Nhấn Ctrl+C để sao chép nhanh</strong>
        <button type="button" id="copyFallbackClose" style="border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.1);color:#fff;border-radius:8px;padding:4px 10px;cursor:pointer;font-weight:700;">Đóng</button>
      </div>
      <textarea id="copyFallbackArea" rows="10" readonly style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,.22);background:#020617;color:#f8fafc;padding:10px;font:13.5px/1.5 ui-monospace,Consolas,monospace;"></textarea>
    </div>`;
    document.body.appendChild(box);
    box.addEventListener("click", e => { if (e.target === box) box.style.display = "none"; });
    box.querySelector("#copyFallbackClose").addEventListener("click", () => { box.style.display = "none"; });
  }
  const ta = box.querySelector("#copyFallbackArea");
  ta.value = text;
  box.style.display = "flex";
  setTimeout(() => { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); }, 20);
}

function legacyCopyText(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0;pointer-events:none;";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

async function copyText(text) {
  const content = String(text ?? "");
  if (!content.trim()) {
    toast("Chưa có nội dung để sao chép.");
    return;
  }
  // 1. Thử Clipboard API trước (nếu được trình duyệt cho phép)
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(content);
      toast("Đã sao chép.");
      return;
    }
  } catch (_) {}
  // 2. Fallback bằng execCommand('copy') khi chạy trong file:// hoặc iframe srcdoc
  if (legacyCopyText(content)) {
    toast("Đã sao chép.");
    return;
  }
  // 3. Fallback cuối: mở hộp đã chọn sẵn toàn bộ văn bản để nhấn Ctrl+C
  showCopyFallbackBox(content);
  toast("Đã chọn sẵn toàn bộ nội dung — nhấn Ctrl+C.");
}

function copyAll() {
  const text = outputIds.map((id, i) => {
    return i === 3 ? $(id).value.trim() : oneLine($(id).value);
  }).join("\n");
  copyText(text);
}

function autoSizeResultFields() {
  outputIds.forEach(id => {
    const field = $(id);
    if (!field) return;
    field.style.height = "auto";
    field.style.height = Math.max(72, field.scrollHeight + 2) + "px";
  });
}

function analyze(showToast = false) {
  const rawP = $("ocrPatient").value;
  const rawD = $("ocrProgress").value;
  const rawO = $("ocrOrders").value;

  const p = oneLine(rawP);
  const d = String(rawD || "");
  const o = oneLine(rawO);

  const vals = [
    extractTreatment(o),   // 1. Hướng điều trị
    extractDiagnosis(d),   // 2. Chẩn đoán
    extractPatient(p),     // 3. Bệnh nhân
    extractExamination(d), // 4. Tóm tắt khám
    extractImaging(o),     // 5. Xét nghiệm / CĐHA
    extractVitals(d),      // 6. Sinh hiệu
    extractHistory(d),     // 7. Tiền sử
    extractLDVV(d)         // 8. LDVV
  ];
  vals.forEach((v, i) => {
    $(outputIds[i]).value = i === 3 ? v : stripDoctorNames(v);
  });
  requestAnimationFrame(autoSizeResultFields);
  if (showToast) toast("Đã phân tích 8 thông tin.");
}

let autoAnalyzeTimer = null;
function scheduleAutoAnalyze() {
  clearTimeout(autoAnalyzeTimer);
  autoAnalyzeTimer = setTimeout(() => analyze(false), 100);
}

/* ================= THƯ VIỆN CHUẨN HÓA NHANH ================= */
function uid() {
  return "lib-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function libraryDefaults() {
  return {
    version: 4,
    imaging: [
      { id: uid(), name: "Điện tim", aliases: ["điện tim", "điện tâm đồ", "điện tim thường"], abbreviations: ["ECG", "EKG"], notes: "" },
      { id: uid(), name: "X-quang ngực", aliases: ["x quang ngực", "xq ngực"], abbreviations: ["XQ ngực"], notes: "" },
      { id: uid(), name: "Siêu âm bụng", aliases: ["siêu âm ổ bụng"], abbreviations: ["SA bụng"], notes: "" }
    ],
    medications: [
      { id: uid(), original: "Ceftriaxon; Cefotaxim; Amoxicillin; Ciprofloxacin; Azithromycin; Levofloxacin", aliases: ["ceftriaxone", "cefotaxime", "amoxicilin", "ciprofloxacin", "azithromycin", "levofloxacin", "kháng sinh"], output: "Kháng sinh", rule: "Có >= 1 kháng sinh -> xuất Kháng sinh", notes: "" },
      { id: uid(), original: "Pantoprazol; Omeprazol; Esomeprazol; Rabeprazol; Lansoprazol", aliases: ["pantoprazole", "omeprazole", "esomeprazole", "vintolox", "ppi"], output: "PPI", rule: "Có >= 1 thuốc PPI -> xuất PPI", notes: "" },
      { id: uid(), original: "Atorvastatin; Rosuvastatin; Simvastatin", aliases: ["atorvastatin", "rosuvastatin", "simvastatin", "statin"], output: "Statin", rule: "Có >= 1 thuốc Statin -> xuất Statin", notes: "" },
      { id: uid(), original: "Natri clorid 0,9%; Glucose 5%; Ringer lactate", aliases: ["natri clorid", "sodium chloride injection", "nacl 0,9%", "dịch truyền"], output: "Dịch truyền", rule: "Có >= 1 dịch truyền -> xuất Dịch truyền", notes: "" }
    ]
  };
}

function dbOpen() {
  return new Promise((resolve, reject) => {
    if (!indexedDB) return reject(Error("IndexedDB không khả dụng"));
    const r = indexedDB.open("ToDieuTriLibraryDB", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("data");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function persistLibraries() {
  localStorage.setItem("ttd_library_v4", JSON.stringify(libraries));
  try {
    const db = await dbOpen();
    await new Promise((res, rej) => {
      const tx = db.transaction("data", "readwrite");
      tx.objectStore("data").put(libraries, "libraries");
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch (e) {
    console.warn("Dùng localStorage dự phòng", e);
  }
}

async function initializeLibraries() {
  let d = null;
  try {
    const db = await dbOpen();
    d = await new Promise((res, rej) => {
      const r = db.transaction("data").objectStore("data").get("libraries");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    db.close();
  } catch (e) {}
  if (!d) {
    try { d = JSON.parse(localStorage.getItem("ttd_library_v4") || "null"); } catch (e) {}
  }
  if (!d) d = libraryDefaults();
  for (const g of LIB_GROUPS) {
    if (!Array.isArray(d[g])) d[g] = [];
  }
  libraries = d;
  renderLibraryManager();
}

const groupTitle = g => ({ imaging: "Xét nghiệm / CĐHA", medications: "thuốc" }[g]);

function termsOf(x, g) {
  return g === "imaging"
    ? [x.name, ...(x.aliases || []), ...(x.abbreviations || [])]
    : [x.original, ...(x.aliases || []), x.output];
}

function updateTabCounts() {
  if (!libraries) return;
  for (const g of LIB_GROUPS) {
    const el = $("count-" + g);
    if (el) el.textContent = libraries[g].length;
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function qInput(id, label, placeholder) {
  return `<label class="q-field"><span>${label}</span><input id="${id}" placeholder="${placeholder}"></label>`;
}

function renderEditorFields() {
  const g = $("libraryGroup").value;
  let fields = "";
  if (g === "imaging") {
    fields = qInput("fName", "Tên Xét nghiệm / CĐHA chuẩn hóa *", "VD: Điện tim / CTM / Điện giải đồ")
      + qInput("fAliases", "Từ khóa nhận diện (dấu ;)", "VD: điện tâm đồ; điện tim thường")
      + qInput("fAbbr", "Viết tắt (dấu ;)", "VD: ECG; EKG; CTM");
  } else if (g === "medications") {
    fields = qInput("fOutput", "Nhóm điều trị xuất ra *", "VD: Kháng sinh / PPI / Statin")
      + qInput("fName", "Danh sách thuốc thuộc nhóm (dấu ;)", "VD: Ceftriaxon; Cefotaxim; Amoxicillin")
      + qInput("fAliases", "Tên gọi khác / biệt dược (dấu ;)", "VD: ceftriaxone; cefotaxime");
  }
  $("libraryFields").innerHTML = fields;
  $("libraryFields").querySelectorAll("input").forEach(inp => {
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveLibraryItem();
      }
    });
  });
}

function renderLibraryManager() {
  if (!libraries) return;
  updateTabCounts();
  const g = $("libraryGroup").value;
  const q = norm($("librarySearch").value || "");
  const items = libraries[g].filter(x => !q || norm(JSON.stringify(x)).includes(q));

  if (!items.length) {
    $("libraryItems").innerHTML = '<p class="lib-empty">Chưa có mục nào khớp từ khóa. Nhập phía trên và nhấn <b>Enter</b> để thêm nhanh.</p>';
  } else {
    const isMed = g === "medications";
    const col1Header = g === "imaging" ? "Tên XN / CĐHA" : "Nhóm điều trị (Đầu ra)";
    const col2Header = isMed ? "Danh sách thuốc thuộc nhóm" : "Từ khóa / Đồng nghĩa / Viết tắt";
    const col3Header = isMed ? "Tên gọi khác / Biệt dược" : "";

    const rows = items.map(x => {
      const mainVal = isMed ? x.output : x.name;
      const col2Val = isMed ? (x.original || "") : termsOf(x, g).slice(1).filter(Boolean).join("; ");
      const aliasesStr = (x.aliases || []).join("; ");
      const orderIndex = libraries[g].findIndex(a => a.id === x.id);
      return `<tr>
        <td class="lib-main-term">${isMed ? `<span class="lib-out-pill">${escapeHtml(mainVal)}</span>` : escapeHtml(mainVal)}</td>
        <td><span class="lib-sub-terms">${escapeHtml(col2Val || "—")}</span></td>
        ${isMed ? `<td class="lib-sub-terms">${escapeHtml(aliasesStr || "—")}</td>` : ""}
        <td class="lib-row-actions">
          ${isMed ? `<button type="button" class="text-btn" data-move-up="${x.id}" ${orderIndex === 0 ? "disabled" : ""} title="Ưu tiên hiển thị trước">↑</button>
          <button type="button" class="text-btn" data-move-down="${x.id}" ${orderIndex === libraries[g].length - 1 ? "disabled" : ""} title="Ưu tiên hiển thị sau">↓</button>` : ""}
          <button type="button" class="text-btn" data-edit="${x.id}">Sửa</button>
          <button type="button" class="text-btn danger" data-delete="${x.id}">Xóa</button>
        </td>
      </tr>`;
    }).join("");

    $("libraryItems").innerHTML = `<table class="lib-table">
      <thead><tr>
        <th>${col1Header}</th>
        <th>${col2Header}</th>
        ${isMed ? `<th>${col3Header}</th>` : ""}
        <th style="text-align:right">Thao tác</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  $("libraryItems").querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editLibraryItem(b.dataset.edit));
  $("libraryItems").querySelectorAll("[data-delete]").forEach(b => b.onclick = () => deleteLibraryItem(b.dataset.delete));
  $("libraryItems").querySelectorAll("[data-move-up]").forEach(b => b.onclick = () => moveMedicationPriority(b.dataset.moveUp, -1));
  $("libraryItems").querySelectorAll("[data-move-down]").forEach(b => b.onclick = () => moveMedicationPriority(b.dataset.moveDown, 1));
}

function moveMedicationPriority(id, direction) {
  const list = libraries?.medications || [];
  const index = list.findIndex(item => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  persistLibraries();
  renderLibraryManager();
  scheduleAutoAnalyze();
  toast("Đã cập nhật thứ tự ưu tiên nhóm điều trị.");
}

function splitList(v) {
  return String(v || "").split(";").map(x => x.trim()).filter(Boolean);
}

function selectLibraryGroup(g) {
  $("libraryGroup").value = g;
  document.querySelectorAll(".lib-tab").forEach(btn => btn.classList.toggle("active", btn.dataset.group === g));
  resetLibraryEditor();
  renderLibraryManager();
}

function editLibraryItem(id) {
  const g = $("libraryGroup").value, x = libraries[g].find(a => a.id === id);
  if (!x) return;
  $("libraryEditId").value = id;
  $("libraryEditorTitle").textContent = "✏️ Đang sửa mục thư viện";
  $("libraryCancelEdit").classList.remove("hidden");
  $("fName").value = g === "medications" ? x.original : x.name;
  $("fAliases").value = (x.aliases || []).join("; ");
  if ($("fAbbr")) $("fAbbr").value = (x.abbreviations || []).join("; ");
  if ($("fOutput")) $("fOutput").value = x.output || "";
  if (g === "medications" && $("fOutput")) $("fOutput").focus();
  else $("fName").focus();
}

function resetLibraryEditor() {
  $("libraryEditId").value = "";
  $("libraryEditorTitle").textContent = "+ Thêm nhanh vào thư viện";
  $("libraryCancelEdit").classList.add("hidden");
  renderEditorFields();
}

function saveLibraryItem() {
  const g = $("libraryGroup").value, id = $("libraryEditId").value;
  let name = $("fName").value.trim();
  if (g === "medications") {
    const outVal = $("fOutput").value.trim();
    if (!outVal) { toast("Vui lòng nhập nhóm điều trị xuất ra (VD: Kháng sinh, PPI, Statin)."); $("fOutput").focus(); return; }
    if (!name) name = outVal;
  } else if (!name) {
    toast("Vui lòng nhập nội dung cần lưu."); $("fName").focus(); return;
  }

  const aliases = splitList($("fAliases").value);
  const existing = id ? libraries[g].find(a => a.id === id) : null;
  let x = { id: id || uid(), aliases, notes: existing?.notes || "" };

  if (g === "imaging") Object.assign(x, { name, abbreviations: splitList($("fAbbr").value) });
  if (g === "medications") {
    Object.assign(x, { original: name, output: $("fOutput").value.trim(), rule: existing?.rule || "Chuẩn hóa nhóm điều trị" });
  }

  const dup = libraries[g].find(a => a.id !== id && termsOf(a, g).some(t => termsOf(x, g).some(u => norm(t) === norm(u))));
  if (dup && !confirm("Đã có mục tương đương: " + (dup.name || dup.text || dup.original || dup.output) + ". Vẫn lưu?")) return;

  if (id) libraries[g] = libraries[g].map(a => a.id === id ? x : a);
  else libraries[g].push(x);

  persistLibraries();
  resetLibraryEditor();
  scheduleAutoAnalyze();
  renderLibraryManager();
  toast(id ? "Đã cập nhật thư viện." : "Đã lưu vào thư viện.");
  if (g === "medications" && $("fOutput")) $("fOutput").focus();
  else if ($("fName")) $("fName").focus();
}

function deleteLibraryItem(id) {
  const g = $("libraryGroup").value, x = libraries[g].find(a => a.id === id);
  if (!x) return;
  libraries[g] = libraries[g].filter(a => a.id !== id);
  persistLibraries();
  scheduleAutoAnalyze();
  renderLibraryManager();
  toast("Đã xóa: " + (x.name || x.text || x.original || x.output));
}

function libraryData() {
  return { format: "to-dieu-tri-libraries", version: 4, exportedAt: new Date().toISOString(), libraries };
}
function downloadJson(data, name) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportLibraries() { downloadJson(libraryData(), "thu-vien-to-dieu-tri-v4.json"); toast("Đã xuất toàn bộ thư viện JSON."); }
function exportCurrentGroup() {
  const g = $("libraryGroup").value;
  downloadJson({ format: "to-dieu-tri-libraries", version: 4, group: g, data: libraries[g] }, "thu-vien-" + g + "-v4.json");
  toast("Đã xuất nhóm " + groupTitle(g) + ".");
}

async function importLibraries(file) {
  try {
    const raw = JSON.parse(await file.text());
    let d = raw.libraries || raw;
    if (raw.group && Array.isArray(raw.data)) {
      if (!LIB_GROUPS.includes(raw.group)) throw Error("Tên nhóm thư viện không hợp lệ.");
      d = { ...libraries, [raw.group]: raw.data };
    }
    for (const g of LIB_GROUPS) {
      if (!Array.isArray(d[g])) d[g] = libraries[g] || [];
    }
    const mode = prompt("Gõ G để gộp (giữ dữ liệu cũ), hoặc T để thay thế toàn bộ. Nhấn Hủy để dừng.", "G");
    if (!mode) return;
    const replace = mode.toUpperCase() === "T";
    if (!replace && mode.toUpperCase() !== "G") throw Error("Lựa chọn không hợp lệ.");
    let added = 0, skipped = 0, updated = 0;
    for (const g of LIB_GROUPS) {
      if (replace) { libraries[g] = d[g].map(x => ({ ...x, id: x.id || uid() })); added += libraries[g].length; continue; }
      for (const item of d[g]) {
        const dupe = libraries[g].find(x => termsOf(x, g).some(a => termsOf(item, g).some(b => norm(a) === norm(b))));
        if (dupe) {
          if (confirm("Mục trùng trong " + groupTitle(g) + ": " + (item.name || item.text || item.original || item.output) + ". Cập nhật?")) {
            Object.assign(dupe, item, { id: dupe.id }); updated++;
          } else skipped++;
        } else {
          libraries[g].push({ ...item, id: item.id || uid() }); added++;
        }
      }
    }
    await persistLibraries();
    renderLibraryManager();
    scheduleAutoAnalyze();
    toast(`Nhập xong: thêm ${added}, cập nhật ${updated}, bỏ qua ${skipped}.`);
  } catch (e) {
    toast("Không thể nhập: " + e.message);
  }
}

/* EVENT LISTENERS */
outputIds.forEach(id => $(id).addEventListener("input", autoSizeResultFields));
window.addEventListener("resize", autoSizeResultFields);

$("ocrCombined").addEventListener("input", () => {
  applyCombinedSplit();
  scheduleAutoAnalyze();
});
$("ocrCombined").addEventListener("paste", () => {
  setTimeout(() => {
    applyCombinedSplit();
    analyze(false);
  }, 0);
});
$("ocrPatient").addEventListener("input", scheduleAutoAnalyze);
$("ocrPatient").addEventListener("paste", () => setTimeout(() => analyze(false), 0));
$("ocrProgress").addEventListener("input", scheduleAutoAnalyze);
$("ocrOrders").addEventListener("input", scheduleAutoAnalyze);

$("parseBtn").addEventListener("click", () => {
  if ($("ocrCombined").value.trim() && !$("ocrProgress").value.trim() && !$("ocrOrders").value.trim()) {
    applyCombinedSplit();
  }
  analyze(true);
});
$("clearAll").addEventListener("click", clearAll);
$("copyAll").addEventListener("click", copyAll);
$("copyAllTop").addEventListener("click", copyAll);
window.addEventListener("keydown", e => {
  if (e.key === "F9") { e.preventDefault(); copyAll(); }
});
document.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", () => copyText($(b.dataset.copy).value)));

document.querySelectorAll(".lib-tab").forEach(btn => btn.addEventListener("click", () => selectLibraryGroup(btn.dataset.group)));
$("librarySearch").addEventListener("input", renderLibraryManager);
$("librarySaveItem").addEventListener("click", saveLibraryItem);
$("libraryCancelEdit").addEventListener("click", resetLibraryEditor);
$("exportLibraries").addEventListener("click", exportLibraries);
$("exportGroup").addEventListener("click", exportCurrentGroup);
$("importLibrariesBtn").addEventListener("click", () => $("importLibrariesFile").click());
$("importLibrariesFile").addEventListener("change", e => { if (e.target.files[0]) importLibraries(e.target.files[0]); e.target.value = ""; });

libraries = libraryDefaults();
resetLibraryEditor();
initializeLibraries().catch(e => {
  console.error(e);
  libraries = libraryDefaults();
  renderLibraryManager();
  toast("Đang dùng thư viện mặc định.");
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(() => {});
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); window.deferredPrompt = e; $("installBtn").classList.remove("hidden"); });
$("installBtn").addEventListener("click", async () => { if (window.deferredPrompt) { window.deferredPrompt.prompt(); window.deferredPrompt = null; } });
})();
