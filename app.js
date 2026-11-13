// PLAZMA Blockly IDE - app logic
// Layout: index.html (page + styles), app.js (this file),
//         firmware/*.py (code sent to the board), lang/*.json (UI text)

// =====================================================================
// 0. CONFIG & PRACTICAL CLASSROOM SCHEDULE PRESETS
// =====================================================================
const PORT_PINS = { RED: 4, YELLOW: 16, GREEN: 2, WHITE: 6, BLUE: 8, BLACK: 47, ORANGE: 14, PURPLE: 12 };
const PINS = { led: 1, sw1: 14, pir: 12, ldr: 15, motor1: [38, 39], motor2: [40, 41] };
const SCHEDULE_SECS = [5, 60, 300, 600, 1800, 3600, 10800, 21600, 43200, 86400];
const SCHEDULE_PRESETS = [
  { sec: 5,     logs: 12 },  // 1 min total (Quick classroom test)
  { sec: 60,    logs: 45 },  // 45 min total (1 full school class period)
  { sec: 300,   logs: 36 },  // 3 hours total (Morning/afternoon lab)
  { sec: 600,   logs: 72 },  // 12 hours total (Daytime sunlight tracking)
  { sec: 1800,  logs: 48 },  // 24 hours total (1-day weather cycle)
  { sec: 3600,  logs: 72 },  // 3 days total (Weekend monitoring)
  { sec: 10800, logs: 56 },  // 7 days total (1-week observation)
  { sec: 21600, logs: 56 },  // 14 days total (2-week tracking)
  { sec: 43200, logs: 60 },  // 30 days total (1-month day/night)
  { sec: 86400, logs: 30 }   // 30 days total (1-month daily check-in)
];
const BLOCKLY_VER = '11.2.1';

// =====================================================================
// 1. i18n CORE: all words live in lang/ja.json and lang/en.json
// =====================================================================
const I18N = {};
let lang = 'ja';
try { lang = localStorage.getItem('plazmaLang') || 'ja'; } catch (e) {}
if (lang !== 'ja' && lang !== 'en') lang = 'ja';

const warnedKeys = new Set();
function t(key, params) {
  let s = I18N[lang] && I18N[lang][key];
  if (s === undefined) {
    if (!warnedKeys.has(lang + key)) { console.warn(`[i18n] missing key "${key}" in ${lang}.json`); warnedKeys.add(lang + key); }
    s = key;
  }
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? params[k] : m));
  return s;
}

async function loadLanguage(l) {
  if (I18N[l]) return;
  const res = await fetch(`lang/${l}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`lang/${l}.json: HTTP ${res.status}`);
  I18N[l] = await res.json();
}

function loadBlocklyMsg(l) {
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = `https://unpkg.com/blockly@${BLOCKLY_VER}/msg/${l}.js`;
    s.onload = resolve;
    s.onerror = resolve;
    document.head.appendChild(s);
  });
}

function showFatal(err) {
  const el = document.getElementById('fatal');
  el.style.display = 'block';
  el.textContent = 'ファイルを読み込めません / Could not load app files (lang/*.json, firmware/*.py).\n' +
    'index.html を直接開かず、フォルダをサーバーで開いてください / Serve this folder over http:\n' +
    '  python3 -m http.server 8000   →   http://localhost:8000\n' + String(err);
}

function applyStaticText() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.title = t('app.title');
  document.documentElement.lang = lang;
  renderStatus();
}

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtDuration(sec) {
  const r = (x) => Math.round(x * 10) / 10;
  if (sec < 60) return t('time.sec', { n: r(sec) });
  if (sec < 3600) return t('time.min', { n: r(sec / 60) });
  if (sec < 86400) return t('time.hour', { n: r(sec / 3600) });
  return t('time.day', { n: r(sec / 86400) });
}

// =====================================================================
// 2. MODALS (tutorial, schedule, MAC, domains)
// =====================================================================
function closeAllModals() { document.querySelectorAll('.modal-overlay').forEach(m => { m.style.display = 'none'; }); }

function openTutorial(tab) {
  document.getElementById('tutorialModal').style.display = 'flex';
  ['sheets', 'ble', 'servo', 'car'].forEach(name => {
    const el = document.getElementById('tab' + name.charAt(0).toUpperCase() + name.slice(1));
    if (el) el.className = (name === tab) ? 'active' : '';
  });
  document.getElementById('tutorialContent').innerHTML = t('tut.' + tab);
}

function openScheduleModal() {
  document.getElementById('scheduleTableBody').innerHTML = SCHEDULE_PRESETS.map(p => `
    <tr>
      <td><b>${esc(t(`sched.${p.sec}.int`))}</b></td>
      <td style="color:#2563eb;font-weight:bold;">⏱️ ${esc(fmtDuration(p.sec * p.logs))} (${p.logs})</td>
      <td>${esc(t(`sched.${p.sec}.use`))}</td>
      <td><button onclick="applyScheduleToBlock(${p.sec}, ${p.logs})">${esc(t('sched.select'))}</button></td>
    </tr>`).join('');
  document.getElementById('scheduleModal').style.display = 'flex';
}

function applyScheduleToBlock(sec, logs = 24) {
  if (!workspace) return;
  let target = workspace.getBlocksByType('edushield_sheets_log', false)[0];
  if (!target) {
    target = workspace.newBlock('edushield_sheets_log');
    target.initSvg();
    target.render();
    target.moveBy(30, 30);
  }
  const customConn = target.getInput('CUSTOM_TIMING').connection;
  if (customConn && customConn.isConnected()) customConn.disconnect();
  target.setFieldValue(String(sec), 'PERIOD');
  target.setFieldValue(logs, 'MAX_LOGS');
  refreshAllHints();
  refreshCode();
  document.getElementById('scheduleModal').style.display = 'none';
}

// ---- Domain admin ----
const DEFAULT_DOMAINS = [
  { domain: 'open.ed.jp', orgKey: 'admin.org.giga' },
  { domain: 'ginoza.ed.jp', orgKey: 'admin.org.ginoza' }
];
let allowedDomains;
try { allowedDomains = JSON.parse(localStorage.getItem('plazmaDomains')) || DEFAULT_DOMAINS; } catch (e) { allowedDomains = DEFAULT_DOMAINS; }

function renderDomains() {
  document.getElementById('domainTableBody').innerHTML = allowedDomains.map((d, i) => {
    const org = d.org !== undefined ? d.org : t(d.orgKey);
    return `<tr><td><code>@${esc(d.domain)}</code></td><td>${esc(org)}</td><td style="color:#16a34a;font-weight:bold;">${esc(t('admin.statusOn'))}</td><td><button class="stop" onclick="removeDomain(${i})">${esc(t('admin.delete'))}</button></td></tr>`;
  }).join('');
  try { localStorage.setItem('plazmaDomains', JSON.stringify(allowedDomains)); } catch (e) {}
}
function removeDomain(i) { allowedDomains.splice(i, 1); renderDomains(); }
function openAdminModal() { renderDomains(); document.getElementById('adminModal').style.display = 'flex'; }
function addAllowedDomain() {
  const dom = document.getElementById('newDomainInput').value.trim().replace(/^@/, '');
  if (!dom) return;
  allowedDomains.push({ domain: dom, org: document.getElementById('newOrgInput').value.trim() || t('admin.defaultSchool') });
  renderDomains();
}
function simulateGoogleSso() {
  const email = document.getElementById('ssoEmailInput').value.trim();
  const matched = allowedDomains.find(d => d.domain.toLowerCase() === (email.split('@')[1] || '').toLowerCase());
  const st = document.getElementById('ssoStatus');
  st.style.color = matched ? '#16a34a' : '#dc2626';
  if (matched) {
    const org = matched.org !== undefined ? matched.org : t(matched.orgKey);
    st.textContent = t('admin.ssoOk', { org });
    document.getElementById('userBadge').textContent = `👤 ${email}`;
  } else {
    st.textContent = t('admin.ssoNo');
  }
}

// ---- MAC scanner ----
let macList;
try { macList = JSON.parse(localStorage.getItem('plazmaMacList')) || []; } catch (e) { macList = []; }
function renderMacTable() {
  const tb = document.getElementById('macTableBody');
  tb.innerHTML = macList.length
    ? macList.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.label)}</td><td><code>${esc(m.wifiMac)}</code></td><td><code>${esc(m.bleMac)}</code></td><td>${esc(m.time)}</td></tr>`).join('')
    : `<tr><td colspan="5" style="text-align:center;">${esc(t('mac.empty'))}</td></tr>`;
}
function openMacModal() { renderMacTable(); document.getElementById('macModal').style.display = 'flex'; }
async function queryBoardMac() {
  const cmd = "\x03\x03\x05import network,ubinascii\nw=network.WLAN(network.STA_IF);w.active(True)\nprint('MAC_INFO|'+ubinascii.hexlify(w.config('mac'),':').decode().upper())\n\x04";
  await sendRawToBoard(cmd);
}
function recordMacAddress(wifiMac) {
  const p = wifiMac.split(':');
  const bleMac = [...p.slice(0, 5), ((parseInt(p[5], 16) + 2) & 0xFF).toString(16).padStart(2, '0').toUpperCase()].join(':');
  if (!macList.some(m => m.wifiMac === wifiMac)) {
    macList.push({ label: `Board-${macList.length + 1}`, wifiMac, bleMac, time: new Date().toLocaleTimeString() });
    try { localStorage.setItem('plazmaMacList', JSON.stringify(macList)); } catch (e) {}
  }
  renderMacTable();
}
function downloadMacCsv() {
  const rows = ["No,Label,WiFi_MAC,BLE_MAC,Time", ...macList.map((m, i) => `${i + 1},${m.label},${m.wifiMac},${m.bleMac},${m.time}`)];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: 'text/csv' })); a.download = 'BoE_MAC_List.csv'; a.click();
}

// =====================================================================
// 3. BLOCKS: structure lives here, words come from t()
// =====================================================================
const opts = (prefix, values) => values.map(v => [t(`${prefix}.${v}`), String(v)]);

function defineBlocks() {
  const ports = Object.keys(PORT_PINS).map(c => [t('port.' + c), c]);
  Blockly.common.defineBlocksWithJsonArray([
    {
      "type": "edushield_sheets_log",
      "message0": t('blk.sheets_log.m0'),
      "args0": [
        { "type": "field_input", "name": "URL", "text": "https://docs.google.com/forms/d/e/.../viewform?usp=pp_url&entry.111=1&entry.222=2" },
        { "type": "field_dropdown", "name": "PERIOD", "options": SCHEDULE_SECS.map(s => [t(`sched.${s}.int`), String(s)]) },
        { "type": "field_number", "name": "MAX_LOGS", "value": 45, "min": 1, "max": 100000, "precision": 1 },
        { "type": "field_label_serializable", "name": "MAX_HINT", "text": "" }
      ],
      "message1": t('blk.sheets_log.custom'),
      "args1": [
        { "type": "input_value", "name": "CUSTOM_TIMING", "check": "Timing" }
      ],
      "message2": t('blk.sheets_log.m1'),
      "args2": [
        { "type": "input_value", "name": "S1" },
        { "type": "input_value", "name": "S2" },
        { "type": "input_value", "name": "S3" }
      ],
      "previousStatement": null, "nextStatement": null, "colour": 140
    },
    {
      "type": "edushield_custom_time",
      "message0": t('blk.custom_time.m0'),
      "args0": [
        { "type": "field_number", "name": "INT_VAL", "value": 15, "min": 1, "precision": 1 },
        { "type": "field_dropdown", "name": "INT_UNIT", "options": opts('opt.tunit', [1, 60, 3600]) },
        { "type": "field_number", "name": "MAX_VAL", "value": 10, "min": 1, "precision": 1 },
        { "type": "field_dropdown", "name": "MAX_UNIT", "options": opts('opt.munit', ['COUNT', 60, 3600]) }
      ],
      "output": "Timing", "colour": 160
    },
    {
      "type": "edushield_servo_angle",
      "message0": t('blk.servo_angle.m0'),
      "args0": [{ "type": "field_dropdown", "name": "PORT", "options": ports }, { "type": "input_value", "name": "ANGLE", "check": "Number" }],
      "previousStatement": null, "nextStatement": null, "colour": 290
    },
    {
      "type": "edushield_servo_rot",
      "message0": t('blk.servo_rot.m0'),
      "args0": [
        { "type": "field_dropdown", "name": "PORT", "options": ports },
        { "type": "field_dropdown", "name": "DIR", "options": opts('opt.dir', [1, -1, 0]) },
        { "type": "input_value", "name": "SPEED", "check": "Number" }
      ],
      "previousStatement": null, "nextStatement": null, "colour": 290
    },
    {
      "type": "edushield_car_mode",
      "message0": t('blk.car_mode.m0'),
      "args0": [{ "type": "field_dropdown", "name": "ACTION", "options": opts('opt.car', ['FWD', 'BWD', 'LEFT', 'RIGHT', 'STOP']) }],
      "previousStatement": null, "nextStatement": null, "colour": 15
    },
    {
      "type": "edushield_dc_single",
      "message0": t('blk.dc_single.m0'),
      "args0": [
        { "type": "field_dropdown", "name": "MOTOR", "options": opts('opt.motor', ['M1', 'M2']) },
        { "type": "field_dropdown", "name": "DIR", "options": opts('opt.dcdir', ['FWD', 'REV', 'STOP']) }
      ],
      "previousStatement": null, "nextStatement": null, "colour": 15
    },
    {
      "type": "edushield_sensor_compare",
      "message0": t('blk.sensor_compare.m0'),
      "args0": [
        { "type": "field_dropdown", "name": "PORT", "options": ports },
        { "type": "field_dropdown", "name": "TYPE", "options": opts('opt.stype', ['DIST', 'TEMP', 'HUMID', 'LIGHT']) },
        { "type": "field_dropdown", "name": "OP", "options": [[">", ">"], ["<", "<"], ["=", "=="]] },
        { "type": "input_value", "name": "VAL", "check": "Number" },
        { "type": "field_dropdown", "name": "UNIT", "options": [["mm", "mm"], ["℃", "C"], ["%", "%"], [t('opt.unit.deg'), "deg"]] }
      ],
      "inputsInline": true, "output": "Boolean", "colour": 230
    },
    {
      "type": "edushield_sensor_read",
      "message0": t('blk.sensor_read.m0'),
      "args0": [
        { "type": "field_dropdown", "name": "PORT", "options": ports },
        { "type": "field_dropdown", "name": "TYPE", "options": opts('opt.sread', ['TEMP', 'HUMID', 'LIGHT', 'DIST']) }
      ],
      "output": "Number", "colour": 230
    },
    {
      "type": "edushield_ble_rc",
      "message0": t('blk.ble_rc.m0'),
      "args0": [
        { "type": "field_input", "name": "BLENAME", "text": "PLAZMA-RC" },
        { "type": "field_dropdown", "name": "PORT", "options": ports }
      ],
      "previousStatement": null, "nextStatement": null, "colour": 200
    },
    {
      "type": "edushield_ai_camera",
      "message0": t('blk.ai_cam.m0'),
      "args0": [
        { "type": "field_dropdown", "name": "PORT", "options": opts('opt.camport', ['BLUE', 'INTERNAL']) },
        { "type": "field_dropdown", "name": "TARGET", "options": opts('opt.camtarget', ['RED_COLOR', 'BLUE_COLOR', 'CIRCLE', 'SQUARE', 'FACE']) }
      ],
      "output": "Boolean", "colour": 260
    },
    {
      "type": "edushield_led",
      "message0": t('blk.led.m0'),
      "args0": [{ "type": "field_dropdown", "name": "STATE", "options": opts('opt.led', [1, 0]) }],
      "previousStatement": null, "nextStatement": null, "colour": 160
    },
    { "type": "edushield_button", "message0": t('blk.button.m0'), "output": "Boolean", "colour": 230 },
    { "type": "edushield_pir", "message0": t('blk.pir.m0'), "output": "Boolean", "colour": 230 },
    { "type": "edushield_light", "message0": t('blk.light.m0'), "output": "Number", "colour": 230 },
    {
      "type": "edushield_forever",
      "message0": t('blk.forever.m0'),
      "message1": "%1", "args1": [{ "type": "input_statement", "name": "DO" }],
      "previousStatement": null, "nextStatement": null, "colour": 120
    },
    {
      "type": "edushield_wait",
      "message0": t('blk.wait.m0'),
      "args0": [{ "type": "field_number", "name": "SEC", "value": 1, "min": 0, "precision": 0.1 }],
      "previousStatement": null, "nextStatement": null, "colour": 120
    }
  ]);
}

function buildToolbox() {
  return {
    kind: 'categoryToolbox',
    contents: [
      { kind: 'category', name: t('cat.sheets'), colour: '140', contents: [
        { kind: 'block', type: 'edushield_sheets_log' },
        { kind: 'block', type: 'edushield_custom_time' },
        { kind: 'block', type: 'edushield_sensor_read' },
        { kind: 'block', type: 'edushield_light' }
      ]},
      { kind: 'category', name: t('cat.servo'), colour: '290', contents: [
        { kind: 'block', type: 'edushield_servo_angle', inputs: { ANGLE: { shadow: { type: 'math_number', fields: { NUM: 90 } } } } },
        { kind: 'block', type: 'edushield_servo_rot', inputs: { SPEED: { shadow: { type: 'math_number', fields: { NUM: 50 } } } } }
      ]},
      { kind: 'category', name: t('cat.car'), colour: '15', contents: [
        { kind: 'block', type: 'edushield_car_mode' },
        { kind: 'block', type: 'edushield_dc_single' },
        { kind: 'block', type: 'edushield_led' }
      ]},
      { kind: 'category', name: t('cat.sensors'), colour: '230', contents: [
        { kind: 'block', type: 'edushield_sensor_compare', inputs: { VAL: { shadow: { type: 'math_number', fields: { NUM: 100 } } } } },
        { kind: 'block', type: 'edushield_sensor_read' },
        { kind: 'block', type: 'edushield_button' },
        { kind: 'block', type: 'edushield_pir' },
        { kind: 'block', type: 'edushield_light' }
      ]},
      { kind: 'category', name: t('cat.ble_ai'), colour: '200', contents: [
        { kind: 'block', type: 'edushield_ble_rc' },
        { kind: 'block', type: 'edushield_ai_camera' }
      ]},
      { kind: 'category', name: t('cat.logic'), colour: '120', contents: [
        { kind: 'block', type: 'edushield_forever' },
        { kind: 'block', type: 'edushield_wait' },
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
        { kind: 'block', type: 'logic_compare', inputs: { B: { shadow: { type: 'math_number', fields: { NUM: 25 } } } } },
        { kind: 'block', type: 'logic_operation' },
        { kind: 'block', type: 'logic_negate' },
        { kind: 'block', type: 'logic_boolean' },
        { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: { shadow: { type: 'math_number', fields: { NUM: 10 } } } } }
      ]},
      { kind: 'category', name: t('cat.math'), colour: '230', contents: [
        { kind: 'block', type: 'math_number', fields: { NUM: 25 } },
        { kind: 'block', type: 'math_arithmetic', inputs: { A: { shadow: { type: 'math_number', fields: { NUM: 1 } } }, B: { shadow: { type: 'math_number', fields: { NUM: 1 } } } } },
        { kind: 'block', type: 'math_random_int', inputs: { FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } }, TO: { shadow: { type: 'math_number', fields: { NUM: 100 } } } } }
      ]},
      { kind: 'category', name: t('cat.vars'), colour: '330', custom: 'VARIABLE' }
    ]
  };
}

function getTiming(b) {
  const c = b.getInputTargetBlock('CUSTOM_TIMING');
  if (c && c.type === 'edushield_custom_time') {
    const period = Math.max(1, (Number(c.getFieldValue('INT_VAL')) || 1) * Number(c.getFieldValue('INT_UNIT')));
    const maxVal = Number(c.getFieldValue('MAX_VAL')) || 1;
    const unit = c.getFieldValue('MAX_UNIT');
    const maxLogs = unit === 'COUNT' ? Math.floor(maxVal) : Math.floor(maxVal * Number(unit) / period);
    return { period, maxLogs: Math.max(1, maxLogs), custom: true };
  }
  return {
    period: Number(b.getFieldValue('PERIOD')) || 60,
    maxLogs: Math.max(1, Math.floor(Number(b.getFieldValue('MAX_LOGS')) || 45)),
    custom: false
  };
}

function refreshAllHints() {
  if (!workspace) return;
  workspace.getBlocksByType('edushield_sheets_log', false).forEach(b => {
    const { period, maxLogs, custom } = getTiming(b);
    const f = b.getField('MAX_HINT');
    if (f) f.setValue(t(custom ? 'hint.custom' : 'hint.total', { t: fmtDuration(period * maxLogs) }));
  });
}

// =====================================================================
// 4. PYTHON GENERATORS (language-independent)
// =====================================================================
const gen = python.pythonGenerator;
gen.forBlock['edushield_sheets_log'] = (b) => {
  const url = JSON.stringify(b.getFieldValue('URL'));
  const { period, maxLogs } = getTiming(b);
  const s1 = gen.valueToCode(b, 'S1', python.Order.NONE) || 'None';
  const s2 = gen.valueToCode(b, 'S2', python.Order.NONE) || 'None';
  const s3 = gen.valueToCode(b, 'S3', python.Order.NONE) || 'None';
  return `log_to_sheets(${url}, ${s1}, ${s2}, ${s3}, ${period}, ${maxLogs})\n`;
};
gen.forBlock['edushield_custom_time'] = () => ['', python.Order.ATOMIC];
gen.forBlock['edushield_servo_angle'] = (b) => `set_servo_angle("${b.getFieldValue('PORT')}", ${gen.valueToCode(b, 'ANGLE', python.Order.NONE) || '90'})\n`;
gen.forBlock['edushield_servo_rot'] = (b) => `set_servo_rot("${b.getFieldValue('PORT')}", ${b.getFieldValue('DIR')}, ${gen.valueToCode(b, 'SPEED', python.Order.NONE) || '50'})\n`;
gen.forBlock['edushield_car_mode'] = (b) => `car_drive("${b.getFieldValue('ACTION')}")\n`;
gen.forBlock['edushield_dc_single'] = (b) => `set_dc_motor("${b.getFieldValue('MOTOR')}", "${b.getFieldValue('DIR')}")\n`;
gen.forBlock['edushield_sensor_compare'] = (b) => [`(read_sensor("${b.getFieldValue('PORT')}", "${b.getFieldValue('TYPE')}") ${b.getFieldValue('OP')} ${gen.valueToCode(b, 'VAL', python.Order.NONE) || '0'})`, python.Order.RELATIONAL];
gen.forBlock['edushield_sensor_read'] = (b) => [`read_sensor("${b.getFieldValue('PORT')}", "${b.getFieldValue('TYPE')}")`, python.Order.FUNCTION_CALL];
gen.forBlock['edushield_ble_rc'] = (b) => `start_ble_rc("${b.getFieldValue('BLENAME')}", "${b.getFieldValue('PORT')}")\n`;
gen.forBlock['edushield_ai_camera'] = (b) => [`ai_camera_detect("${b.getFieldValue('PORT')}", "${b.getFieldValue('TARGET')}")`, python.Order.FUNCTION_CALL];
gen.forBlock['edushield_led'] = (b) => `LED.value(${b.getFieldValue('STATE')})\n`;
gen.forBlock['edushield_button'] = () => [`(SW1.value() == 0)`, python.Order.RELATIONAL];
gen.forBlock['edushield_pir'] = () => [`(PIR.value() == 1)`, python.Order.RELATIONAL];
gen.forBlock['edushield_light'] = () => [`LDR.read()`, python.Order.FUNCTION_CALL];
gen.forBlock['edushield_wait'] = (b) => `time.sleep(${b.getFieldValue('SEC')})\n`;
gen.forBlock['edushield_forever'] = (b) => `while True:\n${gen.statementToCode(b, 'DO') || (gen.INDENT + 'pass\n')}`;

// =====================================================================
// FIRMWARE FILES: real .py files in firmware/, fetched once at startup
// =====================================================================
const FIRMWARE = {};
async function loadFirmware() {
  for (const name of ['header', 'ble_boot']) {
    if (FIRMWARE[name]) continue;
    const res = await fetch(`firmware/${name}.py`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`firmware/${name}.py: HTTP ${res.status}`);
    FIRMWARE[name] = await res.text();
  }
}

// Replaces {{NAME}} placeholders in a firmware template; unknown names fail loudly
function fillTemplate(src, vars) {
  return src.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in vars)) throw new Error(`firmware template: unknown placeholder ${m}`);
    return vars[k];
  });
}

function buildHeader() {
  return fillTemplate(FIRMWARE.header, {
    PORTS: JSON.stringify(PORT_PINS),
    LED_PIN: PINS.led, SW1_PIN: PINS.sw1, PIR_PIN: PINS.pir, LDR_PIN: PINS.ldr,
    M1_A: PINS.motor1[0], M1_B: PINS.motor1[1],
    M2_A: PINS.motor2[0], M2_B: PINS.motor2[1]
  });
}

// =====================================================================
// 5. USB SERIAL + BLUETOOTH (BLE UART) + GOOGLE FORMS LOGGING
// =====================================================================
let workspace = null, currentCode = "", port, writer, reader, serialBuffer = "";
let bleDevice = null, bleTxChar = null, activeMode = "none";
const encoder = new TextEncoder();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_CHAR = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_TX_CHAR = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

function renderStatus() {
  const el = document.getElementById('connStatus');
  el.textContent = t('status.' + activeMode);
  el.style.background = { none: '#475569', usb: '#16a34a', ble: '#6366f1' }[activeMode];
}

function consoleSay(msg) {
  const el = document.getElementById('console');
  el.textContent += msg + "\n";
  el.scrollTop = el.scrollHeight;
}

function sendToGoogleFormsOrSheets(rawUrl, s1, s2, s3) {
  if (rawUrl.includes('docs.google.com/forms')) {
    const baseUrl = rawUrl.split('?')[0].replace(/\/viewform.*$/, '/formResponse');
    const entries = [...rawUrl.matchAll(/entry\.\d+/g)].map(m => m[0]);
    if (entries.length === 0) { consoleSay(t('form.noEntry')); return; }
    const vals = [s1, s2, s3];
    const params = new URLSearchParams();
    entries.forEach((k, i) => {
      if (vals[i] !== undefined && vals[i] !== 'None' && vals[i] !== '') params.append(k, vals[i]);
    });
    params.append('submit', 'Submit');
    fetch(`${baseUrl}?${params}`, { mode: 'no-cors' })
      .then(() => consoleSay(t('form.sent', { params: params.toString() })))
      .catch(err => consoleSay(t('form.failed', { e: err })));
  } else if (rawUrl.startsWith('http')) {
    fetch(`${rawUrl}?s1=${encodeURIComponent(s1)}&s2=${encodeURIComponent(s2)}&s3=${encodeURIComponent(s3)}`, { mode: 'no-cors' });
    consoleSay(t('form.cloud', { s1, s2, s3 }));
  }
}

function logConsole(text) {
  const el = document.getElementById('console');
  el.textContent = (el.textContent + text).slice(-20000);
  el.scrollTop = el.scrollHeight;

  serialBuffer += text;
  const lines = serialBuffer.split('\n');
  serialBuffer = lines.pop();

  lines.forEach(rawLine => {
    const line = rawLine.trim();
    if (line.startsWith('SHEETS_LOG|')) {
      const parts = line.split('|');
      sendToGoogleFormsOrSheets(parts[1], parts[2] || "", parts[3] || "", parts[4] || "");
    } else if (line.startsWith('SHEETS_DONE|')) {
      consoleSay(t('form.done', { n: line.split('|')[1] }));
    } else if (line.startsWith('MAC_INFO|')) {
      const mac = line.split('|')[1];
      if (mac) recordMacAddress(mac);
    }
  });
}

async function connectSerial() {
  if (!('serial' in navigator)) { alert(t('alert.noSerial')); return; }
  try {
    port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    writer = port.writable.getWriter();
    activeMode = "usb";
    renderStatus();
    const dec = new TextDecoder();
    reader = port.readable.getReader();
    (async () => {
      try { while (true) { const { value, done } = await reader.read(); if (done) break; logConsole(dec.decode(value)); } }
      catch (e) {} finally { reader.releaseLock(); }
    })();
  } catch (e) { alert(t('alert.usbError', { e })); }
}

async function installBleListenerOverUsb() {
  if (activeMode !== "usb" || !writer) { alert(t('alert.needUsb')); return; }
  // Sent as one Python string literal. JSON.stringify output is a valid Python literal,
  // so quotes, backslashes and newlines reach the board intact.
  const installCmd = `\x03\x03\x05f=open('boot.py','w')\nf.write(${JSON.stringify(FIRMWARE.ble_boot)})\nf.close()\nexec(open('boot.py').read())\n\x04`;
  await sendRawToBoard(installCmd);
  alert(t('alert.bleInstalled'));
}

async function connectBle() {
  if (!('bluetooth' in navigator)) { alert(t('alert.noBle')); return; }
  try {
    bleDevice = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'PLAZMA' }],
      optionalServices: [NUS_SERVICE]
    });
    const server = await bleDevice.gatt.connect();
    const service = await server.getPrimaryService(NUS_SERVICE);
    bleTxChar = await service.getCharacteristic(NUS_RX_CHAR);
    const notifyChar = await service.getCharacteristic(NUS_TX_CHAR);
    await notifyChar.startNotifications();
    notifyChar.addEventListener('characteristicvaluechanged', (e) => {
      logConsole(new TextDecoder().decode(e.target.value));
    });
    activeMode = "ble";
    renderStatus();
  } catch (e) { alert(t('alert.bleError', { e })); }
}

async function sendRawToBoard(text) {
  const bytes = encoder.encode(text);
  if (activeMode === "usb" && writer) {
    for (let i = 0; i < bytes.length; i += 128) {
      await writer.write(bytes.slice(i, i + 128));
      await sleep(15);
    }
  } else if (activeMode === "ble" && bleTxChar) {
    for (let i = 0; i < bytes.length; i += 100) {
      await bleTxChar.writeValue(bytes.slice(i, i + 100));
      await sleep(25);
    }
  } else {
    alert(t('alert.needConn'));
  }
}

async function runCode() {
  if (activeMode === "usb") {
    await sendRawToBoard("\x03\x03");
    await sleep(150);
    await sendRawToBoard("\x05" + currentCode.replace(/\n/g, "\r\n") + "\x04");
  } else if (activeMode === "ble") {
    await sendRawToBoard(currentCode + "\x04");
  } else {
    alert(t('alert.needConnCode', { code: currentCode }));
  }
}

async function stopCode() { await sendRawToBoard("\x03\x03"); }

// =====================================================================
// 6. WORKSPACE, GOOGLE DRIVE NATIVE SAVE, LANGUAGE SWITCHING
// =====================================================================
let savedFileHandle = null;

function refreshCode() {
  currentCode = buildHeader() + gen.workspaceToCode(workspace);
  document.getElementById('codePanel').textContent = currentCode;
  try { localStorage.setItem('plazmaWorkspaceAutoSave', JSON.stringify(Blockly.serialization.workspaces.save(workspace))); } catch (e) {}
}

// Supports ChromeOS / Google Drive direct file overwrite via showSaveFilePicker
async function saveBlocksFile() {
  const jsonStr = JSON.stringify(Blockly.serialization.workspaces.save(workspace), null, 2);
  if ('showSaveFilePicker' in window) {
    try {
      if (!savedFileHandle) {
        savedFileHandle = await window.showSaveFilePicker({
          suggestedName: 'plazma_project.json',
          types: [{ description: 'PLAZMA Blockly Project', accept: { 'application/json': ['.json'] } }]
        });
      }
      const writable = await savedFileHandle.createWritable();
      await writable.write(jsonStr);
      await writable.close();
      consoleSay("[File] Saved project to disk / Google Drive.");
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([jsonStr], { type: 'application/json' }));
  a.download = 'plazma_project.json';
  a.click();
}

function loadBlocksFile(ev) {
  const f = ev.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = (e) => { Blockly.serialization.workspaces.load(JSON.parse(e.target.result), workspace); refreshAllHints(); refreshCode(); };
  r.readAsText(f);
}

function exportPythonFile() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([currentCode], { type: 'text/x-python' }));
  a.download = 'main.py';
  a.click();
}

async function setLang(l) {
  await loadLanguage(l);
  await loadFirmware();
  lang = l;
  try { localStorage.setItem('plazmaLang', l); } catch (e) {}
  await loadBlocklyMsg(l);
  let saved = null;
  if (workspace) saved = Blockly.serialization.workspaces.save(workspace);
  else { try { saved = JSON.parse(localStorage.getItem('plazmaWorkspaceAutoSave')); } catch (e) {} }

  defineBlocks();
  if (workspace) { workspace.dispose(); document.getElementById('blocklyDiv').innerHTML = ''; }
  closeAllModals();
  applyStaticText();
  workspace = Blockly.inject('blocklyDiv', { toolbox: buildToolbox(), grid: { spacing: 20, length: 3, colour: '#ccc', snap: true }, zoom: { controls: true, wheel: true }, trashcan: true });
  if (saved) { try { Blockly.serialization.workspaces.load(saved, workspace); } catch (e) { console.warn('Could not restore saved blocks', e); } }
  refreshAllHints();
  workspace.addChangeListener((e) => {
    if (e.isUiEvent) return;
    if (e.type === Blockly.Events.BLOCK_CHANGE && e.name === 'PERIOD') {
      const b = workspace.getBlockById(e.blockId);
      const preset = SCHEDULE_PRESETS.find(p => String(p.sec) === String(e.newValue));
      if (b && preset) b.setFieldValue(preset.logs, 'MAX_LOGS');
    }
    if (e.name !== 'MAX_HINT') refreshAllHints();
    refreshCode();
  });
  refreshCode();
}
function toggleLang() { setLang(lang === 'ja' ? 'en' : 'ja').catch(showFatal); }

setLang(lang).catch(showFatal);