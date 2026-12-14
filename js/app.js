// Configuration
const REQUIRED_SCRIPT_VERSION = '2.5'; // Latest shipped script version
// When this page was loaded. Goes into issue reports: a tab left open for
// days explains a whole class of "it shows the wrong thing" reports.
const PAGE_OPENED_AT = new Date();

// Quarter we've already fired confetti for (per session). MUST stay declared:
// renderCalendars() reads it once the total reaches the target, and when this
// line went missing (lost in 7fe17ba) the read threw — aborting page start-up
// before the ?automark=true handler ran, so WiFi auto-marking silently stopped
// for everyone who had already hit their target.
let _celebratedQuarter = null;

// Compare dotted version strings. Non-numeric parts (e.g. the 'legacy'
// sentinel) count as 0, so they sort older than any real version.
function cmpVersion(a, b) {
    const pa = String(a).split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
}

// ── Team Birthdays (MM-DD, year-agnostic) ────────────────────────
const BIRTHDAYS = [
    { mmdd: '02-26', name: 'Abhijeet Chauhan' },
    { mmdd: '03-22', name: 'Srinidhi M' },
    { mmdd: '04-13', name: 'Chetan Teja Gurrala' },
    { mmdd: '04-19', name: 'Rahul Agarwal' },
    { mmdd: '06-25', name: 'Mohak Ahuja' },
    { mmdd: '07-10', name: 'Amartya Om' },
    { mmdd: '07-17', name: 'Sneha Priya' },
    { mmdd: '07-22', name: 'Avinash S' },
    { mmdd: '08-19', name: 'Luv Gupta' },
    { mmdd: '11-09', name: 'Gaurav Tripathi' },
    { mmdd: '11-13', name: 'Divya Naiga' },
    { mmdd: '11-25', name: 'Vijayarajan R' },
];

// Years birthdays are shown in (calendar badge, tooltip and the birthday
// pop-up). Only 2026 for now; add a year here to bring them back.
const BIRTHDAY_YEARS = ['2026'];

function getBirthdayPeople(dateStr) {
    // dateStr is YYYY-MM-DD
    if (BIRTHDAY_YEARS.indexOf(dateStr.slice(0, 4)) === -1) return [];
    const mmdd = dateStr.slice(5); // MM-DD
    return BIRTHDAYS.filter(b => b.mmdd === mmdd);
}

// ── Quarter definitions ───────────────────────────────────────────
const QUARTERS = {
    Q1: {
        label: 'Q1',
        display: 'Q1 · Apr 27 – Jul 31, 2026',
        start: new Date(2026, 3, 27),
        end:   new Date(2026, 6, 31),
        target: 39,
        holidays: [
            { date: '2026-05-01', name: 'May Day' },
            { date: '2026-05-28', name: 'Bakrid' },
            { date: '2026-07-06', name: 'Global Wellbeing Day' },
        ]
    },
    Q2: {
        label: 'Q2',
        display: 'Q2 · Aug 3 – Oct 30, 2026',
        start: new Date(2026, 7, 3),
        end:   new Date(2026, 9, 30),
        target: 39,
        holidays: [
            { date: '2026-08-15', name: 'Independence Day' },
            { date: '2026-09-04', name: 'Global Wellbeing Day' },
            { date: '2026-09-14', name: 'Varasiddhi Vinayaka Vrata' },
            { date: '2026-10-02', name: 'Gandhi Jayanthi' },
            { date: '2026-10-21', name: 'Vijaya Dasham' },
        ]
    },
    Q3: {
        label: 'Q3',
        display: 'Q3 · Nov 2, 2026 – Jan 29, 2027',
        start: new Date(2026, 10, 2),
        end:   new Date(2027, 0, 29),
        target: 36,
        holidays: [
            { date: '2026-11-10', name: 'Deepavali' },
            { date: '2026-12-25', name: 'Christmas Day' },
            { date: '2026-12-28', name: 'Global Shutdown' },
            { date: '2026-12-29', name: 'Global Shutdown' },
            { date: '2026-12-30', name: 'Global Shutdown' },
            { date: '2026-12-31', name: 'Global Shutdown' },
            { date: '2027-01-01', name: 'New Year' },
            { date: '2027-01-15', name: 'Makar Sankranti' },
            { date: '2027-01-26', name: 'Republic Day' },
        ]
    },
    Q4: {
        label: 'Q4',
        display: 'Q4 · Feb 1 – Apr 30, 2027',
        start: new Date(2027, 1, 1),
        end:   new Date(2027, 3, 30),
        target: 39,
        // NetApp India 2027 list, Bangalore
        holidays: [
            { date: '2027-03-10', name: 'Id-ul-Fitr' },
            { date: '2027-03-26', name: 'Good Friday' },
            { date: '2027-04-07', name: 'Ugadi' },
        ]
    }
};

// ── Date helpers ──────────────────────────────────────────────────
// Quarter start/end are midnight Date objects. Any date compared against them
// MUST be normalised to midnight too, otherwise "10am on the last day of the
// quarter" reads as being past the quarter end (and auto-mark silently fails).
function atMidnight(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function todayMid() { return atMidnight(new Date()); }

// Escape a string for safe use inside a double-quoted HTML attribute.
// Newlines are deliberately preserved — data-tip renders with pre-line.
function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
                    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Active quarter ────────────────────────────────────────────────
// Always land on the quarter that contains today. A saved quarter is only
// honoured while it still contains today — otherwise peeking at a future
// quarter (e.g. Q4) would stick permanently and show an empty calendar.
let currentQKey = (function() {
    const saved = localStorage.getItem('oatCurrentQuarter');
    const today = todayMid();
    if (saved && QUARTERS[saved] && today >= QUARTERS[saved].start && today <= QUARTERS[saved].end) {
        return saved;
    }
    const detected = autoDetectQuarter();
    localStorage.setItem('oatCurrentQuarter', detected);
    return detected;
})();

function autoDetectQuarter() {
    const today = todayMid();
    for (const [key, q] of Object.entries(QUARTERS)) {
        if (today >= q.start && today <= q.end) return key;
    }
    // Default to the closest future quarter, or Q1 if all past
    const future = Object.entries(QUARTERS).find(([, q]) => today < q.start);
    return future ? future[0] : 'Q1';
}

// Count only genuine WiFi-verified auto-marks. Older builds wrote `false` into
// autoMarkedDays for manual marks, so key count alone over-reports.
function autoMarkCount(map) {
    const m = map || autoMarkedDays;
    return Object.keys(m).filter(d => m[d]).length;
}
function autoMarkDates(map) {
    const m = map || autoMarkedDays;
    return Object.keys(m).filter(d => m[d]).sort();
}

function getQ() { return QUARTERS[currentQKey]; }

// ── Derived quarter values (replaces old constants) ───────────────
function TARGET()    { return getQ().target; }
function startDate() { return getQ().start; }
function endDate()   { return getQ().end; }
function holidays()  { return getQ().holidays; }

function getMonthsForQuarter(q) {
    const months = [];
    let y = q.start.getFullYear();
    let m = q.start.getMonth();
    const endY = q.end.getFullYear();
    const endM = q.end.getMonth();
    while (y < endY || (y === endY && m <= endM)) {
        const name = new Date(y, m, 1).toLocaleString('default', { month: 'long', year: 'numeric' });
        months.push({ year: y, month: m, name });
        m++;
        if (m > 11) { m = 0; y++; }
    }
    return months;
}

// ── Quarter-namespaced localStorage ──────────────────────────────
function qKey(base) { return `${base}_${currentQKey}`; }

// ── Migrate legacy data (pre-multi-quarter users) ─────────────────
(function migrateOldData() {
    if (!localStorage.getItem('officeDays_Q1') && localStorage.getItem('officeDays')) {
        localStorage.setItem('officeDays_Q1', localStorage.getItem('officeDays'));
    }
    if (!localStorage.getItem('autoMarkedDays_Q1') && localStorage.getItem('autoMarkedDays')) {
        localStorage.setItem('autoMarkedDays_Q1', localStorage.getItem('autoMarkedDays'));
    }
})();

// ── Strip falsy autoMarkedDays entries left behind by older builds ─
// "Mark Today" without WiFi used to store `false`, which still counted as a key
// and made manual marks look like locked WiFi auto-marks.
(function cleanFalsyAutoMarks() {
    if (localStorage.getItem('oatAutoMarkCleaned') === '1') return;
    Object.keys(QUARTERS).forEach(qk => {
        const raw = localStorage.getItem('autoMarkedDays_' + qk);
        if (!raw) return;
        let map;
        try { map = JSON.parse(raw); } catch (e) { return; }
        let changed = false;
        Object.keys(map).forEach(d => { if (!map[d]) { delete map[d]; changed = true; } });
        if (changed) localStorage.setItem('autoMarkedDays_' + qk, JSON.stringify(map));
    });
    localStorage.setItem('oatAutoMarkCleaned', '1');
})();

// State
// Start-up reads go through readJSON() (defined below; function declarations
// hoist). A raw JSON.parse here threw on any corrupt stored value and killed
// start-up outright — the same symptom as a missing variable: the page loads,
// the ?automark=true handler never runs, nothing is marked.
let checkedDays    = readJSON(qKey('officeDays'), {});
let autoMarkedDays = readJSON(qKey('autoMarkedDays'), {});
let leaveDays      = readJSON(qKey('leaveDays'), {});
const OFFICE_WIFI_SSID = 'corp'; // Fixed — NetApp office WiFi
const DEFAULT_SETTINGS = { autoMarkEnabled: true, allowOffDayMark: true };
let settings = readJSON('oatSettings', Object.assign({}, DEFAULT_SETTINGS));
settings.wifiSSID = OFFICE_WIFI_SSID; // Always enforce corp, regardless of saved value
let autoMarkLog = readJSON('autoMarkLog', []);

// ── Multi-tab safety ──────────────────────────────────────────────
// Every tab keeps its own in-memory copy of this state and writes the WHOLE
// object back. The WiFi script opens a fresh tab each day and yesterday's is
// usually still open, so any click in the old tab used to overwrite storage
// with its stale copy — silently erasing whatever the newer tab had marked
// (reproduced: Tuesday's auto-mark vanished after a click in Monday's tab).
// Two defences:
//   1. reloadState() at the start of every mutation, so a write is always
//      built on what is actually stored rather than on what this tab saw when
//      it loaded. This alone guarantees no data loss.
//   2. a 'storage' listener (below), so an old tab refreshes the moment
//      another tab writes and the user is looking at current data.
function readJSON(key, fallback) {
    try {
        const v = localStorage.getItem(key);
        if (!v) return fallback;
        const parsed = JSON.parse(v);
        // Valid JSON of the wrong shape is as fatal as invalid JSON: a stored
        // null breaks `settings.wifiSSID`, an object breaks autoMarkLog.unshift.
        if (parsed === null || typeof parsed !== 'object' ||
            Array.isArray(parsed) !== Array.isArray(fallback)) {
            console.warn('OAT: stored value for "' + key + '" has the wrong shape; using an empty default.');
            return fallback;
        }
        return parsed;
    } catch (e) {
        console.warn('OAT: stored value for "' + key + '" is unreadable; using an empty default.', e);
        return fallback;
    }
}
function reloadState() {
    checkedDays    = readJSON(qKey('officeDays'), {});
    autoMarkedDays = readJSON(qKey('autoMarkedDays'), {});
    leaveDays      = readJSON(qKey('leaveDays'), {});
    autoMarkLog    = readJSON('autoMarkLog', []);
}

// Utility functions
function isHoliday(dateStr) {
    return holidays().some(h => h.date === dateStr);
}

function getHolidayName(dateStr) {
    const h = holidays().find(h => h.date === dateStr);
    return h ? h.name : '';
}

function isInRange(date) {
    const d = atMidnight(date);
    return d >= startDate() && d <= endDate();
}

function formatDate(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayStr() {
    const today = new Date();
    return formatDate(today.getFullYear(), today.getMonth(), today.getDate());
}

// ── Off-days: weekends and holidays ───────────────────────────────
// One setting governs both. It is ON by default so a genuine visit on a
// Saturday or a holiday is never silently dropped; turning it off blocks every
// route (WiFi auto-mark, Mark Today, calendar click).
//
// Stored under a new key, allowOffDayMark, because the meaning changed: the
// old allowWeekendMark covered weekends only and defaulted OFF. A missing key
// reads as ON, which is what gives existing users the new default.
function offDaysAllowed() { return settings.allowOffDayMark !== false; }

function isWeekendStr(dateStr) {
    const dow = new Date(dateStr + 'T00:00:00').getDay();
    return dow === 0 || dow === 6;
}
function isOffDay(dateStr)        { return isWeekendStr(dateStr) || isHoliday(dateStr); }
function isOffDayBlocked(dateStr) { return isOffDay(dateStr) && !offDaysAllowed(); }
function offDayLabel(dateStr) {
    return isHoliday(dateStr) ? `Holiday (${getHolidayName(dateStr)})` : 'Weekend';
}

// A weekend or holiday before 05:00: almost certainly a laptop left docked on
// office WiFi overnight rather than someone in the office.
function isOvernightOffDay() {
    return isOffDay(getTodayStr()) && new Date().getHours() < 5;
}

function isTodayWorkday() {
    const today = new Date();
    const todayStr = getTodayStr();
    // The off-day toggle governs BOTH paths. It once applied only to manual
    // calendar clicks while auto-mark ignored it, so weekends were marked
    // regardless of the setting — the opposite of what the label promises.
    if (!isInRange(today)) return false;
    return !isOffDayBlocked(todayStr);
}

// Shared wording so auto-mark and Mark Today both say WHY a day was skipped.
function notWorkdayMessage() {
    const t = getTodayStr();
    if (isOffDayBlocked(t)) {
        return `📅 ${offDayLabel(t)} — not marked. Turn on "Allow marking attendance on weekends & holidays" in ⚙️ Settings if you were in the office.`;
    }
    return '📅 Today is outside the current quarter — nothing to mark.';
}

// ---- Quarter Switcher ────────────────────────────────────────────
function switchQuarter(key) {
    if (!QUARTERS[key]) return;
    currentQKey = key;
    localStorage.setItem('oatCurrentQuarter', key);
    reloadState();
    updateQuarterBadge();
    closeQuarterDropdown();
    renderCalendars();
}

// Values that describe the app itself rather than the data. Kept in JS so they
// can't rot in the markup — the footer badge said "v2.4" as a literal, and the
// Info panel hardcoded "Q1–Q4 2026–27", which both go stale on the next bump.
function renderStaticFacts() {
    const keys = Object.keys(QUARTERS);
    const firstKey = keys[0], lastKey = keys[keys.length - 1];
    const y1 = QUARTERS[firstKey].start.getFullYear();
    const y2 = QUARTERS[lastKey].end.getFullYear();
    const span = y1 === y2 ? String(y1) : `${y1}–${String(y2).slice(-2)}`;
    const info = document.getElementById('infoQuarterSpan');
    if (info) info.textContent = `Track office attendance across ${firstKey}–${lastKey} ${span}`;
    const ver = document.getElementById('appVersionBadge');
    if (ver) ver.textContent = '● v' + REQUIRED_SCRIPT_VERSION;
}

function updateQuarterBadge() {
    const badge = document.getElementById('quarterBadge');
    if (badge) badge.textContent = currentQKey + ' ▾';
    // The legend's date range was static HTML holding Q1's dates, so it kept
    // claiming "Apr 27 – Jul 31, 2026" no matter which quarter was showing.
    const range = document.getElementById('legendDateRange');
    if (range) range.textContent = getQ().display.replace(/^Q\d · /, '');
}

function toggleQuarterDropdown() {
    const dd = document.getElementById('quarterDropdown');
    if (!dd) return;
    const open = dd.classList.toggle('open');
    if (open) {
        dd.innerHTML = Object.values(QUARTERS).map(q =>
            `<button class="q-option${q.label === currentQKey ? ' active' : ''}"
                     onclick="switchQuarter('${q.label}')">${q.label}<span class="q-display">${q.display.replace(/^Q\d · /, '')}</span></button>`
        ).join('');
    }
}

function closeQuarterDropdown() {
    const dd = document.getElementById('quarterDropdown');
    if (dd) dd.classList.remove('open');
}

// Close dropdown when clicking outside
document.addEventListener('click', function(e) {
    if (!e.target.closest('#quarterBadge') && !e.target.closest('#quarterDropdown')) {
        closeQuarterDropdown();
    }
});

// ---- Auto-Mark Logic ----
function autoMarkToday() {
    reloadState();   // another tab may have written since this one loaded
    const todayStr = getTodayStr();

    if (!isTodayWorkday()) {
        showNotification(notWorkdayMessage(), 'info');
        return;
    }

    // Overnight guard, automatic path only. A machine left on office WiFi
    // fires at 00:01 (Mac midnight trigger) or on the next poll (Windows
    // watcher) — on a weekend or holiday nobody was there. The scripts can't
    // know the holiday list, so the app owns this. Pressing Mark Today at 2am
    // is a deliberate act and is not blocked.
    if (isOvernightOffDay()) {
        showNotification(`🌙 Early-morning ${isHoliday(todayStr) ? 'holiday' : 'weekend'} — not auto-marked (laptop left on office WiFi overnight?). Use 📡 Mark Today if you're really in.`, 'info');
        return;
    }

    if (checkedDays[todayStr]) {
        if (autoMarkedDays[todayStr]) {
            showNotification('🤖 Today was already auto-marked! You\'re all set.', 'already');
        } else {
            showNotification('✅ Today was already manually marked. No changes made.', 'already');
        }
        return;
    }

    // Mark today
    checkedDays[todayStr] = true;
    autoMarkedDays[todayStr] = true;
    // Attendance overrides leave
    if (leaveDays[todayStr]) {
        delete leaveDays[todayStr];
        saveLeaveDays();
    }
    localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
    localStorage.setItem(qKey('autoMarkedDays'), JSON.stringify(autoMarkedDays));

    // Log it
    const logEntry = `${new Date().toLocaleString()} — Auto-marked ${todayStr} (WiFi: ${settings.wifiSSID})`;
    autoMarkLog.unshift(logEntry);
    if (autoMarkLog.length > 120) autoMarkLog.pop();
    localStorage.setItem('autoMarkLog', JSON.stringify(autoMarkLog));

    showNotification(`🤖 Auto-marked attendance for today (${todayStr}) via office WiFi!`, 'success');
    renderCalendars();
}

// ── Refill from the script's permanent record ────────────────────
// OAT's data lives only in the browser, so clearing site data erased it all.
// Since script v2.7 the Mac/Windows script keeps office-days.txt next to itself
// (never trimmed) and sends recent entries with each auto-mark as
// &days=YYYYMMDDHHMM,... . Any of those days missing here is put back as a
// WiFi-verified day — so after a wipe the next office visit restores every
// auto-marked day with no action from the user.
//
// The same rules as a live auto-mark apply, so a refill can't add a day the
// app would have refused: off-days only if allowed, never an off-day run
// before 05:00 (laptop left docked), never today/future (today is marked the
// normal way), never over leave, never a day the user deliberately unmarked
// (oatRemovedAutoDays), and nothing at all while auto-mark is paused.
const MAX_RECORD_DAYS = 120;

function quarterKeyOf(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    for (const [k, q] of Object.entries(QUARTERS)) {
        if (d >= q.start && d <= q.end) return k;
    }
    return null;
}

function parseRecordDays(param) {
    if (!param) return [];
    const out = [];
    for (const tok of String(param).split(',').slice(0, MAX_RECORD_DAYS)) {
        const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(tok.trim());
        if (!m) continue;
        const date = `${m[1]}-${m[2]}-${m[3]}`;
        const check = new Date(date + 'T00:00:00');
        if (isNaN(check) || formatDate(check.getFullYear(), check.getMonth(), check.getDate()) !== date) continue;
        out.push({ date, hour: parseInt(m[4], 10) });
    }
    return out;
}

function restoreFromScriptRecord(param) {
    if (settings.autoMarkEnabled === false) return 0;
    const entries = parseRecordDays(param);
    if (entries.length === 0) return 0;
    const today = getTodayStr();
    const removed = readJSON('oatRemovedAutoDays', {});
    const maps = {};   // quarter -> { office, auto, leave }
    const load = qk => maps[qk] || (maps[qk] = {
        office: readJSON('officeDays_' + qk, {}),
        auto:   readJSON('autoMarkedDays_' + qk, {}),
        leave:  readJSON('leaveDays_' + qk, {}),
    });
    const restored = [];
    for (const { date, hour } of entries) {
        if (date >= today || removed[date]) continue;
        const qk = quarterKeyOf(date);
        if (!qk) continue;
        const dow = new Date(date + 'T00:00:00').getDay();
        const off = dow === 0 || dow === 6 || QUARTERS[qk].holidays.some(h => h.date === date);
        if (off && (!offDaysAllowed() || hour < 5)) continue;
        const m = load(qk);
        if (m.office[date] || m.leave[date]) continue;
        m.office[date] = true;
        m.auto[date] = true;
        restored.push(date);
    }
    if (restored.length === 0) return 0;
    for (const [qk, m] of Object.entries(maps)) {
        localStorage.setItem('officeDays_' + qk, JSON.stringify(m.office));
        localStorage.setItem('autoMarkedDays_' + qk, JSON.stringify(m.auto));
    }
    reloadState();
    autoMarkLog.unshift(`${new Date().toLocaleString()} — Restored ${restored.length} WiFi-verified day(s) from the laptop's record: ${restored.sort().join(', ')}`);
    if (autoMarkLog.length > 120) autoMarkLog.pop();
    localStorage.setItem('autoMarkLog', JSON.stringify(autoMarkLog));
    return restored.length;
}

// The pending auto-dismiss for the notification bar. Each new message must
// cancel the previous timer: otherwise an earlier message's 8-second timer
// fired early and hid the NEWER message — e.g. a Mark Today confirmation could
// vanish a second after appearing.
let _notifTimer = null;

function showNotification(message, type) {
    const notif = document.getElementById('wifiNotification');
    const text = document.getElementById('wifiNotifText');
    if (notif && text) {
        text.textContent = message;
        notif.className = `wifi-notification ${type}`;
        notif.style.display = 'flex';
        clearTimeout(_notifTimer);
        _notifTimer = setTimeout(() => { notif.style.display = 'none'; }, 8000);
    }
}

function dismissNotification() {
    document.getElementById('wifiNotification').style.display = 'none';
}

// ── Fancy Confirm Modal ───────────────────────────────────
let _oatConfirmCb = null;
function showConfirm({ icon, title, body, confirmText = 'Confirm', cancelText = 'Cancel', type = 'success', onConfirm }) {
    _oatConfirmCb = onConfirm;
    document.getElementById('oatConfirmIcon').textContent = icon;
    document.getElementById('oatConfirmTitle').textContent = title;
    document.getElementById('oatConfirmBody').textContent = body;
    document.getElementById('oatConfirmBtn').textContent = confirmText;
    document.getElementById('oatConfirmCancelBtn').textContent = cancelText;
    document.getElementById('oatConfirmModal').className = `oat-confirm-modal ${type}`;
    document.getElementById('oatConfirmOverlay').style.display = 'flex';
}
function oatConfirmProceed() {
    document.getElementById('oatConfirmOverlay').style.display = 'none';
    if (_oatConfirmCb) { _oatConfirmCb(); _oatConfirmCb = null; }
}
function oatConfirmCancel() {
    document.getElementById('oatConfirmOverlay').style.display = 'none';
    _oatConfirmCb = null;
}
function oatConfirmBackdropClick(e) {
    if (e.target === document.getElementById('oatConfirmOverlay')) oatConfirmCancel();
}

function rescanToday() {
    // Ensure we're on the quarter today actually belongs to (user may be browsing another)
    const todaysQuarter = autoDetectQuarter();
    if (todaysQuarter !== currentQKey) {
        switchQuarter(todaysQuarter);
    }
    reloadState();   // another tab may have written since this one loaded

    const todayStr = getTodayStr();
    if (!isTodayWorkday()) {
        showNotification(notWorkdayMessage(), 'info');
        return;
    }
    if (checkedDays[todayStr]) {
        const type = autoMarkedDays[todayStr] ? '🤖 auto-marked' : '✅ manually marked';
        showNotification(`Already ${type} for today. You're all set!`, 'already');
        return;
    }

    // Verified only if the app ACCEPTED a WiFi detection today. This used to be
    // "the script ran today" (oatScriptActive), which counted runs the app had
    // refused — so a manual press from home got the locked 🤖 verified badge.
    const wifiConfirmedToday = localStorage.getItem('oatWifiConfirmedDate') === todayStr;

    // Mark today. Only record an auto-mark when WiFi actually confirmed it —
    // storing `false` would make a manual mark look like a locked auto-mark.
    checkedDays[todayStr] = true;
    if (wifiConfirmedToday) {
        autoMarkedDays[todayStr] = true;
    } else {
        delete autoMarkedDays[todayStr];
    }
    if (leaveDays[todayStr]) {
        delete leaveDays[todayStr];
        saveLeaveDays();
    }
    localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
    localStorage.setItem(qKey('autoMarkedDays'), JSON.stringify(autoMarkedDays));
    const source = wifiConfirmedToday ? 'WiFi confirmed' : 'Manual override (no WiFi)';
    const logEntry = `${new Date().toLocaleString()} — Mark Today: ${todayStr} (${source})`;
    autoMarkLog.unshift(logEntry);
    if (autoMarkLog.length > 120) autoMarkLog.pop();
    localStorage.setItem('autoMarkLog', JSON.stringify(autoMarkLog));
    const icon = wifiConfirmedToday ? '📡' : '✅';
    showNotification(`${icon} Marked today (${todayStr}) as office day!`, 'success');
    renderCalendars();
}

// ---- Settings ----
function toggleSettings() {
    const panel = document.getElementById('settingsPanel');
    const infoPanel = document.getElementById('infoMiniPanel');
    if (infoPanel) infoPanel.style.display = 'none';
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block') {
        loadSettingsUI();
    }
}

function toggleInfoMini() {
    const panel = document.getElementById('infoMiniPanel');
    const settings = document.getElementById('settingsPanel');
    if (!panel) return;
    if (settings) settings.style.display = 'none';
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

// Reflect `settings` in the checkboxes. Split out of loadSettingsUI so a
// change made in another tab can update the toggles without also resetting
// the log view the user may have open.
function syncSettingsCheckboxes() {
    const am = document.getElementById('autoMarkEnabled');
    if (am) am.checked = settings.autoMarkEnabled !== false;
    const offDayEl = document.getElementById('allowOffDayMark');
    if (offDayEl) offDayEl.checked = offDaysAllowed();
    const autoEditEl = document.getElementById('allowAutoMarkEdit');
    if (autoEditEl) autoEditEl.checked = settings.allowAutoMarkEdit === true;
}

function loadSettingsUI() {
    syncSettingsCheckboxes();

    const logEl = document.getElementById('autoMarkLog');
    const logBtn = document.getElementById('checkAutoLogBtn');
    if (logEl) logEl.style.display = 'none';
    if (logBtn) logBtn.textContent = '📋 Check Log';

    renderAutoMarkLog();
}

// Toggles save on change (quiet = true) so closing the panel — including by
// clicking outside it — can't silently discard a change. Previously the only
// caller was the Save button, so a ticked box was lost on Close.
// Checkbox id -> settings field
const SETTING_FIELDS = { autoMarkEnabled: 'autoMarkEnabled', allowOffDayMark: 'allowOffDayMark',
                         allowAutoMarkEdit: 'allowAutoMarkEdit' };

function saveSettings(quiet, changedEl) {
    // Start from what is STORED, not this tab's copy, and change only the toggle
    // that was clicked. Writing this tab's whole copy back (the old behaviour)
    // overwrote a different toggle changed in another tab that this tab never
    // heard about — same failure as the attendance multi-tab bug.
    settings = readJSON('oatSettings', Object.assign({}, DEFAULT_SETTINGS));
    settings.wifiSSID = OFFICE_WIFI_SSID; // Always corp
    delete settings.allowWeekendMark;     // superseded; don't leave a stale key around
    if (changedEl && SETTING_FIELDS[changedEl.id]) {
        settings[SETTING_FIELDS[changedEl.id]] = changedEl.checked;
    } else {
        for (const id of Object.keys(SETTING_FIELDS)) {
            const el = document.getElementById(id);
            if (el) settings[SETTING_FIELDS[id]] = el.checked;
        }
    }
    localStorage.setItem('oatSettings', JSON.stringify(settings));
    syncSettingsCheckboxes();   // show the merged result, incl. other tabs' changes
    renderCalendars();
    updateSetupStatus();
    if (quiet) {
        const note = document.getElementById('settingsSavedNote');
        if (note) {
            note.textContent = '✓ Saved';
            clearTimeout(window._savedNoteTimer);
            window._savedNoteTimer = setTimeout(() => { note.textContent = ''; }, 1600);
        }
    } else {
        showNotification('⚙️ Settings saved!', 'success');
    }
}

function clearAutoMarkLog() {
    if (!confirm('Clear the auto-mark activity log? This only removes the log display — your attendance data is not changed.')) return;
    autoMarkLog = [];
    localStorage.setItem('autoMarkLog', JSON.stringify(autoMarkLog));
    renderAutoMarkLog();
    showNotification('🗑 Auto-mark log cleared.', 'info');
}

function toggleAutoMarkLog() {
    const logEl = document.getElementById('autoMarkLog');
    const logBtn = document.getElementById('checkAutoLogBtn');
    if (!logEl || !logBtn) return;

    const hidden = logEl.style.display === 'none' || logEl.style.display === '';
    logEl.style.display = hidden ? 'block' : 'none';
    logBtn.textContent = hidden ? '🙈 Hide Log' : '📋 Check Log';
}

function copyUninstallCommand() {
    const os = detectOS();
    const statusEl = document.getElementById('uninstallStatus');
    // Windows also clears %USERPROFILE%\Desktop\OAT — the old install-win.bat
    // installed there, so anyone who used it has a stale copy the current
    // uninstall would have left behind. Lock files live in %TEMP% / /tmp.
    const cmd = os === 'windows'
        ? 'Unregister-ScheduledTask -TaskName "OAT-WiFiAttendance" -Confirm:$false -ErrorAction SilentlyContinue; '
          + 'Remove-Item -Recurse -Force "$env:LOCALAPPDATA\\OAT" -ErrorAction SilentlyContinue; '
          + 'Remove-Item -Recurse -Force "$env:USERPROFILE\\Desktop\\OAT" -ErrorAction SilentlyContinue; '
          + 'Remove-Item -Force "$env:TEMP\\oat-automark-*.lock" -ErrorAction SilentlyContinue; '
          + 'Remove-Item -Force "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\OAT-WiFiAttendance.cmd" -ErrorAction SilentlyContinue'
        : 'launchctl unload ~/Library/LaunchAgents/com.oat.wifiattendance.plist 2>/dev/null; '
          + 'rm -f ~/Library/LaunchAgents/com.oat.wifiattendance.plist; rm -rf ~/.oat; '
          + 'rm -f /tmp/oat-automark-*.lock';

    navigator.clipboard.writeText(cmd).then(() => {
        if (statusEl) {
            statusEl.textContent = os === 'windows'
                ? '✅ Command copied. Paste in PowerShell and press Enter.'
                : '✅ Command copied. Paste in Terminal and press Enter.';
            statusEl.style.color = '#55efc4';
        }
    }).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        if (statusEl) {
            statusEl.textContent = os === 'windows'
                ? '✅ Command copied. Paste in PowerShell and press Enter.'
                : '✅ Command copied. Paste in Terminal and press Enter.';
            statusEl.style.color = '#55efc4';
        }
    });
}

async function wipeOATBrowserData() {
    const ok = confirm('Delete all OAT data from this browser?\n\nThis will remove attendance marks, logs, settings, and onboarding state.\n\n' +
        'Note: WiFi-verified days come back from your laptop\'s record on the next office visit unless you also uninstall the script, ' +
        'and any backup file you saved is left untouched.');
    if (!ok) return;
    localStorage.removeItem('oatRemovedAutoDays');
    localStorage.removeItem('oatBackupLastSaved');
    localStorage.removeItem('oatBackupPromptDismissed');
    localStorage.removeItem('oatBackupLastHash');
    _backupHandle = null;

    // Legacy (pre multi-quarter) keys
    localStorage.removeItem('officeDays');
    localStorage.removeItem('autoMarkedDays');
    // Quarter-scoped attendance, auto-mark and leave keys — these hold the
    // actual data, so missing them meant "delete all" deleted nothing.
    Object.keys(QUARTERS).forEach(qk => {
        localStorage.removeItem('officeDays_' + qk);
        localStorage.removeItem('autoMarkedDays_' + qk);
        localStorage.removeItem('leaveDays_' + qk);
    });
    localStorage.removeItem('oatCurrentQuarter');
    localStorage.removeItem('oatSettings');
    localStorage.removeItem('autoMarkLog');
    localStorage.removeItem('oatOnboarded');
    localStorage.removeItem('oatScriptActive');
    localStorage.removeItem('oatWifiConfirmedDate');
    localStorage.removeItem('oatScriptVersion');
    localStorage.removeItem('oatTheme');
    localStorage.removeItem('oatUserName');
    localStorage.removeItem('oatUpdateDismissed');
    localStorage.removeItem('oatAutoMarkCleaned');
    localStorage.removeItem('oat-nf-dismissed');
    // Birthday "seen" markers accumulate one key per day — collect then remove
    // (removing while iterating would shift the indices).
    const bdayKeys = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf('oatBdaySeen_') === 0) bdayKeys.push(k);
    }
    bdayKeys.forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('oatPopupDismissed');

    // Forget the backup file connection, and wait for it before reloading: a
    // half-finished delete left the handle behind, and the next visit treated
    // the emptied browser as current. (The file itself is left alone.)
    try { await idbDel('backupHandle'); } catch (e) { /* no IndexedDB */ }
    alert('OAT browser data deleted. The page will reload now.');
    window.location.href = window.location.pathname + '?newuser=true';
}

// ── Backup: export, restore, auto-backup file ────────────────────
// Everything OAT knows lives in this browser's localStorage, which "Clear
// browsing data → cookies and site data" deletes with no undo. A backup is a
// plain JSON file of those keys. Restoring MERGES — it only adds what is
// missing and never removes anything — so restoring an older file after the
// script has already refilled some days can't lose either.
const BACKUP_KEY_RE = /^(officeDays|autoMarkedDays|leaveDays)_Q\d$|^autoMarkLog$|^oat/;
const BACKUP_SKIP_RE = /^oatBdaySeen_|^oatBackupLastSaved$|^oatBackupLastHash$|^oatCurrentQuarter$/;
const DAY_MAP_RE = /^(officeDays|autoMarkedDays|leaveDays)_(Q\d)$/;

function collectBackupData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && BACKUP_KEY_RE.test(k) && !BACKUP_SKIP_RE.test(k)) data[k] = localStorage.getItem(k);
    }
    return data;
}

function countOfficeDays(data) {
    let n = 0;
    for (const k of Object.keys(data)) {
        if (/^officeDays_Q\d$/.test(k)) {
            try { n += Object.keys(JSON.parse(data[k]) || {}).length; } catch (e) { /* skip */ }
        }
    }
    return n;
}

function buildBackup() {
    const data = collectBackupData();
    const sortedData = {};
    Object.keys(data).sort().forEach(k => { sortedData[k] = data[k]; });
    return { app: 'OAT', backupVersion: 1, savedAt: new Date().toISOString(),
             officeDays: countOfficeDays(sortedData), data: sortedData };
}

function exportBackup() {
    const json = JSON.stringify(buildBackup(), null, 1);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `oat-backup-${getTodayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showNotification('💾 Backup downloaded. Keep it somewhere safe, e.g. OneDrive.', 'success');
}

// Parse and validate a backup file's text. Returns { data, savedAt } or throws.
function parseBackup(text) {
    let b;
    try { b = JSON.parse(text); } catch (e) { throw new Error('This file is not valid JSON.'); }
    if (!b || b.app !== 'OAT' || typeof b.data !== 'object' || b.data === null || Array.isArray(b.data)) {
        throw new Error('This is not an OAT backup file.');
    }
    const data = {};
    for (const [k, v] of Object.entries(b.data)) {
        if (typeof v === 'string' && BACKUP_KEY_RE.test(k) && !BACKUP_SKIP_RE.test(k)) data[k] = v;
    }
    return { data, savedAt: b.savedAt || null };
}

// Merge a backup into localStorage. Adds only; returns counts of what was added.
function mergeBackup(data) {
    const added = { office: 0, leave: 0, other: 0 };
    const parse = (s, fb) => { try { const v = JSON.parse(s); return (v && typeof v === 'object') ? v : fb; } catch (e) { return fb; } };
    const quarters = new Set();
    for (const [k, v] of Object.entries(data)) {
        const m = DAY_MAP_RE.exec(k);
        if (m) {
            const local = readJSON(k, {});
            const incoming = parse(v, {});
            for (const d of Object.keys(incoming)) {
                if (incoming[d] && !local[d]) {
                    local[d] = true;
                    if (m[1] === 'officeDays') added.office++;
                    if (m[1] === 'leaveDays') added.leave++;
                }
            }
            localStorage.setItem(k, JSON.stringify(local));
            quarters.add(m[2]);
        } else if (k === 'autoMarkLog' || k === 'oatRemovedAutoDays') {
            if (k === 'autoMarkLog') {
                const local = readJSON(k, []);
                const merged = local.concat(parse(v, []).filter(e => local.indexOf(e) === -1)).slice(0, 120);
                localStorage.setItem(k, JSON.stringify(merged));
            } else {
                localStorage.setItem(k, JSON.stringify(Object.assign({}, parse(v, {}), readJSON(k, {}))));
            }
        } else if (localStorage.getItem(k) === null) {
            localStorage.setItem(k, v);   // settings, name, onboarding, script info: only if missing
            added.other++;
        }
    }
    // Keep each quarter consistent: an office day beats leave on the same date,
    // and an auto flag only stands on an office day.
    quarters.forEach(qk => {
        const office = readJSON('officeDays_' + qk, {}), auto = readJSON('autoMarkedDays_' + qk, {}), leave = readJSON('leaveDays_' + qk, {});
        Object.keys(leave).forEach(d => { if (office[d]) delete leave[d]; });
        Object.keys(auto).forEach(d => { if (!office[d]) delete auto[d]; });
        localStorage.setItem('leaveDays_' + qk, JSON.stringify(leave));
        localStorage.setItem('autoMarkedDays_' + qk, JSON.stringify(auto));
    });
    return added;
}

function applyRestoredState() {
    reloadState();
    settings = readJSON('oatSettings', Object.assign({}, DEFAULT_SETTINGS));
    settings.wifiSSID = OFFICE_WIFI_SSID;
    syncSettingsCheckboxes();
    initTheme();
    showUserGreeting();
    renderCalendars();
    if (localStorage.getItem('oatOnboarded')) {
        const ob = document.getElementById('onboardOverlay');
        if (ob) ob.style.display = 'none';
        stopSetupVerificationListener();
    }
}

function restoreBackupText(text) {
    let parsed;
    try { parsed = parseBackup(text); } catch (e) { showNotification('⚠️ ' + e.message, 'info'); return null; }
    const when = parsed.savedAt ? new Date(parsed.savedAt).toLocaleString() : 'an unknown date';
    const n = countOfficeDays(parsed.data);
    if (!confirm(`Restore from the backup saved ${when} (${n} office day${n === 1 ? '' : 's'})?\n\nThis only ADDS missing days and settings — nothing you have now is removed.`)) return null;
    const added = mergeBackup(parsed.data);
    applyRestoredState();
    showNotification(`♻️ Restored from backup: +${added.office} office day${added.office === 1 ? '' : 's'}, +${added.leave} leave day${added.leave === 1 ? '' : 's'}.`, 'success');
    return added;
}

function pickBackupToRestore() {
    const input = document.getElementById('backupFileInput');
    if (input) { input.value = ''; input.click(); }
}

function onBackupFileChosen(input) {
    const f = input.files && input.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { showNotification('⚠️ That file is too large to be an OAT backup.', 'info'); return; }
    const r = new FileReader();
    r.onload = () => restoreBackupText(String(r.result));
    r.readAsText(f);
}

// ── Auto-backup to a file (Chrome / Edge: File System Access API) ──
// The user picks a file once (ideally in OneDrive); OAT rewrites it after every
// change. The file handle is kept in IndexedDB — which a browser wipe also
// clears, but the FILE survives, and Restore reads it back.
let _backupHandle = null;
const BACKUP_GUARD_MISSING = 3;
let _backupGuardMissing = 0;

// Office + leave days present in `fileData` but absent from `browserData`.
function backupDaysMissingFrom(fileData, browserData) {
    let n = 0;
    for (const [k, v] of Object.entries(fileData)) {
        if (!/^(officeDays|leaveDays)_Q\d$/.test(k)) continue;
        let f = {}, b = {};
        try { f = JSON.parse(v) || {}; } catch (e) { f = {}; }
        try { b = JSON.parse(browserData[k] || '{}') || {}; } catch (e) { b = {}; }
        Object.keys(f).forEach(d => { if (f[d] && !b[d]) n++; });
    }
    return n;
}
let _backupState = 'checking';     // checking | off | on | paused | guard | unsupported
let _backupLastJSON = '';

function autoBackupSupported() { return typeof window.showSaveFilePicker === 'function'; }

function idbOpen() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('no IndexedDB')); return; }
        const req = indexedDB.open('oat', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
function idbGet(key) {
    return idbOpen().then(db => new Promise((res, rej) => {
        const r = db.transaction('kv').objectStore('kv').get(key);
        r.onsuccess = () => { db.close(); res(r.result); }; r.onerror = () => { db.close(); rej(r.error); };
    }));
}
function idbSet(key, val) {
    return idbOpen().then(db => new Promise((res, rej) => {
        const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(val, key);
        t.oncomplete = () => { db.close(); res(); }; t.onerror = () => { db.close(); rej(t.error); };
    }));
}
function idbDel(key) {
    return idbOpen().then(db => new Promise((res, rej) => {
        const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(key);
        t.oncomplete = () => { db.close(); res(); }; t.onerror = () => { db.close(); rej(t.error); };
    }));
}

function setBackupState(s, detail) {
    _backupState = s;
    const el = document.getElementById('autoBackupStatus');
    const btn = document.getElementById('autoBackupBtn');
    const off = document.getElementById('autoBackupOffBtn');
    if (!el || !btn) { renderBackupPrompt(); return; }
    const last = localStorage.getItem('oatBackupLastSaved');
    const lastTxt = last ? ` · last saved ${new Date(last).toLocaleString()}` : '';
    const name = _backupHandle && _backupHandle.name ? ` to <strong>${escapeAttr(_backupHandle.name)}</strong>` : '';
    const msg = {
        checking: 'Checking auto-backup…',
        unsupported: 'Auto-backup needs Chrome or Edge. Use Export backup instead.',
        off:     'Off. Turn it on to keep a copy that survives clearing your browser — save it in OneDrive, in a folder called OAT.',
        on:      `✅ On — saving${name}${lastTxt}`,
        paused:  `⏸️ Paused — the browser needs your OK to keep writing${name}. Click Resume and choose “Allow on every visit” so it doesn't ask again.`,
        guard:   `⚠️ Paused — your backup file has ${_backupGuardMissing} day${_backupGuardMissing === 1 ? '' : 's'} this browser doesn't, so it was NOT overwritten. Restore them, or keep this browser's data if you removed them on purpose.`,
    }[s];
    el.innerHTML = msg + (detail ? ' ' + escapeAttr(detail) : '');
    btn.style.display = (s === 'unsupported' || s === 'on' || s === 'checking') ? 'none' : '';
    btn.textContent = s === 'off' ? '💾 Turn on auto-backup' : s === 'guard' ? '♻️ Restore from this backup' : '▶️ Resume auto-backup';
    if (off) off.style.display = (s === 'on' || s === 'paused' || s === 'guard') ? '' : 'none';
    const keep = document.getElementById('autoBackupKeepBtn');
    if (keep) keep.style.display = s === 'guard' ? '' : 'none';
    renderBackupPrompt();
}

// ── Auto-backup prompt ──
// A website can't start writing a file by itself: the person has to pick it
// once. So the main page asks, once, in Chrome/Edge — only after onboarding
// and once there is data worth keeping. "Not now" hides it for 30 days. The
// same slot shows the two states that need a click: paused (browser wants
// permission again) and guard (backup has data this browser lost).
const BACKUP_PROMPT_SNOOZE_DAYS = 30;

function renderBackupPrompt() {
    // Paused is common (Chrome takes write permission back on restart unless
    // "Allow on every visit" was chosen), so it gets a small header chip, not
    // a card that nags on every visit. The OK is asked for only when there is
    // a hand-made change to save — see scheduleAutoBackup.
    const chip = document.getElementById('backupPausedChip');
    if (chip) chip.style.display = (_backupState === 'paused' && localStorage.getItem('oatOnboarded')) ? 'inline-flex' : 'none';
    const el = document.getElementById('backupPromptC');
    if (!el) return;
    const hide = () => { el.style.display = 'none'; el.innerHTML = ''; };
    if (!localStorage.getItem('oatOnboarded')) return hide();
    let html = '';
    if (_backupState === 'guard') {
        html = `<span>⚠️ Your backup file has <strong>${_backupGuardMissing} day${_backupGuardMissing === 1 ? '' : 's'}</strong> this browser doesn't — it was not overwritten.</span>
                <span class="backup-prompt-actions">
                    <button class="backup-prompt-btn primary" onclick="autoBackupButton()">♻️ Restore them</button>
                    <button class="backup-prompt-btn" onclick="keepBrowserDataOverBackup()">I removed them on purpose</button>
                </span>`;
    } else if (_backupState === 'off') {
        const snoozed = localStorage.getItem('oatBackupPromptDismissed');
        if (snoozed && (Date.now() - new Date(snoozed).getTime()) < BACKUP_PROMPT_SNOOZE_DAYS * 86400000) return hide();
        if (countOfficeDays(collectBackupData()) === 0) return hide();   // nothing to protect yet
        html = `<span>💾 <strong>Protect your attendance data.</strong> OAT keeps it only in this browser, so clearing browsing data erases it. Save an automatic backup file — in the dialog, pick <strong>OneDrive</strong> and make a folder called <strong>OAT</strong>.</span>
                <span class="backup-prompt-actions">
                    <button class="backup-prompt-btn primary" onclick="autoBackupButton()">💾 Turn on auto-backup</button>
                    <button class="backup-prompt-btn" onclick="dismissBackupPrompt()">Not now</button>
                </span>`;
    } else {
        return hide();
    }
    el.innerHTML = `<div class="backup-prompt">${html}</div>`;
    el.style.display = 'block';
}

function dismissBackupPrompt() {
    localStorage.setItem('oatBackupPromptDismissed', new Date().toISOString());
    renderBackupPrompt();
}

async function writeAutoBackup(force) {
    if (!_backupHandle) return false;
    try {
        const perm = await _backupHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') { setBackupState('paused'); return false; }
        const backup = buildBackup();
        // Never let a write lose data. If the file holds office/leave days this
        // browser no longer has, the browser was probably wiped (the script's
        // record may already have put a few days back, so "empty" alone was
        // not enough of a test). One or two missing = an ordinary unmark; three
        // or more, or an empty browser = stop and offer Restore / Keep.
        if (!force) {
            let existing = null;
            try { existing = parseBackup(await (await _backupHandle.getFile()).text()).data; } catch (e) { existing = null; }
            if (existing) {
                const missing = backupDaysMissingFrom(existing, backup.data);
                if (missing >= BACKUP_GUARD_MISSING || (missing > 0 && backup.officeDays === 0)) {
                    _backupGuardMissing = missing;
                    setBackupState('guard');
                    return false;
                }
            }
        }
        const compare = JSON.stringify(backup.data);
        if (!force && compare === _backupLastJSON) { setBackupState('on'); return true; }
        const w = await _backupHandle.createWritable();
        await w.write(JSON.stringify(backup, null, 1));
        await w.close();
        _backupLastJSON = compare;
        localStorage.setItem('oatBackupLastSaved', new Date().toISOString());
        localStorage.setItem('oatBackupLastHash', backupUserDataHash());
        setBackupState('on');
        return true;
    } catch (e) {
        if (e && e.name === 'NotFoundError') {
            // File moved, renamed or deleted (e.g. in OneDrive): forget it.
            _backupHandle = null;
            idbDel('backupHandle').catch(() => {});
            setBackupState('off', '(the backup file was moved or deleted — turn it on again to pick a file)');
            return false;
        }
        setBackupState('paused', '(' + (e && e.message ? e.message : 'write failed') + ')');
        return false;
    }
}

// Called after every repaint (renderCalendars). Writes straight away — the
// tab the WiFi script opens is often closed within a second or two, and a
// delayed save was lost with it. Writes run one at a time (a change during a
// write triggers one more), and a repaint with no data change writes nothing.
// Short fingerprint of the backed-up data (so "is there anything new to save?"
// survives a reload without reading the file, which also needs permission).
function backupHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return h.toString(36) + ':' + str.length;
}

// What the user edits by hand: days, leave, settings, name. Script bookkeeping
// (last run, log) is left out so an auto-mark alone never triggers a popup.
function backupUserDataHash() {
    const d = collectBackupData(), keep = {};
    Object.keys(d).sort().forEach(k => {
        if (DAY_MAP_RE.test(k) || k === 'oatSettings' || k === 'oatUserName' || k === 'oatRemovedAutoDays') keep[k] = d[k];
    });
    return backupHash(JSON.stringify(keep));
}

let _backupAskedThisSession = false;
let _backupSeenHash = null;   // user data as of the previous repaint
let _backupWriting = null, _backupAgain = false;
function scheduleAutoBackup() {
    if (!_backupHandle || _backupState === 'guard') return;
    const nowHash = backupUserDataHash();
    const changedSinceLastRepaint = _backupSeenHash !== null && nowHash !== _backupSeenHash;
    _backupSeenHash = nowHash;
    if (_backupState === 'paused') {
        // Chrome only shows its permission popup in response to a click. A
        // repaint caused by the user's own click (marking a day, saving leave)
        // carries that click, so ask then — once per session, and only if the
        // change isn't in the file yet. Auto-marks need no ask: the script's
        // record already protects them.
        const clicked = navigator.userActivation ? navigator.userActivation.isActive : false;
        if (!clicked || !changedSinceLastRepaint || _backupAskedThisSession) return;
        if (nowHash === localStorage.getItem('oatBackupLastHash')) return;   // already in the file
        _backupAskedThisSession = true;
        _backupHandle.requestPermission({ mode: 'readwrite' })
            .then(p => { if (p === 'granted') writeAutoBackup(false); })
            .catch(() => {});
        return;
    }
    if (_backupWriting) { _backupAgain = true; return; }
    _backupWriting = writeAutoBackup(false).finally(() => {
        _backupWriting = null;
        if (_backupAgain) { _backupAgain = false; scheduleAutoBackup(); }
    });
}

async function autoBackupButton() {
    try {
        if (_backupState === 'off') {
            // id: Chrome remembers the folder chosen for OAT backups and opens
            // there next time; startIn only applies the very first time.
            _backupHandle = await window.showSaveFilePicker({
                id: 'oat-backup',
                startIn: 'documents',
                suggestedName: 'oat-backup.json',
                types: [{ description: 'OAT backup', accept: { 'application/json': ['.json'] } }],
            });
            try { await idbSet('backupHandle', _backupHandle); } catch (e) { /* kept for this visit only */ }
            // Picking an EXISTING backup is how people reconnect after a wipe —
            // and writing straight away replaced it with the near-empty browser.
            // Merge whatever the file holds first (merge only adds), then write.
            let merged = null;
            try {
                const existing = await (await _backupHandle.getFile()).text();
                if (existing) {
                    const parsed = parseBackup(existing);
                    if (countOfficeDays(parsed.data) > 0) { merged = mergeBackup(parsed.data); applyRestoredState(); }
                }
            } catch (e) { /* new or non-OAT file: nothing to merge */ }
            const ok = await writeAutoBackup(true);
            if (!ok) { showNotification('⚠️ Auto-backup could not save to that file yet — see ⚙️ Settings → 💾 Backup.', 'info'); return; }
            showNotification(merged
                ? `💾 Auto-backup is on · ♻️ that file already had a backup, so it was merged in first (+${merged.office} office day${merged.office === 1 ? '' : 's'}, +${merged.leave} leave).`
                : '💾 Auto-backup is on. If the browser later asks to let OAT edit this file, choose “Allow on every visit”.', 'success');
        } else if (_backupState === 'guard') {
            const text = await (await _backupHandle.getFile()).text();
            if (restoreBackupText(text)) { setBackupState('on'); await writeAutoBackup(false); }
        } else {
            _backupAskedThisSession = true;
            const perm = await _backupHandle.requestPermission({ mode: 'readwrite' });
            if (perm === 'granted') await writeAutoBackup(false);
        }
    } catch (e) {
        if (e && e.name === 'AbortError') return;   // user closed the picker
        showNotification('⚠️ Auto-backup: ' + (e && e.message ? e.message : 'could not open the file'), 'info');
    }
}

// Guard override: the user removed those days on purpose (e.g. Reset All).
async function keepBrowserDataOverBackup() {
    if (!_backupHandle) return;
    const n = countOfficeDays(collectBackupData());
    if (!confirm(`Replace the backup file with what this browser has now (${n} office day${n === 1 ? '' : 's'})?\n\nThe ${_backupGuardMissing} day${_backupGuardMissing === 1 ? '' : 's'} only in the backup will be gone from it.`)) return;
    try {
        if ((await _backupHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
            if ((await _backupHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
        }
    } catch (e) { return; }
    if (await writeAutoBackup(true)) showNotification('💾 Backup updated to match this browser.', 'success');
}

async function turnOffAutoBackup() {
    _backupHandle = null;
    try { await idbDel('backupHandle'); } catch (e) { /* ignore */ }
    setBackupState('off');
    showNotification('Auto-backup turned off. The backup file itself is left as it is.', 'info');
}

async function initAutoBackup() {
    if (!autoBackupSupported()) { setBackupState('unsupported'); return; }
    try { _backupHandle = (await idbGet('backupHandle')) || null; } catch (e) { _backupHandle = null; }
    if (!_backupHandle) { setBackupState('off'); return; }
    await writeAutoBackup(false);
    _backupSeenHash = backupUserDataHash();   // baseline: later changes are compared to this
}

// ── Diagnostic Panel ─────────────────────────────────────
function toggleDiagnostic() {
    const panel = document.getElementById('diagPanel');
    if (!panel) return;
    const open = panel.style.display === 'none';
    panel.style.display = open ? 'block' : 'none';
    if (open) renderDiagnostic();
}

function renderDiagnostic() {
    const os = detectOS();
    const scriptActive   = localStorage.getItem('oatScriptActive');
    const scriptVer      = localStorage.getItem('oatScriptVersion');
    const lastRun        = scriptActive ? new Date(scriptActive) : null;
    const now            = new Date();
    const daysSinceRun   = lastRun ? Math.floor((now - lastRun) / 86400000) : null;
    const autoEnabled    = settings.autoMarkEnabled !== false;
    const totalAutoMarks = autoMarkCount();
    const recentLog      = autoMarkLog.slice(0, 3);

    // ── Status rows ──
    const rows = [];

    // OS
    rows.push(diagRow(os === 'mac' ? '🍎' : os === 'windows' ? '🪟' : '💻',
        'OS detected', os === 'mac' ? 'macOS' : os === 'windows' ? 'Windows' : os, 'ok'));

    // Script ever ran
    if (lastRun) {
        const status = daysSinceRun === 0 ? 'ok' : daysSinceRun <= 3 ? 'warn' : 'err';
        rows.push(diagRow('📡', 'Last script run',
            daysSinceRun === 0 ? 'Today ✓' : `${daysSinceRun} day${daysSinceRun > 1 ? 's' : ''} ago`, status));
    } else {
        rows.push(diagRow('📡', 'Last script run', 'Never — script may not be installed', 'err'));
    }

    // Script version
    if (scriptVer) {
        const ok = cmpVersion(scriptVer, REQUIRED_SCRIPT_VERSION) >= 0;
        const label = scriptVer === 'legacy'
            ? `Pre-v${REQUIRED_SCRIPT_VERSION} ⚠ (update script)`
            : `v${scriptVer}${ok ? ' ✓ (current)' : ` ⚠ (need v${REQUIRED_SCRIPT_VERSION})`}`;
        rows.push(diagRow('🔢', 'Script version', label, ok ? 'ok' : 'warn'));
    } else {
        rows.push(diagRow('🔢', 'Script version', `Unknown — script not yet run`, 'warn'));
    }

    // Auto-mark enabled
    rows.push(diagRow(autoEnabled ? '✅' : '⏸️', 'Auto-mark setting',
        autoEnabled ? 'Enabled' : 'Paused (disabled in settings)', autoEnabled ? 'ok' : 'warn'));

    // Total auto-marks this quarter
    rows.push(diagRow('📅', 'Auto-marks this quarter', `${totalAutoMarks} day${totalAutoMarks !== 1 ? 's' : ''}`,
        totalAutoMarks > 0 ? 'ok' : 'warn'));

    // Recent log
    if (recentLog.length > 0) {
        rows.push(diagRow('📋', 'Recent activity', recentLog[0], 'ok'));
    }

    document.getElementById('diagStatus').innerHTML =
        `<div class="diag-rows">${rows.join('')}</div>`;

    // ── Reinstall command ──
    // Same host as the documented install command. This used to point at
    // raw.githubusercontent.com — a second domain for the same file, and the
    // one more likely to be blocked by a corporate proxy.
    const RAW = 'https://tripathigaurav.github.io/OAT';
    let cmd = '', hint = '', openLabel = '';
    if (os === 'mac') {
        cmd = `curl -sL ${RAW}/install-mac.command | bash`;
        hint = 'Run in Terminal (Spotlight → Terminal)';
        openLabel = 'Open Terminal';
    } else if (os === 'windows') {
        cmd = `powershell -ExecutionPolicy Bypass -Command "irm ${RAW}/install-win.ps1 | iex"`;
        hint = 'Run via Win+R → paste → Enter  (bypasses execution policy)';
        openLabel = 'Open PowerShell';
    } else {
        cmd = `# Download install-mac.command or install-win.ps1 from the repo`;
        hint = 'OS not detected — download the installer manually';
    }

    const cmdEl  = document.getElementById('diagCmd');
    const hintEl = document.getElementById('diagHint');
    if (cmdEl)  cmdEl.textContent  = cmd;
    if (hintEl) hintEl.textContent = hint;

    // Store for copy
    window._diagCmd = cmd;
}

function diagRow(icon, label, value, status) {
    const color = status === 'ok' ? '#ADDB67' : status === 'warn' ? '#ECC48D' : '#FF6363';
    return `<div class="diag-row">
        <span class="diag-icon">${icon}</span>
        <span class="diag-key">${label}</span>
        <span class="diag-val" style="color:${color}">${value}</span>
    </div>`;
}

function copyDiagCmd() {
    const cmd = window._diagCmd || document.getElementById('diagCmd').textContent;
    navigator.clipboard.writeText(cmd).then(() => {
        const btn = document.getElementById('diagCopyBtn');
        if (btn) { btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = 'Copy'; }, 2000); }
    });
}

function renderAutoMarkLog() {
    const logEl = document.getElementById('autoMarkLog');
    if (autoMarkLog.length === 0) {
        logEl.textContent = 'No auto-marks yet.';
    } else {
        // Use textContent per entry to prevent XSS
        logEl.innerHTML = '';
        autoMarkLog.forEach(entry => {
            const div = document.createElement('div');
            div.textContent = entry;
            logEl.appendChild(div);
        });
    }
}

// Toggle day selection
function toggleDay(dateStr) {
    reloadState();   // another tab may have written since this one loaded
    // Block future dates
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const clickedDate = new Date(dateStr + 'T00:00:00');
    if (clickedDate > today) {
        showNotification('⛔ Cannot mark future dates. Come back on that day!', 'info');
        return;
    }
    // Block weekends and holidays unless the off-day setting is on
    if (isOffDayBlocked(dateStr)) {
        const what = isHoliday(dateStr) ? 'Holiday' : 'Weekend';
        showNotification(`⛔ ${what} marking is off. Turn on "Allow marking attendance on weekends & holidays" in ⚙️ Settings.`, 'info');
        return;
    }
    const isToday = dateStr === getTodayStr();
    // On leave: replace it with an office day in one step. This used to take
    // two rounds (Remove Leave?, then click again, Mark Office Day?), while the
    // WiFi auto-mark and Mark Today did the same change silently in one.
    // Removing leave without marking stays in the 🌴 leave manager.
    if (leaveDays[dateStr] && !checkedDays[dateStr]) {
        showConfirm({
            icon: '🌴',
            title: 'Replace Leave with Office Day?',
            body: `${dateStr} is marked as leave. Mark it as an office day instead? (To just remove the leave, use 🌴 Leave.)`,
            confirmText: 'Mark Office Day', cancelText: 'Keep Leave', type: 'warn',
            onConfirm: () => {
                if (isToday) { rescanToday(); return; }   // removes leave too
                reloadState();   // dialog may have sat open while another tab wrote
                delete leaveDays[dateStr];
                saveLeaveDays();
                checkedDays[dateStr] = true;
                localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
                renderCalendars();
                showNotification(`✅ ${dateStr} is now an office day (leave removed).`, 'success');
            }
        });
        return;
    }
    if (checkedDays[dateStr]) {
        const wasAuto = !!autoMarkedDays[dateStr];
        if (wasAuto && settings.allowAutoMarkEdit !== true) {
            showNotification('🔒 This day was auto-marked via office WiFi. Enable "Allow editing auto-marked days" in ⚙️ Settings to change it.', 'info');
            return;
        }
        showConfirm({
            icon: wasAuto ? '🔓' : '🗑️',
            title: wasAuto ? 'Remove WiFi-Verified Day?' : 'Remove Attendance?',
            body: wasAuto
                ? `${dateStr} was auto-marked because your laptop was on office WiFi. Removing it drops the WiFi verification — ` +
                  (isToday && localStorage.getItem('oatWifiConfirmedDate') === dateStr
                      ? 'marking it again today still counts as WiFi verified, since office WiFi confirmed you today.'
                      : 'marking it again will count as a manual mark.')
                : `Remove your office day mark for ${dateStr}?`,
            confirmText: 'Remove', cancelText: 'Keep', type: 'danger',
            onConfirm: () => {
                reloadState();   // dialog may have sat open while another tab wrote
                delete checkedDays[dateStr];
                // Clear the auto flag too, or the day stays locked while unmarked
                if (wasAuto) delete autoMarkedDays[dateStr];
                localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
                localStorage.setItem(qKey('autoMarkedDays'), JSON.stringify(autoMarkedDays));
                if (wasAuto) {
                    // Remember it, so the script's record can't put it back
                    const removedAuto = readJSON('oatRemovedAutoDays', {});
                    removedAuto[dateStr] = true;
                    localStorage.setItem('oatRemovedAutoDays', JSON.stringify(removedAuto));
                    const logEntry = `${new Date().toLocaleString()} — Removed auto-mark for ${dateStr} (manual override)`;
                    autoMarkLog.unshift(logEntry);
                    if (autoMarkLog.length > 120) autoMarkLog.pop();
                    localStorage.setItem('autoMarkLog', JSON.stringify(autoMarkLog));
                }
                renderCalendars();
            }
        });
    } else {
        showConfirm({
            icon: '✅',
            title: 'Mark Office Day?',
            body: `Mark ${dateStr} as an office day?`,
            confirmText: 'Mark It', cancelText: 'Cancel', type: 'success',
            onConfirm: () => {
                // Today goes through Mark Today's rules, so clicking the cell
                // and pressing 📡 Mark Today give the same result: WiFi
                // verified if the office WiFi confirmed you today, manual if
                // not. The cell used to always record a manual mark.
                if (isToday) { rescanToday(); return; }
                reloadState();   // dialog may have sat open while another tab wrote
                checkedDays[dateStr] = true;
                localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
                localStorage.setItem(qKey('autoMarkedDays'), JSON.stringify(autoMarkedDays));
                renderCalendars();
            }
        });
    }
}

// Reset only manual selections (auto-marked days are preserved)
function resetAll() {
    reloadState();   // another tab may have written since this one loaded
    const autoDates = autoMarkDates();
    const autoCount = autoDates.length;
    const manualCount = Object.keys(checkedDays).filter(d => !autoMarkedDays[d]).length;
    const leaveCount = Object.keys(leaveDays).length;
    if (manualCount === 0 && leaveCount === 0) {
        showNotification('Nothing to reset — all marked days are WiFi auto-marks (locked).', 'info');
        return;
    }
    const extra = leaveCount > 0 ? ` + ${leaveCount} leave day(s)` : '';
    const preservedNote = autoCount > 0 ? ` ${autoCount} WiFi auto-mark(s) will be preserved.` : '';
    showConfirm({
        icon: '🔄',
        title: 'Reset Manual Marks?',
        body: `Clear ${manualCount} manually marked day(s)${extra}.${preservedNote}`,
        confirmText: 'Reset', cancelText: 'Cancel', type: 'danger',
        onConfirm: () => {
            reloadState();   // dialog may have sat open while another tab wrote
            const preserved = {};
            for (const d of autoDates) { preserved[d] = true; }
            checkedDays = preserved;
            leaveDays = {};
            localStorage.setItem(qKey('officeDays'), JSON.stringify(checkedDays));
            saveLeaveDays();
            renderCalendars();
            showNotification(`🔄 Reset ${manualCount} manual mark(s)${leaveCount > 0 ? ` + ${leaveCount} leave(s)` : ''}. ${autoCount} auto-mark(s) preserved.`, 'success');
        }
    });
}

// Render calendars
function renderCalendars() {
    const container = document.getElementById('calendars');
    container.innerHTML = '';

    const months = getMonthsForQuarter(getQ());
    let totalWorkDays = 0;
    let totalOfficeDays = 0;
    let totalLeaveDays = 0;

    // Auto-marks are locked unless the user opts into editing them
    const autoEditable = settings.allowAutoMarkEdit === true;
    const autoTip = autoEditable
        ? '🤖 Auto-marked (WiFi verified) — click to remove'
        : '🔒 Auto-marked (WiFi verified)';

    months.forEach(m => {
        const card = document.createElement('div');
        card.className = 'month-card';
        card.dataset.month = m.month;

        const daysInMonth = new Date(m.year, m.month + 1, 0).getDate();
        const firstDay = new Date(m.year, m.month, 1).getDay();
        const startDay = firstDay === 0 ? 6 : firstDay - 1;

        let monthWorkDays = 0;
        let monthOfficeDays = 0;
        let monthHolidays = 0;
        let monthLeaveDays = 0;
        let monthPendingDays = 0;   // weekdays from today on, not yet marked, not on leave
        let monthDaysAhead = 0;     // weekdays from today on (0 = month is over)

        let daysHTML = '';

        for (let i = 0; i < startDay; i++) {
            daysHTML += `<div class="day-cell empty"></div>`;
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(m.year, m.month, day);
            const dateStr = formatDate(m.year, m.month, day);
            const dayOfWeek = date.getDay();
            const inRange = isInRange(date);
            const holiday = isHoliday(dateStr);
            const isSaturday = dayOfWeek === 6;
            const isSunday = dayOfWeek === 0;
            const isWeekend = isSaturday || isSunday;
            const checked = checkedDays[dateStr];
            const onLeave = leaveDays[dateStr] && !checked;
            const bdayPeople = getBirthdayPeople(dateStr);

            let cellClass = 'day-cell';

            if (!inRange) {
                cellClass += ' before-range';
            } else if (holiday) {
                cellClass += ' holiday';
                monthHolidays++;
                // A holiday you came in on counts like any office day.
                // Previously a marked holiday rendered as a plain holiday and
                // was silently left out of the total.
                if (checked) {
                    cellClass += autoMarkedDays[dateStr] ? ' auto-checked' : ' checked';
                    monthOfficeDays++; totalOfficeDays++;
                }
            } else if (isSaturday) {
                cellClass += ' saturday';
                if (inRange && checked) {
                    cellClass += autoMarkedDays[dateStr] ? ' auto-checked' : ' checked';
                    monthOfficeDays++; totalOfficeDays++;
                }
            } else if (isSunday) {
                cellClass += ' sunday';
                if (inRange && checked) {
                    cellClass += autoMarkedDays[dateStr] ? ' auto-checked' : ' checked';
                    monthOfficeDays++; totalOfficeDays++;
                }
            } else {
                cellClass += ' weekday';
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                if (date > today) {
                    cellClass += ' future';
                } else if (date.getTime() === today.getTime()) {
                    cellClass += ' today-cell';
                }
                monthWorkDays++;
                totalWorkDays++;
                if (date >= today) {
                    monthDaysAhead++;
                    if (!checked && !onLeave) monthPendingDays++;
                }
                if (checked) {
                    if (autoMarkedDays[dateStr]) {
                        cellClass += ' auto-checked';
                    } else {
                        cellClass += ' checked';
                    }
                    monthOfficeDays++;
                    totalOfficeDays++;
                } else if (onLeave) {
                    cellClass += ' leave';
                    monthLeaveDays++;
                    totalLeaveDays++;
                }
            }

            // Build tooltip
            let tooltip = '';
            if (holiday) {
                const hn = `🎉 ${getHolidayName(dateStr)}`;
                const _t0 = new Date(); _t0.setHours(0, 0, 0, 0);
                if (checked) {
                    tooltip = `${hn}\n${autoMarkedDays[dateStr] ? autoTip : '✅ Came in on a holiday (click to remove)'}`;
                } else if (offDaysAllowed() && inRange && date <= _t0) {
                    tooltip = `${hn}\nCame in? Click to mark`;
                } else {
                    tooltip = hn;
                }
            } else if (isSaturday || isSunday) {
                if (checked) {
                    tooltip = autoMarkedDays[dateStr] ? autoTip : '✅ Weekend office day (click to remove)';
                } else if (offDaysAllowed() && inRange) {
                    const _tdn = new Date(); _tdn.setHours(0,0,0,0);
                    tooltip = date > _tdn ? '' : 'Weekend — click to mark';
                } else {
                    tooltip = 'Weekend';
                }
            } else if (inRange) {
                const today2 = new Date();
                today2.setHours(0, 0, 0, 0);
                if (date > today2) {
                    tooltip = onLeave ? '🌴 Leave/PTO (planned)' : '';
                } else if (checked) {
                    tooltip = autoMarkedDays[dateStr] ? autoTip : '✅ Office day (click to remove)';
                } else if (onLeave) {
                    tooltip = '🌴 Leave/PTO';
                } else {
                    tooltip = 'Workday (not marked)';
                }
            }

            // Weekend cells stay clickable even when the toggle is off, so
            // toggleDay() can explain why nothing happened. Previously the
            // onclick was omitted entirely and a click was a silent no-op —
            // the "enable it in Settings" message was unreachable from the UI.
            // Holidays are clickable now too: with off-days allowed they can be
            // marked, and when not, toggleDay() explains why instead of a click
            // silently doing nothing.
            const clickHandler = !inRange ? '' : `onclick="toggleDay('${dateStr}')"`;
            if (bdayPeople.length > 0) cellClass += ' bday';

            // Status + birthday badges as real child elements laid out side by
            // side. They used to be ::before (🎂) and ::after (✅🤖🎉🌴), both
            // pinned to the top-right corner — so a birthday that was also an
            // office day stacked two emoji on top of each other. Using real
            // elements also frees both pseudo-elements for the tooltip, which
            // was fighting them for position.
            const badges = [];
            if (bdayPeople.length > 0) badges.push('🎂');
            // Holiday badge is independent of status, so a holiday you came in
            // on shows both 🎉 and ✅/🤖 side by side.
            if (cellClass.indexOf(' holiday') !== -1)            badges.push('🎉');
            if (cellClass.indexOf(' auto-checked') !== -1)       badges.push('🤖');
            else if (cellClass.indexOf(' checked') !== -1)       badges.push('✅');
            else if (cellClass.indexOf(' leave') !== -1)         badges.push('🌴');
            const badgeHTML = badges.length
                ? `<span class="cell-badges">${badges.map(b => `<span class="cell-badge">${b}</span>`).join('')}</span>`
                : '';
            const bdayTip = bdayPeople.length > 0 ? `🎂 ${bdayPeople.map(b => b.name).join(' & ')}` : '';
            // Newline (rendered via white-space: pre-line) rather than " | " —
            // status on one line, birthday on the next, so it stays narrow.
            const finalTooltip = bdayTip ? (tooltip ? `${tooltip}\n${bdayTip}` : bdayTip) : tooltip;
            const tipAttr = finalTooltip ? `data-tip="${escapeAttr(finalTooltip)}"` : '';

            daysHTML += `<div class="${cellClass}" ${clickHandler} ${tipAttr}>${day}${badgeHTML}</div>`;
        }

        card.dataset.monthSlot = months.indexOf(m);
        // Colours live in CSS (not inline) so body.light-mode can override them.
        const leaveHTML = monthLeaveDays > 0
            ? `<div class="summary-leaves">🌴 Leaves: <strong>${monthLeaveDays}</strong></div>`
            : '';
        // Leaves are counted on top of Working Days (they are weekdays, not
        // subtracted from it), so once someone books leave the headline number
        // overstates what they can actually attend. Show what is left in
        // brackets; hidden when there is no leave so the line stays unchanged.
        // Counted per day (today onward, not marked, not on leave) rather than
        // by subtraction: weekend/holiday office days are not Working Days, and
        // past days that were missed can no longer be attended. Hidden once
        // the month is over.
        const availHTML = (monthLeaveDays > 0 && monthDaysAhead > 0)
            ? ` <span class="summary-avail" title="Weekdays from today to month end that are not on leave and not yet marked: what's still possible this month">(<strong>${monthPendingDays}</strong> pending)</span>`
            : '';
        card.innerHTML = `
            <div class="month-title">${m.name}</div>
            <div class="day-headers">
                <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span>
                <span class="weekend-header">Sat</span>
                <span class="weekend-header">Sun</span>
            </div>
            <div class="days-grid">
                ${daysHTML}
            </div>
            <div class="month-summary">
                <div>📊 Working Days: <strong class="summary-workdays">${monthWorkDays}</strong>${availHTML}</div>
                <div class="summary-office">✅ Office: <strong>${monthOfficeDays}</strong></div>
                ${leaveHTML}
                <div class="${monthHolidays > 0 ? 'summary-holidays' : 'summary-holidays summary-holidays--none'}">🎉 Holidays: <strong>${monthHolidays > 0 ? monthHolidays : '—'}</strong></div>
            </div>
        `;

        container.appendChild(card);
    });

    // Update summary
    const remaining = Math.max(0, TARGET() - totalOfficeDays);
    const percentage = Math.min(100, Math.round((totalOfficeDays / TARGET()) * 100));

    // Legacy *Old ids removed along with their hidden markup
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setText('totalWorkDays', totalWorkDays);
    setText('totalOfficeDays', totalOfficeDays);
    setText('remainingDays', remaining);
    const leaveEl = document.getElementById('totalLeaveDays');
    if (leaveEl) leaveEl.textContent = totalLeaveDays;
    // Update target pill
    const pillTarget = document.getElementById('pillTarget');
    if (pillTarget) { const sv = pillTarget.querySelector('.stat-value'); if (sv) sv.textContent = TARGET(); }

    // Working days left in quarter (today+1 → end, excluding weekends, holidays & leaves)
    const wdLeftEl = document.getElementById('workingDaysLeft');
    if (wdLeftEl) {
        const todayMidnight = new Date(); todayMidnight.setHours(0, 0, 0, 0);
        const qStart = startDate();
        const qEnd   = endDate();
        const loopStart = todayMidnight < qStart ? new Date(qStart) : new Date(todayMidnight);
        let wdLeft = 0;
        if (todayMidnight <= qEnd) {
            for (let d = new Date(loopStart); d <= qEnd; d.setDate(d.getDate() + 1)) {
                const dow = d.getDay();
                const ds  = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
                if (dow !== 0 && dow !== 6 && !isHoliday(ds) && !leaveDays[ds] && !checkedDays[ds]) wdLeft++;
            }
        }
        wdLeftEl.textContent = wdLeft;
        // Colour: red if ≤10, amber if ≤20, blue otherwise
        const card = document.getElementById('pillWorkingLeft');
        if (card) {
            card.classList.remove('stat-card--rose', 'stat-card--amber', 'stat-card--blue');
            card.classList.add(wdLeft <= 10 ? 'stat-card--rose' : wdLeft <= 20 ? 'stat-card--amber' : 'stat-card--blue');
        }
    }

    // Update trends panel (recalculates silently, shown only when panel is open)
    updateTrendsPanel(totalOfficeDays);

    const progressBar = document.getElementById('progressBar');
    progressBar.style.width = percentage + '%';
    const progressLabel = document.getElementById('progressLabel');
    if (progressLabel) progressLabel.textContent = percentage + '%';

    const confetti = document.getElementById('confetti');
    const status = document.getElementById('targetStatus');

    if (totalOfficeDays >= TARGET()) {
        progressBar.className = 'progress-bar complete';
        confetti.style.display = 'block';
        status.innerHTML = '🏆 <strong>Target Achieved!</strong> You are a rockstar! 🌟';
        status.style.color = '#00b894';
        // Celebrate once per quarter per session — renderCalendars() runs on
        // every click, and re-launching stacked a new animation loop each time.
        if (_celebratedQuarter !== currentQKey) {
            _celebratedQuarter = currentQKey;
            launchConfettiCanvas();
        }
    } else if (totalOfficeDays >= TARGET() * 0.75) {
        _celebratedQuarter = null;
        progressBar.className = 'progress-bar';
        confetti.style.display = 'none';
        renderFlipCounter(status, remaining, '🔥 Almost there!', 'Keep pushing — you\'re so close!', '#fdcb6e');
    } else {
        _celebratedQuarter = null;
        progressBar.className = 'progress-bar';
        confetti.style.display = 'none';
        renderFlipCounter(status, remaining, 'DAYS TO GO', 'Keep showing up 💪', '#74b9ff');
    }
    // Marks change the "auto-tracking may have stopped" check, so refresh the
    // badge on every repaint rather than only at page load.
    updateSetupStatus();
    // Every data change ends in a repaint, so this is the one place that keeps
    // the auto-backup file current (debounced; skipped when nothing changed).
    scheduleAutoBackup();
    renderBackupPrompt();   // first office day makes the backup prompt worth showing
}

// ── Trends Panel ──────────────────────────────────────────
function toggleTrends() {
    const panel = document.getElementById('trendsPanel');
    if (!panel) return;
    const isOpen = panel.classList.toggle('open');
    // Draw chart when panel becomes visible (canvas needs non-zero size)
    if (isOpen) drawWeeklyChart();
}

function calculatePrediction(officeDays) {
    const target    = TARGET();
    const remaining = Math.max(0, target - officeDays);
    const months    = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    if (remaining === 0) return { text: 'Done! 🏆', status: 'done', overallRate: null, recentRate: null, wdNeeded: 0, projDate: null };

    const todayMid = new Date(); todayMid.setHours(0, 0, 0, 0);
    const qStart = startDate();
    const qEnd   = endDate();

    if (todayMid > qEnd)   return { text: 'Q ended',   status: 'risk',    overallRate: null, recentRate: null, wdNeeded: null, projDate: null };
    if (todayMid < qStart) return { text: '—',         status: 'waiting', overallRate: null, recentRate: null, wdNeeded: null, projDate: null };

    // Working days elapsed so far (qStart → today inclusive), and how many of
    // them were office days. The numerator must be weekday-only: `officeDays`
    // includes weekend marks, so pairing it with a weekday denominator gave an
    // attendance rate above 1.0 (two marked Saturdays → 15/14 = 1.07) which
    // then under-estimated the days needed and reported an optimistic date.
    let wdElapsed = 0, wdOffice = 0;
    for (let d = new Date(qStart); d <= todayMid; d.setDate(d.getDate() + 1)) {
        const dow = d.getDay(), ds = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
        if (dow !== 0 && dow !== 6 && !isHoliday(ds) && !leaveDays[ds]) {
            wdElapsed++;
            if (checkedDays[ds]) wdOffice++;
        }
    }

    if (wdElapsed < 3 || officeDays === 0) return { text: '—', status: 'waiting', overallRate: null, recentRate: null, wdNeeded: null, projDate: null };

    const overallRate = wdOffice / wdElapsed;

    // Recent velocity: last 14 calendar days
    const twoWeeksAgo = new Date(todayMid); twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
    const recentStart = twoWeeksAgo < qStart ? new Date(qStart) : twoWeeksAgo;
    let recentWd = 0, recentOffice = 0;
    for (let d = new Date(recentStart); d <= todayMid; d.setDate(d.getDate() + 1)) {
        const dow = d.getDay(), ds = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
        if (dow !== 0 && dow !== 6 && !isHoliday(ds) && !leaveDays[ds]) {
            recentWd++;
            if (checkedDays[ds]) recentOffice++;
        }
    }
    const recentRate   = recentWd >= 3 ? recentOffice / recentWd : overallRate;
    // 70% recent + 30% overall for smarter projection
    const weightedRate = recentWd >= 5 ? (0.7 * recentRate + 0.3 * overallRate) : overallRate;

    if (weightedRate <= 0) return { text: 'At risk ⚠️', status: 'risk', overallRate, recentRate, wdNeeded: null, projDate: null };

    const wdNeeded = Math.ceil(remaining / weightedRate);

    // Walk forward wdNeeded working days from today
    let counted = 0, projDate = new Date(todayMid);
    while (counted < wdNeeded) {
        projDate.setDate(projDate.getDate() + 1);
        const dow = projDate.getDay(), ds = formatDate(projDate.getFullYear(), projDate.getMonth(), projDate.getDate());
        if (dow !== 0 && dow !== 6 && !isHoliday(ds) && !leaveDays[ds]) counted++;
        if (projDate.getFullYear() - todayMid.getFullYear() > 1) break;
    }

    if (projDate > qEnd) return { text: 'At risk ⚠️', status: 'risk', overallRate, recentRate, wdNeeded, projDate };

    const mon  = months[projDate.getMonth()];
    const week = Math.ceil(projDate.getDate() / 7);
    return { text: `${mon} Wk ${week}`, status: 'ontrack', overallRate, recentRate, wdNeeded, projDate };
}

function updateTrendsPanel(officeDays) {
    const pred = calculatePrediction(officeDays);

    const setVal = (id, text, cls) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = text;
        el.className   = 'trend-value' + (cls ? ' ' + cls : '');
    };

    // Expected completion date as a clear sentence
    const statusClass = pred.status === 'risk' ? 'risk' : pred.status === 'done' ? 'done' : '';
    if (pred.projDate && pred.status === 'ontrack') {
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const pd = pred.projDate;
        const dateStr = months[pd.getMonth()] + ' ' + pd.getDate();
        const el = document.getElementById('trendPredictVal');
        if (el) {
            el.innerHTML = "You'll hit <strong>" + TARGET() + "</strong> by <strong>" + dateStr + "</strong>";
            el.className = 'trend-value trend-value--big';
        }
    } else {
        const el = document.getElementById('trendPredictVal');
        if (el) {
            el.textContent = pred.text;
            el.className = 'trend-value trend-value--big' + (statusClass ? ' ' + statusClass : '');
        }
    }

    // Draw weekly visits chart (only if panel is visible)
    const trendsPanel = document.getElementById('trendsPanel');
    if (trendsPanel && trendsPanel.classList.contains('open')) drawWeeklyChart();
}

// roundRect polyfill for older browsers
function fillRoundRect(ctx, x, y, w, h, radii) {
    const r = typeof radii === 'number' ? radii : (radii[0] || 0);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
}

function drawWeeklyChart() {
    const canvas = document.getElementById('trendsChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Make canvas crisp on high-DPI screens
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10) return; // Panel not visible yet
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = 140 * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = '140px';
    ctx.scale(dpr, dpr);
    const W = rect.width, H = 140;

    ctx.clearRect(0, 0, W, H);

    // Canvas can't inherit body.light-mode, so resolve the palette here —
    // white label text was invisible against the light theme.
    const light      = document.body.classList.contains('light-mode');
    const gridColor  = light ? 'rgba(15,23,42,0.10)' : 'rgba(127,219,202,0.1)';
    const trackColor = light ? 'rgba(15,23,42,0.08)' : 'rgba(127,219,202,0.12)';
    const valueColor = light ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.7)';
    const labelColor = light ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.4)';

    const qStart = startDate();
    const todayMid = new Date(); todayMid.setHours(0, 0, 0, 0);
    const qEnd = endDate();
    const endLoop = todayMid < qEnd ? todayMid : qEnd;

    // Build weekly data
    const weeks = [];
    let weekStart = new Date(qStart);
    // Align to Monday
    while (weekStart.getDay() !== 1 && weekStart <= endLoop) weekStart.setDate(weekStart.getDate() + 1);
    // Leading partial week (quarter starting mid-week)
    let partialVisits = 0, partialWd = 0;
    for (let d = new Date(qStart); d < weekStart && d <= endLoop; d.setDate(d.getDate() + 1)) {
        const dow = d.getDay();
        if (dow !== 0 && dow !== 6) {
            partialWd++;
            const ds = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
            if (checkedDays[ds]) partialVisits++;
        }
    }
    if (partialWd > 0 && weeks.length === 0) weeks.push({ label: 'W1', visits: partialVisits, workDays: partialWd });

    let wNum = weeks.length + 1;
    let ws = new Date(weekStart);
    while (ws <= endLoop) {
        const we = new Date(ws); we.setDate(we.getDate() + 4); // Mon-Fri
        let visits = 0, workDays = 0;
        for (let d = new Date(ws); d <= we && d <= endLoop; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay();
            if (dow !== 0 && dow !== 6) {
                workDays++;
                const ds = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
                if (checkedDays[ds]) visits++;
            }
        }
        if (workDays > 0) weeks.push({ label: 'W' + wNum, visits, workDays });
        wNum++;
        ws.setDate(ws.getDate() + 7);
    }

    if (weeks.length === 0) return;

    const maxVisits = Math.max(5, ...weeks.map(w => w.workDays));
    const padding = { top: 10, bottom: 28, left: 8, right: 8 };
    const chartW = W - padding.left - padding.right;
    const chartH = H - padding.top - padding.bottom;
    const barW = Math.min(32, (chartW / weeks.length) * 0.55);
    const gap = (chartW - barW * weeks.length) / (weeks.length + 1);

    // Draw horizontal grid lines
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 0.5;
    for (let i = 1; i <= 4; i++) {
        const y = padding.top + chartH - (chartH * (i / 4));
        ctx.beginPath(); ctx.moveTo(padding.left, y); ctx.lineTo(W - padding.right, y); ctx.stroke();
    }

    weeks.forEach((w, i) => {
        const x = padding.left + gap + i * (barW + gap);
        const visitH = (w.visits / maxVisits) * chartH;
        const workH = (w.workDays / maxVisits) * chartH;
        const yBase = padding.top + chartH;

        // Background bar (total workdays) — dim
        ctx.fillStyle = trackColor;
        const r = Math.min(3, barW / 4);
        fillRoundRect(ctx, x, yBase - workH, barW, workH, r);

        // Foreground bar (visits) — colored by rate
        const rate = w.visits / w.workDays;
        let barColor;
        if (rate >= 0.8) barColor = 'rgba(127,219,202,0.85)';      // teal
        else if (rate >= 0.5) barColor = 'rgba(236,196,141,0.85)'; // amber
        else barColor = 'rgba(255,99,99,0.7)';                      // red

        ctx.fillStyle = barColor;
        fillRoundRect(ctx, x, yBase - visitH, barW, visitH, r);

        // Visit count on top of bar
        ctx.fillStyle = valueColor;
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(w.visits, x + barW / 2, yBase - visitH - 3);

        // Week label below
        ctx.fillStyle = labelColor;
        ctx.font = '500 9px Inter, sans-serif';
        ctx.fillText(w.label, x + barW / 2, yBase + 14);
    });
}

function renderFlipCounter(el, newVal, label, subtext, color) {
    const digits = String(newVal).padStart(2, '0').split('');
    const existing = el.querySelectorAll('.flip-digit');
    const oldDigits = existing.length ? Array.from(existing).map(d => d.textContent) : [];

    el.innerHTML = `
        <div class="flip-counter-wrap">
            <div class="flip-number">
                ${digits.map((d, i) => `<div class="flip-digit${d !== oldDigits[i] ? ' flip-animate' : ''}" style="color:${color};border-color:${color}44;">${d}</div>`).join('')}
                <div class="flip-inline-text">
                    <div class="flip-label" style="color:${color};">${label}</div>
                    <div class="flip-subtext">${subtext}</div>
                </div>
            </div>
        </div>`;
}

// ── New Feature Banner (auto-expires June 17 2026) ─────────────
function renderNewFeatureBanner() {
    const expiry = new Date('2026-06-13T18:00:00');
    if (new Date() > expiry) return;
    if (localStorage.getItem('oat-nf-dismissed')) return;
    const el = document.getElementById('newFeatureBannerC');
    if (!el) return;
    el.style.display = 'block';
    el.innerHTML = `
        <div class="new-feature-banner new-feature-banner--big">
            <button class="nf-close" onclick="dismissNewFeature()" title="Dismiss">&times;</button>
            <span class="new-feature-pill">✨ What's New</span>
            <div class="new-feature-items">
                <span class="new-feature-item">🌴 <strong>Leave & PTO Tracking</strong> — Log your time off directly in OAT</span>
                <span class="new-feature-item">📊 <strong>Official Office Visit Dashboard</strong> — View your NetApp attendance data</span>
            </div>
        </div>`;
}
function dismissNewFeature() {
    const el = document.getElementById('newFeatureBannerC');
    if (el) el.style.display = 'none';
    localStorage.setItem('oat-nf-dismissed', '1');
}

// ── Leave / PTO Manager ──────────────────────────────────────────
// Clicking a date flips it in a draft (available <-> leave); nothing is saved
// until Confirm. The draft is kept as changes against the saved leave, so a
// re-render after another tab writes keeps the user's pending clicks.
// (Was: select dates, then pick Add Leave or Remove — two buttons for what is
// really one toggle.)
let _leaveAdd = new Set();      // not on leave now, will be after Confirm
let _leaveRemove = new Set();   // on leave now, will not be after Confirm
let _leaveShiftAnchor = null;

function leaveDraftCount() { return _leaveAdd.size + _leaveRemove.size; }

function clearLeaveDraft() {
    _leaveAdd.clear();
    _leaveRemove.clear();
    _leaveShiftAnchor = null;
}

function toggleLeavePanel() {
    const overlay = document.getElementById('leaveOverlay');
    const infoPanel = document.getElementById('infoMiniPanel');
    const settingsPanel = document.getElementById('settingsPanel');

    const isOpen = overlay.style.display === 'flex';
    if (isOpen && leaveDraftCount() > 0) {
        const n = leaveDraftCount();
        if (!confirm(`Discard ${n} unsaved leave change${n > 1 ? 's' : ''}?`)) return;
    }
    if (infoPanel) infoPanel.style.display = 'none';
    if (settingsPanel) settingsPanel.style.display = 'none';
    if (!isOpen) checkDayRollover();   // never open on a quarter that has ended
    overlay.style.display = isOpen ? 'none' : 'flex';
    clearLeaveDraft();
    if (!isOpen) renderLeaveCalendar();
}

function renderLeaveCalendar() {
    const container = document.getElementById('leaveMonths');
    const q = getQ();
    container.innerHTML = '';

    document.getElementById('leaveQuarterLabel').textContent = q.display;

    // Drop draft entries another tab has made moot (leave already added or
    // removed there, or the day became an office day).
    _leaveAdd.forEach(d => { if (leaveDays[d] || checkedDays[d]) _leaveAdd.delete(d); });
    _leaveRemove.forEach(d => { if (!leaveDays[d]) _leaveRemove.delete(d); });

    const months = getMonthsForQuarter(q);
    months.forEach(m => {
        const card = document.createElement('div');
        card.className = 'leave-month-card';

        const daysInMonth = new Date(m.year, m.month + 1, 0).getDate();
        const firstDay = new Date(m.year, m.month, 1).getDay();
        const startDay = firstDay === 0 ? 6 : firstDay - 1;

        let daysHTML = '';
        for (let i = 0; i < startDay; i++) {
            daysHTML += '<div class="leave-day leave-day--empty"></div>';
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(m.year, m.month, day);
            const dateStr = formatDate(m.year, m.month, day);
            const dayOfWeek = date.getDay();
            const inRange = isInRange(date);
            const holiday = isHoliday(dateStr);
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            const hasLeave = leaveDays[dateStr];
            const hasOffice = checkedDays[dateStr];
            const isAdding = _leaveAdd.has(dateStr);
            const isRemoving = _leaveRemove.has(dateStr);

            let cls = 'leave-day';
            let clickable = true;
            let tooltip = '';

            if (!inRange) {
                cls += ' leave-day--disabled';
                clickable = false;
            } else if (holiday) {
                cls += ' leave-day--holiday leave-day--disabled';
                clickable = false;
                tooltip = getHolidayName(dateStr);
            } else if (isWeekend) {
                cls += ' leave-day--weekend leave-day--disabled';
                clickable = false;
                tooltip = 'Weekend';
            } else if (hasOffice) {
                cls += ' leave-day--has-office';
                clickable = false;
                tooltip = autoMarkedDays[dateStr] ? 'Office (WiFi verified)' : 'Office day';
            } else if (isRemoving) {
                cls += ' leave-day--removing';
                tooltip = 'Leave will be removed on Confirm (click to keep)';
            } else if (hasLeave) {
                cls += ' leave-day--has-leave';
                tooltip = 'On leave (click to remove)';
            } else if (isAdding) {
                cls += ' leave-day--selected';
                tooltip = 'Leave will be added on Confirm (click to undo)';
            } else {
                tooltip = 'Click to add leave';
            }

            const onClick = clickable
                ? `onclick="toggleLeaveDate('${dateStr}', event)"`
                : '';
            const tipAttr = tooltip ? `title="${escapeAttr(tooltip)}"` : '';

            daysHTML += `<div class="${cls}" ${onClick} ${tipAttr}>${day}</div>`;
        }

        card.innerHTML = `
            <div class="leave-month-title">${m.name}</div>
            <div class="leave-day-headers">
                <span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span>
            </div>
            <div class="leave-days-grid">${daysHTML}</div>
        `;
        container.appendChild(card);
    });

    updateLeaveSelectionBar();
    updateLeaveSummary();
}

// Will this date be on leave once the draft is confirmed?
function leaveInDraft(dateStr) {
    return leaveDays[dateStr] ? !_leaveRemove.has(dateStr) : _leaveAdd.has(dateStr);
}

function setLeaveDraft(dateStr, on) {
    if (checkedDays[dateStr]) return;   // office days can't be leave
    _leaveAdd.delete(dateStr);
    _leaveRemove.delete(dateStr);
    if (on && !leaveDays[dateStr]) _leaveAdd.add(dateStr);
    if (!on && leaveDays[dateStr]) _leaveRemove.add(dateStr);
}

function toggleLeaveDate(dateStr, event) {
    // Shift-click: every date from the last click to this one takes the state
    // the last click set (so a range can add leave or clear it).
    if (event && event.shiftKey && _leaveShiftAnchor && _leaveShiftAnchor !== dateStr) {
        const allDates = getSelectableLeaveDates();
        const anchorIdx = allDates.indexOf(_leaveShiftAnchor);
        const targetIdx = allDates.indexOf(dateStr);
        if (anchorIdx !== -1 && targetIdx !== -1) {
            const on = leaveInDraft(_leaveShiftAnchor);
            const [from, to] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
            for (let i = from; i <= to; i++) setLeaveDraft(allDates[i], on);
            renderLeaveCalendar();
            return;
        }
    }

    _leaveShiftAnchor = dateStr;
    setLeaveDraft(dateStr, !leaveInDraft(dateStr));
    renderLeaveCalendar();
}

function getSelectableLeaveDates() {
    const q = getQ();
    const months = getMonthsForQuarter(q);
    const dates = [];
    months.forEach(m => {
        const daysInMonth = new Date(m.year, m.month + 1, 0).getDate();
        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(m.year, m.month, day);
            const dateStr = formatDate(m.year, m.month, day);
            const dayOfWeek = date.getDay();
            if (!isInRange(date) || isHoliday(dateStr) || dayOfWeek === 0 || dayOfWeek === 6 || checkedDays[dateStr]) continue;
            dates.push(dateStr);
        }
    });
    return dates;
}

function updateLeaveSelectionBar() {
    const a = _leaveAdd.size, r = _leaveRemove.size;
    const el = document.getElementById('leaveSelectionCount');
    if (el) {
        const parts = [];
        if (a) parts.push(`+${a} leave to add`);
        if (r) parts.push(`−${r} to remove`);
        el.textContent = parts.length ? parts.join(' · ') : 'No changes';
    }
    const confirmBtn = document.getElementById('leaveConfirmBtn');
    const resetBtn = document.getElementById('leaveResetBtn');
    if (confirmBtn) confirmBtn.disabled = (a + r) === 0;
    if (resetBtn) resetBtn.style.display = (a + r) === 0 ? 'none' : '';
}

function updateLeaveSummary() {
    const el = document.getElementById('leaveSummary');
    if (!el) return;
    const count = Object.keys(leaveDays).length;
    if (count === 0) {
        el.innerHTML = 'No leaves marked this quarter.';
        return;
    }
    const sorted = Object.keys(leaveDays).sort();
    const formatted = sorted.map(d => {
        const dt = new Date(d + 'T00:00:00');
        return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    });
    el.innerHTML = `<strong>${count}</strong> leave day${count > 1 ? 's' : ''} this quarter: ${formatted.join(', ')}`;
}

function saveLeaveDays() {
    localStorage.setItem(qKey('leaveDays'), JSON.stringify(leaveDays));
}

function confirmLeaveChanges() {
    reloadState();   // another tab may have written since this one loaded
    let added = 0, removed = 0;
    _leaveAdd.forEach(d => {
        if (!checkedDays[d] && !leaveDays[d]) { leaveDays[d] = true; added++; }
    });
    _leaveRemove.forEach(d => {
        if (leaveDays[d]) { delete leaveDays[d]; removed++; }
    });
    clearLeaveDraft();
    if (added + removed === 0) {
        renderLeaveCalendar();
        showNotification('No leave changes to save.', 'info');
        return;
    }
    saveLeaveDays();
    renderCalendars();
    document.getElementById('leaveOverlay').style.display = 'none';
    const parts = [];
    if (added) parts.push(`${added} added`);
    if (removed) parts.push(`${removed} removed`);
    showNotification(`🌴 Leave saved: ${parts.join(', ')}.`, 'success');
}

function resetLeaveChanges() {
    clearLeaveDraft();
    renderLeaveCalendar();
}

// Close leave panel on overlay click
document.addEventListener('click', function(e) {
    if (e.target.classList.contains('leave-overlay')) {
        toggleLeavePanel();
    }
});

// ── Dismissing panels & modals ────────────────────────────────────
// The leave modal and quarter dropdown already closed on an outside click;
// Settings and Info didn't, and nothing responded to Escape.
const OAT_OVERLAYS = '.oat-confirm-overlay, .leave-overlay, .chat-choice-overlay, .onboard-overlay, .bday-popup-overlay';

function closeFlyoutPanels(e) {
    // Ignore clicks inside a modal layer — those sit above the panels
    if (e && e.target.closest(OAT_OVERLAYS)) return;
    // Ignore the launcher buttons, or we'd fight their own toggle handlers
    if (e && e.target.closest('.fab-item')) return;
    [['settingsPanel', '#settingsPanel'], ['infoMiniPanel', '#infoMiniPanel']].forEach(([id, sel]) => {
        const p = document.getElementById(id);
        if (!p || p.style.display === 'none' || !p.style.display) return;
        if (e && e.target.closest(sel)) return;   // click landed inside the panel
        p.style.display = 'none';
    });
}

document.addEventListener('click', closeFlyoutPanels);

document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;
    const shown = el => el && el.style.display === 'flex';
    // Topmost layer first. Onboarding is deliberately excluded — dismissing it
    // without finishing would leave setup half-done and re-prompt next visit.
    const confirmOverlay = document.getElementById('oatConfirmOverlay');
    if (shown(confirmOverlay)) { oatConfirmCancel(); return; }
    if (shown(document.getElementById('chatChoiceOverlay'))) { closeChatModal(); return; }
    const bday = document.getElementById('bdayPopupOverlay');
    if (shown(bday)) { bday.style.display = 'none'; return; }
    if (shown(document.getElementById('leaveOverlay'))) { toggleLeavePanel(); return; }
    const dd = document.getElementById('quarterDropdown');
    if (dd && dd.classList.contains('open')) { closeQuarterDropdown(); return; }
    closeFlyoutPanels(null);
});

// ── Live refresh when another tab writes ─────────────────────────
// The browser fires 'storage' in every OTHER tab of this origin when one tab
// changes localStorage. Picking that up keeps an old tab showing current data,
// so the user isn't clicking on a stale calendar. (Correctness on write does
// not depend on this — reloadState() already handles that — it's what makes
// the screen match.)
function stateSignature() {
    return JSON.stringify([checkedDays, autoMarkedDays, leaveDays, autoMarkLog, settings]);
}

// A tab left open across midnight kept its old day — and across a quarter
// boundary its old quarter: on Mon 2 Nov a tab opened on Fri 30 Oct still
// showed Q2, so the leave manager offered Aug–Oct and "next Monday" (9 Nov)
// could not be picked. On a new day, do what a fresh load does: land on the
// quarter containing today if the shown one no longer does, and repaint so
// today/"days left" move on. Same-day peeks at another quarter are left alone.
let _rolloverDay = null;   // set on first check (page load)
function checkDayRollover() {
    const today = getTodayStr();
    if (_rolloverDay === null) { _rolloverDay = today; return false; }
    if (today === _rolloverDay) return false;
    _rolloverDay = today;
    const t = todayMid(), q = getQ();
    if (t < q.start || t > q.end) {
        const detected = autoDetectQuarter();
        if (detected !== currentQKey) {
            if (typeof clearLeaveDraft === 'function') clearLeaveDraft();   // drafts belong to the old quarter
            switchQuarter(detected);
        }
    }
    renderCalendars();
    const lo = document.getElementById('leaveOverlay');
    if (lo && lo.style.display === 'flex') renderLeaveCalendar();
    return true;
}
setInterval(checkDayRollover, 60 * 1000);   // a tab left visible overnight

// Re-read everything shared and repaint, but only when something actually
// changed — so a tab coming back into view doesn't flicker or redo work.
function refreshFromStorage() {
    checkDayRollover();
    const before = stateSignature();
    reloadState();
    settings = readJSON('oatSettings', Object.assign({}, DEFAULT_SETTINGS));
    settings.wifiSSID = OFFICE_WIFI_SSID;
    if (stateSignature() === before) return false;
    syncSettingsCheckboxes();
    renderCalendars();
    const lo = document.getElementById('leaveOverlay');
    if (lo && lo.style.display === 'flex') renderLeaveCalendar();
    updateSetupStatus();
    return true;
}

window.addEventListener('storage', function (e) {
    const watched = [qKey('officeDays'), qKey('autoMarkedDays'), qKey('leaveDays'),
                     'autoMarkLog', 'oatSettings'];
    // e.key is null when another tab called localStorage.clear()
    if (e.key !== null && watched.indexOf(e.key) === -1) return;
    refreshFromStorage();
});

// A tab can miss storage events entirely: Chrome freezes background tabs, and a
// page restored with Back/Forward comes out of the back-forward cache without
// replaying them. Writes were already safe (reloadState), but the calendar could
// show stale data. Re-sync whenever the page becomes visible or is restored.
document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refreshFromStorage();
});
window.addEventListener('pageshow', function (e) {
    if (e.persisted) refreshFromStorage();
});

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    checkDayRollover();   // records today as the day this page was loaded
    initAutoBackup();     // async; reconnects to a backup file picked earlier
    initTheme();
    renderStaticFacts();
    updateQuarterBadge();
    renderCalendars();
    renderNewFeatureBanner();

    // Auto-scroll settings panel when a <details> dropdown opens
    // Uses capture phase because 'toggle' events don't bubble
    document.addEventListener('toggle', function(e) {
        if (!e.target.closest('.settings-panel')) return;
        if (!e.target.open) return;
        setTimeout(() => {
            const scrollContainer = document.querySelector('.settings-panel-scroll');
            if (!scrollContainer) return;
            const elRect = e.target.getBoundingClientRect();
            const containerRect = scrollContainer.getBoundingClientRect();
            if (elRect.bottom > containerRect.bottom) {
                scrollContainer.scrollBy({ top: elRect.bottom - containerRect.bottom + 16, behavior: 'smooth' });
            }
        }, 100);
    }, true);

    // Check for auto-mark trigger via URL parameter
    const urlParams = new URLSearchParams(window.location.search);

    // Demo mode: load sample data for testing trends
    if (urlParams.get('demo') === 'true') {
        const demoData = {};
        const today = new Date(); today.setHours(0,0,0,0);
        const qS = startDate();
        let count = 0;
        for (let d = new Date(qS); d <= today && count < 33; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay();
            if (dow !== 0 && dow !== 6) {
                // Mark ~80% of workdays
                if (Math.random() < 0.8 || count < 10) {
                    demoData[formatDate(d.getFullYear(), d.getMonth(), d.getDate())] = true;
                    count++;
                }
            }
        }
        localStorage.setItem(qKey('officeDays'), JSON.stringify(demoData));
        checkedDays = demoData;
        renderCalendars();
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (urlParams.get('automark') === 'true') {
        // Record that the background script is working
        localStorage.setItem('oatScriptActive', new Date().toISOString());
        // Record WiFi confirmation separately from "the script ran". Mark Today
        // uses it to decide whether a manual press counts as WiFi verified. An
        // overnight off-day run — which autoMarkToday refuses as a laptop left
        // docked — must not count, or a press from home later that day was
        // recorded as verified and locked against editing.
        if (!isOvernightOffDay()) localStorage.setItem('oatWifiConfirmedDate', getTodayStr());
        // Save script version so update card doesn't show after a successful run
        const sv = urlParams.get('scriptver');
        localStorage.setItem('oatScriptVersion', sv || 'legacy');
        // Hide setup-reminder card since script is now confirmed working
        const reminderCard = document.getElementById('settingsSetupReminder');
        if (reminderCard) reminderCard.style.display = 'none';

        // BUG FIX: User may be browsing a different quarter (e.g. Q2 preview).
        // Always switch to today's actual quarter before auto-marking so
        // isTodayWorkday() / isInRange() check against the right date range.
        const todaysQuarter = autoDetectQuarter();
        if (todaysQuarter !== currentQKey) {
            switchQuarter(todaysQuarter);
        }

        // Put back any earlier WiFi-verified days the browser lost (script
        // v2.7+ sends its permanent record). Done before today's mark so the
        // calendar repaints once with everything.
        const restoredCount = restoreFromScriptRecord(urlParams.get('days'));
        if (settings.autoMarkEnabled !== false) {
            autoMarkToday();
        }
        if (restoredCount > 0) {
            renderCalendars();
            showNotification(`♻️ Restored ${restoredCount} WiFi-verified office day${restoredCount > 1 ? 's' : ''} from your laptop's record.`, 'success');
        }
        // If auto-mark is disabled, page still opens (by design) — just don't mark
        // Clean up URL (remove ?automark=true) without reload
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
    }

    // Opened by an installer (v2.7+). Installers used to open ?automark=true
    // without any network check, so installing at home marked that day as a
    // WiFi-verified office day. Now an install only records that the script is
    // set up (and restores days from its record); today is marked solely by
    // the script's own network check.
    if (urlParams.get('installed') === 'true' && urlParams.get('automark') !== 'true') {
        localStorage.setItem('oatScriptActive', new Date().toISOString());
        localStorage.setItem('oatScriptVersion', urlParams.get('scriptver') || 'legacy');
        const reminderCard = document.getElementById('settingsSetupReminder');
        if (reminderCard) reminderCard.style.display = 'none';
        const restoredCount = restoreFromScriptRecord(urlParams.get('days'));
        renderCalendars();
        showNotification(restoredCount > 0
            ? `✅ Script installed · ♻️ restored ${restoredCount} WiFi-verified office day${restoredCount > 1 ? 's' : ''} from your laptop's record.`
            : '✅ Script installed. Today is marked automatically whenever you\'re on office WiFi.', 'success');
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    // Show onboarding for first-time visitors (or ?newuser=true for demo)
    // Use original urlParams (before replaceState cleaned the URL)
    if (!localStorage.getItem('oatOnboarded') || urlParams.get('newuser') === 'true') {
        showOnboarding();
    }

    // Update setup status indicator
    updateSetupStatus();

    // Show setup reminder if onboarded but script never ran
    showSettingsSetupReminder();

    // Check if existing users need to update their setup
    checkForStaleSetup();

    // Show user greeting if name is saved
    showUserGreeting();

    // Show birthday popup if today is someone's birthday (once per day)
    checkBirthdayToday();

    // Tooltip edge detection — anchor the tip inside its month card.
    // Measuring against the viewport wasn't enough: the card has a
    // backdrop-filter, which clips absolutely-positioned children to the card,
    // so a mid-card cell (e.g. Aug 19) could still get its tooltip sliced off.
    document.addEventListener('mouseover', function(e) {
        const cell = e.target.closest('.day-cell[data-tip]');
        if (!cell) return;
        cell.classList.remove('tip-left', 'tip-right');
        const rect = cell.getBoundingClientRect();
        const card = cell.closest('.month-card');
        const cardRect = card ? card.getBoundingClientRect() : null;
        // Bound by whichever is tighter: the card or the viewport.
        const leftBound  = Math.max(8, cardRect ? cardRect.left + 8 : 8);
        const rightBound = Math.min(window.innerWidth - 8, cardRect ? cardRect.right - 8 : window.innerWidth - 8);
        const halfTip = 88; // half of the tooltip's 176px max-width
        const centre = rect.left + rect.width / 2;
        if (centre - halfTip < leftBound) {
            cell.classList.add('tip-left');
        } else if (centre + halfTip > rightBound) {
            cell.classList.add('tip-right');
        }
    });
});

// OS tab switching in settings
function showOS(os, btn) {
    document.querySelectorAll('.os-content').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.os-tab').forEach(el => el.classList.remove('active'));
    document.getElementById('os-' + os).style.display = 'block';
    if (btn) btn.classList.add('active');
}

// ---- Feedback / Chat Choice Modal ----
function openFeedback() {
    openChatModal();
}

function openChatModal() {
    const overlay = document.getElementById('chatChoiceOverlay');
    if (overlay) overlay.style.display = 'flex';
    const note = document.getElementById('chatChoiceReportNote');
    if (note) note.style.display = 'none';
}

function closeChatModal() {
    const overlay = document.getElementById('chatChoiceOverlay');
    if (overlay) overlay.style.display = 'none';
}

function chatChoiceOverlayClick(e) {
    if (e.target === document.getElementById('chatChoiceOverlay')) closeChatModal();
}

function chatOnTeams() {
    closeChatModal();
    window.open('https://teams.microsoft.com/l/chat/0/0?users=Gaurav.Tripathi@netapp.com', '_blank');
}

function reportIssue() {
    const today = new Date();
    const q = getQ();
    const logLines = [];

    // ── Header ────────────────────────────────────────────────────
    logLines.push('=== OAT Issue Report ===');
    logLines.push(`Date/Time   : ${today.toISOString()}`);
    logLines.push(`Browser     : ${navigator.userAgent}`);
    logLines.push(`Platform    : ${navigator.platform || 'unknown'}`);
    logLines.push(`Page opened : ${PAGE_OPENED_AT.toLocaleString()} (this tab)`);
    logLines.push(`Quarter     : ${currentQKey} (${q.display})`);
    logLines.push(`User        : ${localStorage.getItem('oatUserName') || 'Not set'}`);
    logLines.push(`Script      : active=${localStorage.getItem('oatScriptActive') ? 'true' : 'false'}`
                + `, version=${localStorage.getItem('oatScriptVersion') || 'unknown'}`
                + `, lastRun=${localStorage.getItem('oatScriptActive') || 'never'}`);
    logLines.push('');

    // ── Settings ─────────────────────────────────────────────────
    logLines.push('--- Settings ---');
    logLines.push(localStorage.getItem('oatSettings') || '{}');
    logLines.push('');

    // ── Office days — full date list ──────────────────────────────
    const officeDays  = readJSON(`officeDays_${currentQKey}`, {});
    const autoMarked  = readJSON(`autoMarkedDays_${currentQKey}`, {});
    const officeDates = Object.keys(officeDays).sort();
    logLines.push(`--- Office Days (${currentQKey}) — ${officeDates.length} days ---`);
    logLines.push(`All dates   : ${officeDates.join(', ') || '(none)'}`);
    const autoDateList = Object.keys(autoMarked).filter(d => autoMarked[d]).sort();
    logLines.push(`Auto-marked : ${autoDateList.length} → ${autoDateList.join(', ') || '(none)'}`);
    const manualDates = officeDates.filter(d => !autoMarked[d]);
    logLines.push(`Manual      : ${manualDates.length} → ${manualDates.join(', ') || '(none)'}`);
    logLines.push('');

    // ── Leave days ────────────────────────────────────────────────
    const leaveDays = readJSON(`leaveDays_${currentQKey}`, {});
    const leaveDateList = Object.keys(leaveDays).sort();
    logLines.push(`--- Leave Days (${currentQKey}) — ${leaveDateList.length} days ---`);
    logLines.push(leaveDateList.join(', ') || '(none)');
    logLines.push('');

    // ── Full auto mark log ────────────────────────────────────────
    const markLog = readJSON('autoMarkLog', []);
    logLines.push(`--- Auto Mark Log (all ${markLog.length} entries) ---`);
    if (markLog.length === 0) {
        logLines.push('(empty)');
    } else {
        markLog.forEach(e => logLines.push(JSON.stringify(e)));
    }
    logLines.push('');

    // ── Unmarked workdays (possible missed office days / WFH) ─────
    // These are weekdays past-or-today within the quarter that have
    // no office mark, no leave, and are not holidays.
    const unmarked = [];
    const qStart = q.start;
    const qEnd   = new Date(Math.min(today.getTime(), q.end.getTime()));
    for (let d = new Date(qStart); d <= qEnd; d.setDate(d.getDate() + 1)) {
        const dow = d.getDay();
        if (dow === 0 || dow === 6) continue;                       // skip weekends
        const ds = formatDate(d.getFullYear(), d.getMonth(), d.getDate());
        if (isHoliday(ds))    continue;                             // skip holidays
        if (officeDays[ds])   continue;                             // already marked
        if (leaveDays[ds])    continue;                             // on leave
        unmarked.push(ds);
    }
    logLines.push(`--- Unmarked Workdays (${currentQKey}) — ${unmarked.length} days (WFH or possible missed) ---`);
    logLines.push(unmarked.join(', ') || '(none — all workdays accounted for!)');
    logLines.push('');

    // ── All quarters summary ──────────────────────────────────────
    logLines.push('--- All Quarters Summary ---');
    for (const qk of Object.keys(QUARTERS)) {
        const od = readJSON(`officeDays_${qk}`, {});
        const am = readJSON(`autoMarkedDays_${qk}`, {});
        const ld = readJSON(`leaveDays_${qk}`, {});
        logLines.push(`${qk}: office=${Object.keys(od).length}, auto=${Object.keys(am).filter(d => am[d]).length}, leave=${Object.keys(ld).length}`);
    }
    logLines.push(`Stored quarter key: ${localStorage.getItem('oatCurrentQuarter') || 'none (auto)'}`);

    const report = logLines.join('\n');
    _lastIssueReport = report;

    // The full report only ever went to the clipboard, and the Teams message
    // just said "paste logs below" — reports kept arriving without logs
    // because nobody pressed paste. A short summary now goes INTO the message
    // itself, so the essentials arrive even if the paste never happens.
    const summary = buildIssueSummary({ officeDates, autoDateList, leaveDateList, markLog });

    const showNote = (copied) => {
        const note = document.getElementById('chatChoiceReportNote');
        const head = document.getElementById('chatChoiceReportHead');
        const hint = document.getElementById('chatChoiceReportHint');
        if (head) head.textContent = copied ? '📋 Summary added to the Teams message, full logs copied' : '📋 Summary added to the Teams message';
        if (hint) hint.textContent = copied
            ? `In the Teams chat, press ${isMacUA() ? '⌘V' : 'Ctrl+V'} to add the full logs too, then describe the issue and send.`
            : 'Describe the issue in Teams and send.';
        if (note) note.style.display = 'flex';
    };

    const openTeams = () => {
        const msg = encodeURIComponent(
            'Hi Gaurav, reporting an issue with OAT.\n\n' +
            '[Summary, added automatically]\n' + summary + '\n\n' +
            `[Full logs: press ${isMacUA() ? '⌘V' : 'Ctrl+V'} here to paste them]\n\n` +
            'Issue: ');
        window.open(`https://teams.microsoft.com/l/chat/0/0?users=Gaurav.Tripathi@netapp.com&message=${msg}`, '_blank');
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(report).then(() => {
            showNote(true);
            setTimeout(openTeams, 600);
        }).catch(() => {
            showNote(false);
            openTeams();
        });
    } else {
        showNote(false);
        openTeams();
    }
}

let _lastIssueReport = '';

function isMacUA() { return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || ''); }

function shortBrowser() {
    const ua = navigator.userAgent || '';
    const b = /Edg\/(\d+)/.exec(ua) ? 'Edge ' + /Edg\/(\d+)/.exec(ua)[1]
            : /Chrome\/(\d+)/.exec(ua) ? 'Chrome ' + /Chrome\/(\d+)/.exec(ua)[1]
            : /Firefox\/(\d+)/.exec(ua) ? 'Firefox ' + /Firefox\/(\d+)/.exec(ua)[1]
            : /Version\/(\d+).*Safari/.exec(ua) ? 'Safari ' + /Version\/(\d+).*Safari/.exec(ua)[1]
            : 'Browser';
    const os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'OS?';
    return `${b} on ${os}`;
}

// A compact version of the report that fits in the Teams deep link. Kept
// well under URL limits; the full report is still on the clipboard.
function buildIssueSummary({ officeDates, autoDateList, leaveDateList, markLog }) {
    const q = getQ(), t = todayMid();
    const s = settings || {};
    const onOff = v => (v ? 'on' : 'off');
    const lines = [
        `Script v${localStorage.getItem('oatScriptVersion') || '?'} (min v${REQUIRED_SCRIPT_VERSION}) · last script run ${localStorage.getItem('oatScriptActive') ? new Date(localStorage.getItem('oatScriptActive')).toLocaleString() : 'never'}`,
        `${shortBrowser()} · now ${new Date().toLocaleString()} · page opened ${PAGE_OPENED_AT.toLocaleString()}`,
        `Showing ${currentQKey} (${q.display})${t >= q.start && t <= q.end ? '' : ' — today is NOT in this quarter'}`,
        `Settings: auto-mark ${onOff(s.autoMarkEnabled)}, weekends/holidays ${onOff(s.allowOffDayMark)}, edit auto-marked ${onOff(s.allowAutoMarkEdit)}`,
        `Office ${officeDates.length} (auto ${autoDateList.length}) · leave ${leaveDateList.length}${leaveDateList.length ? ': ' + leaveDateList.slice(-6).join(', ') : ''}`,
    ];
    const recent = markLog.slice(0, 3).map(e => '  ' + String(e).slice(0, 110));
    if (recent.length) lines.push('Recent log:', ...recent);
    return lines.join('\n').slice(0, 1200);
}

function copyIssueReportAgain() {
    if (!_lastIssueReport) return;
    const done = () => showNotification('📋 Full logs copied again — paste them in the Teams chat.', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(_lastIssueReport).then(done).catch(() => window.prompt('Copy these logs:', _lastIssueReport));
    } else {
        window.prompt('Copy these logs:', _lastIssueReport);
    }
}

// ---- Theme ----
// OAT is dark-only. Older versions had a light/dark toggle (hidden for a while
// now); anyone who picked light then was still stuck with it, so clear it.
function initTheme() {
    document.body.classList.remove('light-mode');
    localStorage.removeItem('oatTheme');
}

// ---- Onboarding Flow ----
function detectOS() {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('win')) return 'windows';
    if (ua.includes('mac')) return 'mac';
    if (ua.includes('linux')) return 'linux';
    return 'unknown';
}

// ── Credit card 3D mouse tilt ────────────────────────────
(function initCreditCard() {
    function setup() {
        const card = document.getElementById('creditCard');
        if (!card) return;
        card.addEventListener('mousemove', e => {
            const r = card.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width  - 0.5;  // -0.5 to 0.5
            const y = (e.clientY - r.top)  / r.height - 0.5;
            card.style.transform = `rotateY(${x * 18}deg) rotateX(${-y * 14}deg) scale(1.04)`;
        });
        card.addEventListener('mouseleave', () => {
            card.style.transform = '';
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
    else setup();
})();

function isSetupAlreadyDone() {
    // Check multiple signals that suggest the script is already installed
    const scriptActive = localStorage.getItem('oatScriptActive');
    const hasAutoMarks = autoMarkCount() > 0;
    const hasAutoLog = autoMarkLog.length > 0;
    return !!(scriptActive || hasAutoMarks || hasAutoLog);
}

function getSetupStatusText() {
    const scriptActive = localStorage.getItem('oatScriptActive');
    const autoCount = autoMarkCount();

    if (scriptActive) {
        const lastRun = new Date(scriptActive);
        return `Last auto-mark trigger: ${lastRun.toLocaleDateString()} ${lastRun.toLocaleTimeString()}`;
    }
    if (autoCount > 0) {
        return `${autoCount} day(s) auto-marked so far`;
    }
    return '';
}

// "Active" used to be permanent: once any auto-mark existed the badge said
// Auto-tracking active forever, even after the script stopped (Windows watcher
// gave up, LaunchAgent removed, Location turned off). A long gap since the last
// run proves nothing — the script only opens the app on office days, so WFH
// and leave look the same. Office days marked BY HAND after the last run do:
// you were in, and the script didn't fire. Two or more of those → warn.
const STALE_MANUAL_DAYS = 2;
function scriptStaleInfo() {
    const scriptActive = localStorage.getItem('oatScriptActive');
    if (!scriptActive) return null;
    const last = new Date(scriptActive);
    if (isNaN(last)) return null;
    const lastDay = formatDate(last.getFullYear(), last.getMonth(), last.getDate());
    const today = getTodayStr();
    const missed = Object.keys(checkedDays)
        .filter(d => checkedDays[d] && !autoMarkedDays[d] && d > lastDay && d <= today)
        .sort();
    return missed.length >= STALE_MANUAL_DAYS ? { missed, last } : null;
}

function updateSetupStatus() {
    const badge = document.getElementById('setupStatusBadge');
    if (!badge) return;

    const onboarded = localStorage.getItem('oatOnboarded');
    const scriptActive = localStorage.getItem('oatScriptActive');
    const stale = scriptStaleInfo();

    if (isSetupAlreadyDone()) {
        if (settings.autoMarkEnabled !== false && stale) {
            badge.className = 'setup-status-badge stale';
            badge.innerHTML = '⚠️ Auto-tracking may have stopped';
            badge.title = `You marked ${stale.missed.length} office days by hand since the script last ran ` +
                          `(${stale.last.toLocaleDateString()}). Open ⚙️ Settings → 🔧 Diagnose to check it.`;
            badge.style.display = 'inline-flex';
            badge.style.cursor = 'pointer';
            badge.onclick = () => toggleSettings();
        } else if (settings.autoMarkEnabled === false) {
            badge.className = 'setup-status-badge paused';
            badge.innerHTML = '⏸️ Auto-tracking paused';
            badge.title = 'Auto-marking is disabled. Enable it in ⚙️ Settings.';
            badge.style.display = 'inline-flex';
            badge.style.cursor = 'pointer';
            badge.onclick = () => toggleSettings();
        } else {
            badge.className = 'setup-status-badge active';
            badge.innerHTML = '🤖 Auto-tracking active';
            badge.title = getSetupStatusText();
            badge.style.display = 'inline-flex';
            badge.style.cursor = '';
            badge.onclick = null;
        }
    } else if (onboarded === 'completed' && !scriptActive) {
        // User finished onboarding but script has never fired — silent failure
        badge.className = 'setup-status-badge stale';
        badge.innerHTML = '⚠️ Setup not confirmed';
        badge.title = 'The auto-tracking script has not run yet. Open ⚙️ Settings to verify.';
        badge.style.display = 'inline-flex';
        badge.style.cursor = 'pointer';
        badge.onclick = () => toggleSettings();
    } else {
        badge.style.display = 'none';
        badge.onclick = null;
    }
}

// ---- Stale Setup Detection & Reinstall ----
function checkForStaleSetup() { return; } // auto-prompts disabled — update card shown in settings only

// Show a reminder card in Settings when user onboarded but script never ran
function showSettingsSetupReminder() {
    const onboarded = localStorage.getItem('oatOnboarded');
    const scriptActive = localStorage.getItem('oatScriptActive');
    if (onboarded === 'completed' && !scriptActive) {
        const card = document.getElementById('settingsSetupReminder');
        if (card) card.style.display = 'flex';
        const dot = document.getElementById('settingsUpdateDot');
        if (dot) dot.style.display = 'block';
    }
}

// ── Birthday popup ────────────────────────────────────────────────
function checkBirthdayToday() {
    const todayStr = getTodayStr(); // YYYY-MM-DD
    const people = getBirthdayPeople(todayStr);
    if (people.length === 0) return;
    // Show once per day, survives page refresh
    const seenKey = 'oatBdaySeen_' + todayStr;
    if (localStorage.getItem(seenKey)) return;
    localStorage.setItem(seenKey, '1');
    // Slight delay so page loads first
    setTimeout(() => showBirthdayPopup(people), 900);
}

function showBirthdayPopup(people) {
    const names = people.map(p => p.name);
    const isYou = names.includes('Gaurav Tripathi');
    const nameStr = names.join(' & ');
    const title = isYou && names.length === 1
        ? '🎉 Happy Birthday, Gaurav!'
        : `🎂 ${nameStr}'s Birthday Today!`;
    const msg = isYou && names.length === 1
        ? 'Wishing you a fantastic birthday! Hope this year brings you joy, success, and lots of office check-ins 🎈'
        : `Today is ${nameStr}'s birthday! 🎈 Take a moment to wish them — it'll make their day special! 🥳`;
    document.getElementById('bdayPopupTitle').textContent = title;
    document.getElementById('bdayPopupMsg').textContent = msg;
    document.getElementById('bdayPopupOverlay').style.display = 'flex';
}

function bdayPopupClose(e) {
    if (e.target === document.getElementById('bdayPopupOverlay')) {
        document.getElementById('bdayPopupOverlay').style.display = 'none';
    }
}

function showOnboarding() {
    const alreadySetup = isSetupAlreadyDone();

    document.getElementById('onboardOverlay').style.display = 'flex';
    document.getElementById('onboardStep2').style.display = 'none';

    // Copy said "Track your Q1 office attendance" as static text — wrong for
    // anyone onboarding in Q2 or later.
    const qLabel = document.getElementById('onboardQuarterLabel');
    if (qLabel) qLabel.textContent = currentQKey;

    if (alreadySetup) {
        // Setup already detected — show "already active" version
        document.getElementById('onboardStep1').style.display = 'none';
        document.getElementById('onboardStepActive').style.display = 'block';
        const statusDetail = document.getElementById('activeStatusDetail');
        if (statusDetail) statusDetail.textContent = getSetupStatusText();
    } else {
        // Fresh user — show normal onboarding
        document.getElementById('onboardStep1').style.display = 'block';
        const activeStep = document.getElementById('onboardStepActive');
        if (activeStep) activeStep.style.display = 'none';
    }

    // Pre-fill name if already saved
    const savedName = localStorage.getItem('oatUserName');
    if (savedName) {
        document.getElementById('onboardName').value = savedName;
        const activeNameInput = document.getElementById('onboardNameActive');
        if (activeNameInput) activeNameInput.value = savedName;
    }
}

function onboardDoneActive() {
    // Save name from the "active" modal variant
    const nameInput = document.getElementById('onboardNameActive');
    const name = nameInput ? nameInput.value.trim() : '';
    if (name) localStorage.setItem('oatUserName', name);
    showUserGreeting();

    localStorage.setItem('oatOnboarded', 'completed');
    document.getElementById('onboardOverlay').style.display = 'none';
    stopSetupVerificationListener();
    updateSetupStatus();
    renderBackupPrompt();
    const greeting = name ? `${name}, ` : '';
    showNotification(`\u2705 ${greeting}your auto-tracking is active and working!`, 'success');
}

function saveUserName() {
    const nameInput = document.getElementById('onboardName');
    const name = nameInput ? nameInput.value.trim() : '';
    if (name) {
        localStorage.setItem('oatUserName', name);
    }
    showUserGreeting();
}

function showUserGreeting() {
    const name = localStorage.getItem('oatUserName');
    const greetingEl = document.getElementById('userGreeting');
    const nameEl = document.getElementById('userName');
    if (name && greetingEl && nameEl) {
        nameEl.textContent = name;
        greetingEl.style.display = 'flex';
    }
}

function editUserName() {
    const current = localStorage.getItem('oatUserName') || '';
    const newName = prompt('Enter your name:', current);
    if (newName !== null && newName.trim()) {
        localStorage.setItem('oatUserName', newName.trim());
        showUserGreeting();
    }
}

function onboardSkip() {
    saveUserName();
    localStorage.setItem('oatOnboarded', 'skipped');
    document.getElementById('onboardOverlay').style.display = 'none';
    stopSetupVerificationListener();
    renderBackupPrompt();
}

function onboardYes() {
    saveUserName();
    const os = detectOS();
    document.getElementById('onboardStep1').style.display = 'none';
    document.getElementById('onboardStep2').style.display = 'block';

    if (os === 'windows') {
        document.getElementById('osIcon').textContent = '\uD83E\uDE9F';
        document.getElementById('osTitle').textContent = 'Windows Setup';
        document.getElementById('osName').textContent = 'Windows';
        document.getElementById('oneClickWin').style.display = 'block';
        document.getElementById('oneClickMac').style.display = 'none';
    } else {
        document.getElementById('osIcon').textContent = '\uD83C\uDF4E';
        document.getElementById('osTitle').textContent = 'Mac Setup';
        document.getElementById('osName').textContent = 'macOS';
        document.getElementById('oneClickMac').style.display = 'block';
        document.getElementById('oneClickWin').style.display = 'none';
    }
}

function onboardBack() {
    document.getElementById('onboardStep1').style.display = 'block';
    document.getElementById('onboardStep2').style.display = 'none';
}

// Listen for cross-tab localStorage changes (installer opens new tab → sets oatScriptActive)
// One watcher at a time. Each Copy click used to start another 2s poll and
// overwrite window._setupPoll, so only the newest was ever cleared — the older
// ones kept re-running onSetupVerified every 2s for the life of the page.
let _setupPoll = null, _setupStorageFn = null;

function stopSetupVerificationListener() {
    if (_setupPoll) { clearInterval(_setupPoll); _setupPoll = null; }
    if (_setupStorageFn) { window.removeEventListener('storage', _setupStorageFn); _setupStorageFn = null; }
}

function startSetupVerificationListener() {
    // Check immediately in case it's already set
    if (localStorage.getItem('oatScriptActive')) {
        onSetupVerified();
        return;
    }
    stopSetupVerificationListener();   // a second Copy click restarts, never stacks
    // Listen for storage events from other tabs
    _setupStorageFn = function (e) {
        if (e.key === 'oatScriptActive' && e.newValue) onSetupVerified();
    };
    window.addEventListener('storage', _setupStorageFn);
    // Also poll every 2s as fallback (some browsers don't fire storage for same-origin)
    _setupPoll = setInterval(() => {
        if (localStorage.getItem('oatScriptActive')) onSetupVerified();
    }, 2000);
}

function onSetupVerified() {
    stopSetupVerificationListener();
    const os = detectOS();
    if (os === 'windows') {
        const banner = document.getElementById('setupVerifiedWin');
        const steps = document.getElementById('winSteps');
        if (banner) banner.style.display = 'block';
        if (steps) steps.style.display = 'none';
        const status = document.getElementById('winInstallStatus');
        if (status) { status.textContent = '\u2705 Setup is complete!'; status.style.color = '#55efc4'; }
    } else {
        const banner = document.getElementById('setupVerifiedMac');
        const steps = document.getElementById('macSteps');
        if (banner) banner.style.display = 'block';
        if (steps) steps.style.display = 'none';
        document.getElementById('macInstallStatus').textContent = '\u2705 Setup is complete!';
        document.getElementById('macInstallStatus').style.color = '#55efc4';
    }
}

function copyInstallCmd() {
    const cmd = document.getElementById('macInstallCmd').textContent;
    navigator.clipboard.writeText(cmd).then(() => {
        document.getElementById('macInstallStatus').textContent = '\u2705 Copied! Now paste in Terminal (Cmd+V)';
        document.getElementById('macInstallStatus').style.color = '#55efc4';
        startSetupVerificationListener();
    }).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        document.getElementById('macInstallStatus').textContent = '\u2705 Copied! Now paste in Terminal (Cmd+V)';
        document.getElementById('macInstallStatus').style.color = '#55efc4';
        startSetupVerificationListener();
    });
}

function copyWinInstallCmd() {
    const cmd = document.getElementById('winInstallCmd').textContent;
    navigator.clipboard.writeText(cmd).then(() => {
        document.getElementById('winInstallStatus').textContent = '✅ Copied! Now paste in Terminal (Ctrl+V)';
        document.getElementById('winInstallStatus').style.color = '#55efc4';
        startSetupVerificationListener();
    }).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        document.getElementById('winInstallStatus').textContent = '✅ Copied! Now paste in Terminal (Ctrl+V)';
        document.getElementById('winInstallStatus').style.color = '#55efc4';
        startSetupVerificationListener();
    });
}

function onboardDone() {
    saveUserName();
    localStorage.setItem('oatOnboarded', 'completed');
    document.getElementById('onboardOverlay').style.display = 'none';
    stopSetupVerificationListener();
    showUserGreeting();
    renderBackupPrompt();
    const name = localStorage.getItem('oatUserName');
    const greeting = name ? `Welcome ${name}! ` : '';
    showNotification(`\uD83C\uDF89 ${greeting}Setup complete! Your attendance will auto-track when you connect to office WiFi.`, 'success');
}

/* ── Canvas confetti burst ────────────────────────────── */
function launchConfettiCanvas() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.display = 'block';
    const ctx = canvas.getContext('2d');
    const colors = ['#c792ea','#82aaff','#7fdbca','#addb67','#ecc48d','#ff6363'];
    const pieces = Array.from({ length: 140 }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * -canvas.height,
        w: Math.random() * 10 + 4,
        h: Math.random() * 6 + 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vy: Math.random() * 3 + 2,
        vx: (Math.random() - 0.5) * 2,
        vr: (Math.random() - 0.5) * 0.15,
    }));
    let frame;
    function draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let alive = false;
        pieces.forEach(p => {
            p.y  += p.vy;
            p.x  += p.vx;
            p.rot += p.vr;
            if (p.y < canvas.height + 20) alive = true;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });
        if (alive) {
            frame = requestAnimationFrame(draw);
        } else {
            canvas.style.display = 'none';
            cancelAnimationFrame(frame);
        }
    }
    draw();
    setTimeout(() => { canvas.style.display = 'none'; cancelAnimationFrame(frame); }, 4000);
}

