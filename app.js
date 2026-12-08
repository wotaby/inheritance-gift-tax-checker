/* BL-063 生前贈与 暦年課税(7年持ち戻し) vs 相続時精算課税 チェッカー（参考目安 2026年12月時点） */
(function (root) {
  'use strict';
  var STORAGE_KEY = 'inheritance_gift_tax_checker_v1';
  var MAN = 10000;
  var DEFAULTS = { giverAge: 65, relation: 'child18', annual: 1100000, years: 7, otherGiver: 'no', estate: 60000000, heirs: 2, marginalOverride: '',
    basic: 1100000, specialLimit: 25000000, excessRate: 20, extDeduct: 1000000 };
  var SPECIAL = [[2000000, 10, 0], [4000000, 15, 100000], [6000000, 20, 300000], [10000000, 30, 900000], [15000000, 40, 1900000], [30000000, 45, 2650000], [45000000, 50, 4150000], [Infinity, 55, 6400000]];
  var GENERAL = [[2000000, 10, 0], [3000000, 15, 100000], [4000000, 20, 250000], [6000000, 30, 650000], [10000000, 40, 1250000], [15000000, 45, 1750000], [30000000, 50, 2500000], [Infinity, 55, 4000000]];
  var INHERIT = [[10000000, 10, 0], [30000000, 15, 500000], [50000000, 20, 2000000], [100000000, 30, 7000000], [200000000, 40, 17000000], [300000000, 45, 27000000], [600000000, 50, 42000000], [Infinity, 55, 72000000]];

  function fl(x) { return Math.floor(x + 1e-9); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function table(t, x) { if (x <= 0) return 0; for (var i = 0; i < t.length; i++) { if (x <= t[i][0]) return fl(x * t[i][1] / 100 - t[i][2]); } return 0; }

  function calendarGiftTax(annual, special, basic) { return table(special ? SPECIAL : GENERAL, Math.max(0, annual - basic)); }
  function inheritanceTax(total, heirs) {
    var basic = 30000000 + 6000000 * heirs, taxable = Math.max(0, total - basic);
    if (taxable <= 0) return { basic: basic, taxable: 0, tax: 0 };
    var share = taxable / heirs, per = table(INHERIT, share);
    return { basic: basic, taxable: taxable, tax: fl(per * heirs) };
  }
  function seisanSeries(amounts, basic, specialLimit, excessRate) {
    var left = specialLimit, tax = 0, add = 0, rows = [];
    amounts.forEach(function (a) {
      var rem = Math.max(0, a - basic), used = Math.min(left, rem), over = rem - used, t = fl(over * excessRate / 100);
      left -= used; tax += t; add += rem; rows.push({ remainder: rem, used: used, tax: t, left: left });
    });
    return { tax: tax, add: add, rows: rows, left: left };
  }

  function calculate(raw) {
    var i = {}, k;
    for (k in DEFAULTS) { i[k] = raw && raw[k] !== undefined && raw[k] !== '' ? raw[k] : DEFAULTS[k]; }
    i.relation = String(i.relation); i.otherGiver = i.otherGiver === true || i.otherGiver === 'yes' ? 'yes' : 'no';
    ['giverAge', 'annual', 'years', 'estate', 'heirs', 'basic', 'specialLimit', 'excessRate', 'extDeduct'].forEach(function (f) { i[f] = Math.max(0, num(i[f], DEFAULTS[f])); });
    i.years = Math.min(10, Math.max(1, Math.round(i.years))); i.heirs = Math.min(5, Math.max(1, Math.round(i.heirs)));
    var amounts = Array.isArray(raw && raw.amounts) && raw.amounts.length ? raw.amounts.map(function (a) { return Math.max(0, num(a, 0)); }) : null;
    var n = amounts ? amounts.length : i.years;
    var series = amounts || Array.apply(null, Array(n)).map(function () { return i.annual; });
    var special = i.relation !== 'minor';
    var calcEligibleSeisan = i.giverAge >= 60 && i.relation !== 'minor';
    // 暦年
    var calGift = 0; series.forEach(function (a) { calGift += calendarGiftTax(a, special, i.basic); });
    var calAdd = 0;
    if (i.relation !== 'grandNo') {
      var counted = series.slice(-7), recent = counted.slice(-3), ext = counted.slice(0, Math.max(0, counted.length - 3));
      var rs = recent.reduce(function (s, a) { return s + a; }, 0), es = ext.reduce(function (s, a) { return s + a; }, 0);
      calAdd = rs + Math.max(0, es - i.extDeduct);
    }
    // 精算
    var basicS = i.otherGiver === 'yes' ? fl(i.basic / 2) : i.basic;
    var sei = seisanSeries(series, basicS, i.specialLimit, i.excessRate);
    var base = inheritanceTax(i.estate, i.heirs), mo = num(i.marginalOverride, 0);
    function impact(add) { return mo > 0 ? fl(add * mo / 100) : Math.max(0, inheritanceTax(i.estate + add, i.heirs).tax - base.tax); }
    var calImpact = impact(calAdd), seiImpact = impact(sei.add);
    var calTotal = calGift + Math.max(0, calImpact - calGift);
    var seiTotal = sei.tax + Math.max(0, seiImpact - sei.tax);
    var badge, reason;
    if (!calcEligibleSeisan) { badge = '暦年課税（精算課税は原則対象外）'; reason = '贈与者60歳未満または受贈者が18歳未満等のため相続時精算課税は原則対象外'; }
    else if (i.relation === 'grandNo') { badge = '暦年課税が有利（持ち戻し対象外）'; reason = '相続・遺贈で財産を取得しない孫への暦年贈与は7年加算の対象外。撤回不可の精算課税を選ばず暦年が有利'; }
    else if (seiTotal < calTotal) { badge = '相続時精算課税が有利'; reason = '概算総負担が暦年より ' + (calTotal - seiTotal) + ' 円少ない'; }
    else if (seiTotal > calTotal) { badge = '暦年課税が有利'; reason = '概算総負担が精算課税より ' + (seiTotal - calTotal) + ' 円少ない'; }
    else { badge = '概算では同等'; reason = '概算総負担が同じ。撤回不可の精算課税は慎重に'; }
    var alerts = [
      { id: 1, level: 'danger', text: '暦年課税は年110万円以下でも相続開始前7年以内の贈与は相続財産に加算されます（延長4年間は総額100万円まで控除）。' },
      { id: 2, level: 'danger', text: '相続時精算課税の選択届出書は、贈与を受けた年の翌年2027年2月1日〜3月15日に提出。110万円以下でも届出を出し忘れると暦年課税扱いになります。' },
      { id: 3, level: 'warn', text: '精算課税は一度選ぶと同じ贈与者からは生涯撤回不可。複数の贈与者がいる年は110万円基礎控除を贈与額で按分します。' + (i.otherGiver === 'yes' ? '（現在は他の贈与者ありとして基礎控除を半分で概算）' : '') },
      { id: 4, level: i.relation === 'grandNo' ? 'info' : 'warn', text: '相続・遺贈で財産を取得しない孫への暦年贈与は持ち戻し対象外で有利です。' },
      { id: 5, level: 'warn', text: '親が管理する名義預金は贈与と認められません。教育資金一括贈与の非課税特例は2026年3月31日で終了済みです。' }
    ];
    var checklist = ['□ 12/31までに贈与財産を受贈者本人の口座へ着金（振込記録を残す）', '□ 贈与契約書を作成（日付・金額・双方署名）', '□ 受贈者本人が管理する口座・印鑑・通帳を使う（名義預金回避）',
      '□ 精算課税を選ぶ場合：2027/2/1〜3/15に相続時精算課税選択届出書＋戸籍謄本等を提出', '□ 贈与税の申告が必要な場合：2027/3/15までに申告・納税', '□ 最終判断は税理士・税務署へ確認（本ツールは参考目安）'].join('\n');
    return { input: i, series: series, calendar: { giftTax: calGift, add: calAdd, impact: calImpact, total: calTotal, special: special },
      seisan: { eligible: calcEligibleSeisan, giftTax: sei.tax, add: sei.add, impact: seiImpact, total: seiTotal, rows: sei.rows, compressed: calAdd - sei.add },
      inheritBase: base, badge: badge, reason: reason, alerts: alerts, checklist: checklist };
  }

  var api = { calculate: calculate, DEFAULTS: DEFAULTS, STORAGE_KEY: STORAGE_KEY, inheritanceTax: inheritanceTax };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.GiftChecker = api;
  if (typeof document === 'undefined') return;
  var yen = function (n) { return '¥' + Math.round(n).toLocaleString('ja-JP'); };
  var FIELDS = Object.keys(DEFAULTS);
  function readForm() { var o = {}; FIELDS.forEach(function (f) { var el = document.getElementById(f); if (el) o[f] = el.value; }); return o; }
  function save(o) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(o)); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { return {}; } }
  function render() {
    var f = readForm(); save(f); var r = calculate(f), h = '';
    h += '<p class="badge-ref">参考目安（2026年12月時点）</p><div class="best"><strong>' + r.badge + '</strong><br><small>' + r.reason + '</small></div>';
    h += '<table><tr><th></th><th>暦年課税</th><th>相続時精算課税' + (r.seisan.eligible ? '' : '（対象外）') + '</th></tr>';
    h += '<tr><td>累計贈与税額</td><td>' + yen(r.calendar.giftTax) + '</td><td>' + yen(r.seisan.giftTax) + '</td></tr>';
    h += '<tr><td>相続財産への持ち戻し加算額</td><td>' + yen(r.calendar.add) + '</td><td>' + yen(r.seisan.add) + '</td></tr>';
    h += '<tr><td>概算相続税インパクト</td><td>' + yen(r.calendar.impact) + '</td><td>' + yen(r.seisan.impact) + '</td></tr>';
    h += '<tr><td>概算総負担</td><td>' + yen(r.calendar.total) + '</td><td>' + yen(r.seisan.total) + '</td></tr></table>';
    h += '<p>相続税の基礎控除：' + yen(r.inheritBase.basic) + '／贈与前の課税遺産：' + yen(r.inheritBase.taxable) + '</p>';
    h += '<h3>5大トラップ</h3><ul>' + r.alerts.map(function (a) { return '<li class="' + a.level + '">' + a.text + '</li>'; }).join('') + '</ul>';
    h += '<h3>年末・確定申告防衛チェックリスト</h3><pre>' + r.checklist + '</pre><button id="copy">1クリックコピー</button>';
    document.getElementById('result').innerHTML = h;
    var b = document.getElementById('copy'); if (b) b.onclick = function () { try { navigator.clipboard.writeText(r.checklist); b.textContent = 'コピーしました'; } catch (e) { b.textContent = 'コピー不可'; } };
  }
  document.addEventListener('DOMContentLoaded', function () {
    var s = load(); FIELDS.forEach(function (k) { var el = document.getElementById(k); if (el) { if (s[k] !== undefined) el.value = s[k]; el.addEventListener('input', render); el.addEventListener('change', render); } });
    var rb = document.getElementById('reset'); if (rb) rb.onclick = function () { try { localStorage.removeItem(STORAGE_KEY); } catch (e) {} FIELDS.forEach(function (k) { var el = document.getElementById(k); if (el) el.value = DEFAULTS[k]; }); render(); };
    render();
  });
})(typeof window !== 'undefined' ? window : globalThis);
