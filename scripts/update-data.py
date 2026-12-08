#!/usr/bin/env python3
# scripts/update-data.py — zfc 個股資料自動更新（GitHub Actions 排程或手動跑）
#
# 最低需求：python3 ≥ 3.8，零依賴（純標準庫）
# 用法：python3 scripts/update-data.py   （任何目錄執行皆可，路徑自動定位 repo 根）
# 行為：照 data/stock-list.json 每檔從 Yahoo 全量重抓股價＋股利，重寫
#       data/<code>_<name>/price.csv 與 dividend.csv。任一檔失敗 → exit 1（不 commit）。
#       全部成功再重寫 data/latest.json（每檔最新收盤＋日期，清單頁顯示用，SPEC 15.20）。
#       無新數據＝檔無變動，由呼叫方照 git diff 決定要不要 commit。
# 縮水防呆（SPEC 15.30）：全量重抓是整檔覆蓋，來源少給一天就會**無聲刪歷史**
#       （2026-12-08 實測：36/38 檔的 2026-12-07 那列被蓋掉）。抓回列數 < 現檔列數
#       → 該檔不寫入、計入 failures → 整批 exit 1、不 commit。手動出口 --allow-shrink。

import json, os, re, sys, time, urllib.request, subprocess, datetime

CONFIG = {
    "list_file": "data/stock-list.json",          # 個股清單（code → name）
    "latest_file": "data/latest.json",            # 清單頁最新價摘要（code → {date, close}，SPEC 15.20）
    "data_dir": "data",                           # 資料根目錄
    "user_agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"),
    "timeout": 60,                                # 單請求逾時（秒）
    "sleep_between_requests": 1.0,                # 同一檔兩支請求間隔（秒）
    "sleep_between_stocks": 1.5,                  # 檔與檔間隔（秒，避免 Yahoo 限流）
    "retry_backoff": 30,                          # 429 退避（秒）
    # TAIEX 加權指數（大盤）：來源 TWSE MI_INDEX?type=ALL，逐日（非 Yahoo）
    "taiex_code": "TAIEX",                        # stock-list.json 裡大盤的 code
    "taiex_lookback_days": 14,                    # 每日更新只補最近 N 天（upsert、idempotent）
    "twse_user_agent": "Mozilla/5.0",             # TWSE 要 plain UA（chrome UA 的 TLS 指紋會被 WAF 擋，2026-12-07 實測）
    "twse_request_delay": 1.3,                    # 逐日請求間隔（秒）
    "twse_cooldown_every": 150,                   # 每 N 筆額外冷卻
    "twse_cooldown_seconds": 45,                  # 額外冷卻（秒）
    "twse_retries": 8,                            # 單日被擋重試次數（2026-12-08 由 3 調高：WAF 波狀窗口一次擋數分鐘，3 次會整輪 abort）
    "twse_retry_backoff": 60,                     # 被擋退避（秒）
}

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def iso(t):
    d = time.gmtime(t)
    return "%04d-%02d-%02d" % (d.tm_year, d.tm_mon, d.tm_mday)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": CONFIG["user_agent"]})
    with urllib.request.urlopen(req, timeout=CONFIG["timeout"]) as r:
        return json.load(r)


def get_retry(url, label):
    try:
        return get(url)
    except Exception as e:
        if "429" in str(e):
            print("  %s: 429 — backoff %ss 重試" % (label, CONFIG["retry_backoff"]))
            time.sleep(CONFIG["retry_backoff"])
            return get(url)
        raise


def fetch_price(code):
    now = int(time.time())
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s.TW"
           "?period1=0&period2=%d&interval=1d") % (code, now)
    res = get_retry(url, code + " price")["chart"]["result"][0]
    rows, nulls = [], 0
    for t, c in zip(res["timestamp"], res["indicators"]["quote"][0]["close"]):
        if c is None:
            nulls += 1
            continue
        rows.append("%s,%.2f" % (iso(t), c))
    return rows, nulls


def existing_price_count(pfile):
    # 現檔的資料列數（不含表頭）。無檔／讀不到 → 0＝新檔，不算縮水。
    try:
        with open(pfile, encoding="utf-8") as f:
            return max(0, len(f.read().strip().split("\n")) - 1)
    except OSError:
        return 0


def fetch_dividend(code):
    now = int(time.time())
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s.TW"
           "?period1=0&period2=%d&interval=1mo&events=div") % (code, now)
    res = get_retry(url, code + " dividend")["chart"]["result"][0]
    divs = []
    for v in res.get("events", {}).get("dividends", {}).values():
        dt = v["date"]
        if isinstance(dt, str):  # 2026-12-04 前是日期字串，之後是 epoch
            dt = int(time.mktime(time.strptime(dt, "%Y-%m-%d")))
        divs.append((dt, v["amount"]))
    divs.sort()
    return ["%s,%.2f," % (iso(dt), amt) for dt, amt in divs]


# ---- TAIEX 加權指數（大盤）：TWSE 逐日 ----
# 端點：MI_INDEX?type=ALL&date=YYYYMMDD。完整回應 5.7MB（結尾有全站 42,515 支當日收盤），
# 但 TAIEX 在**第 0 張表**「價格指數」→ 行「發行量加權股價指數」→ 收盤指數（在開頭）。
# 所以只 `curl | head -c 100000` 下載前 100KB 就 stop（SIGPIPE），regex 抽 TAIEX，
# 單筆 ~1.2s（不用拉 5.7MB、~10x 快）。四種回應要分開判：有指數行＝交易日收盤；
# 有效 JSON＋「沒有符合條件的資料」＝休市 → None；**其餘（非 JSON 的 WAF 擋、以及有效
# JSON 但來源拒答）一律退避重試**，當假日跳過會無聲漏日（2026-12-08 踩過）。
# 指數行的**名字兩種**：多數日子是「發行量加權股價指數」，少數日子（實測 2019-04-29）
# 是短名「加權股價指數」→ regex 用 `(?:發行量)?` 兩者都認；只認長名會把有資料的日子當假日。
def taiex_close_for_date(yyyymmdd):
    url = ("https://www.twse.com.tw/zh/exchangeReport/MI_INDEX"
           "?response=json&type=ALL&date=%s") % yyyymmdd
    for attempt in range(CONFIG["twse_retries"] + 1):
        raw = subprocess.run(
            "curl -s -m %d -A '%s' '%s' 2>/dev/null | head -c 100000"
            % (CONFIG["timeout"], CONFIG["twse_user_agent"], url),
            shell=True, capture_output=True, text=True, errors="replace").stdout
        s = raw.lstrip()
        m = re.search(r'(?:發行量)?加權股價指數","([\d,]+\.?\d*)', raw)
        if s.startswith("{") and m:
            return m.group(1).replace(",", "")
        if s.startswith("{") and "沒有符合條件的資料" in raw:
            return None  # 該日無報表＝休市
        # 其餘一律退避重試。除了 WAF（非 JSON）還有**來源拒答**：有效 JSON 帶
        # 「每日1:30PM到1:45PM為網站尖峰時間，查詢全部資料功能暫停使用!」＝type=ALL
        # 暫被關掉，**不是休市**（2026-12-08 補歷史：297 個殘留缺日裡中 106 次）。
        # 舊版只判「是不是 JSON」就當假日 → 無聲漏日。
        print("    TAIEX %s: 被擋/來源拒答，退避 %ss 重試 (%d/%d)"
              % (yyyymmdd, CONFIG["twse_retry_backoff"], attempt + 1, CONFIG["twse_retries"]))
        time.sleep(CONFIG["twse_retry_backoff"])
    return "ERR"


def _write_taiex(pfile, existing):
    rows = ["%s,%.2f" % (dt, float(v)) for dt, v in sorted(existing.items())]
    with open(pfile, "w", encoding="utf-8") as f:
        f.write("日期,收盤價\n" + "\n".join(rows) + "\n")


def update_taiex(name, lookback_days, checkpoint_every=50):
    # 抓 [today-lookback_days, today] 的 TAIEX、upsert 進 price.csv、回 (latest entry, 總列數)。
    # 可中斷重跑：已抓的日期跳過、每 checkpoint_every 筆寫檔（斷點續抓）。
    end = datetime.date.today()
    start = end - datetime.timedelta(days=lookback_days)
    folder = os.path.join(ROOT, CONFIG["data_dir"], "%s_%s" % (CONFIG["taiex_code"], name))
    os.makedirs(folder, exist_ok=True)
    pfile = os.path.join(folder, "price.csv")
    existing = {}
    if os.path.exists(pfile):
        with open(pfile, encoding="utf-8") as f:
            for ln in f.read().strip().split("\n")[1:]:
                parts = ln.split(",")
                if len(parts) == 2 and parts[0]:
                    existing[parts[0]] = parts[1]
    d, count, since_write = start, 0, 0
    while d <= end:
        if d.weekday() < 5:
            iso_d = d.isoformat()
            if iso_d not in existing:  # 已有 → 跳過（不請求，續抓的依據）
                c = taiex_close_for_date("%04d%02d%02d" % (d.year, d.month, d.day))
                if c == "ERR":
                    raise RuntimeError("TAIEX %s 抓取失敗（WAF 重試超限）" % iso_d)
                if c is not None:
                    existing[iso_d] = c
                count += 1
                since_write += 1
                time.sleep(CONFIG["twse_request_delay"])
                if since_write >= checkpoint_every:
                    _write_taiex(pfile, existing)
                    since_write = 0
                if count % CONFIG["twse_cooldown_every"] == 0:
                    print("    TAIEX: %d 筆，冷卻 %ss" % (count, CONFIG["twse_cooldown_seconds"]))
                    time.sleep(CONFIG["twse_cooldown_seconds"])
        d += datetime.timedelta(days=1)
    _write_taiex(pfile, existing)
    rows = ["%s,%.2f" % (dt, float(v)) for dt, v in sorted(existing.items())]
    dt_, c_ = rows[-1].split(",")
    entry = {"date": dt_, "close": float(c_)}
    if len(rows) >= 2:
        _, pc = rows[-2].split(",")
        entry["prev"] = float(pc)
    return entry, len(rows)


def main():
    # 選用 flags：
    #   --taiex-only              只更新 TAIEX（跳過個股）；初始補 5 年歷史用
    #   --taiex-lookback-days N   TAIEX 回看窗口（預設 CONFIG taiex_lookback_days＝14）
    #   --allow-shrink            關掉縮水防呆，允許抓回的列數比現檔少（覆蓋式重寫，SPEC 15.30）
    args = sys.argv[1:]
    taiex_only = "--taiex-only" in args
    allow_shrink = "--allow-shrink" in args
    lookback = CONFIG["taiex_lookback_days"]
    if "--taiex-lookback-days" in args:
        lookback = int(args[args.index("--taiex-lookback-days") + 1])

    list_file = os.path.join(ROOT, CONFIG["list_file"])
    data_dir = os.path.join(ROOT, CONFIG["data_dir"])
    latest_file = os.path.join(ROOT, CONFIG["latest_file"])
    with open(list_file, encoding="utf-8") as f:
        stocks = json.load(f)

    taiex_name = None
    for s in stocks:
        if s["code"] == CONFIG["taiex_code"]:
            taiex_name = s["name"]

    failures = []
    latest = {}

    # 個股（Yahoo 全量重抓）
    if not taiex_only:
        for i, s in enumerate(stocks):
            code, name = s["code"], s["name"]
            if code == CONFIG["taiex_code"]:
                continue
            folder = os.path.join(data_dir, "%s_%s" % (code, name))
            try:
                price_rows, nulls = fetch_price(code)
                time.sleep(CONFIG["sleep_between_requests"])
                div_rows = fetch_dividend(code)
            except Exception as e:
                print("  %s %s: 失敗 — %s" % (code, name, e))
                failures.append(code)
                continue

            os.makedirs(folder, exist_ok=True)
            pfile = os.path.join(folder, "price.csv")
            old_n = existing_price_count(pfile)
            if len(price_rows) < old_n and not allow_shrink:
                print("  %s %s: 縮水 %d→%d 列（最新只到 %s）→ 不寫入、整批不 commit"
                      % (code, name, old_n, len(price_rows),
                         price_rows[-1].split(",")[0] if price_rows else "無列"))
                failures.append(code)
                continue

            with open(pfile, "w", encoding="utf-8") as f:
                f.write("日期,收盤價\n" + "\n".join(price_rows) + "\n")
            with open(os.path.join(folder, "dividend.csv"), "w", encoding="utf-8") as f:
                f.write("日期,現金股利,股票股利\n" + (("\n".join(div_rows) + "\n") if div_rows else ""))
            d, c = price_rows[-1].split(",")
            entry = {"date": d, "close": float(c)}
            if len(price_rows) >= 2:
                _, pc = price_rows[-2].split(",")  # prev＝前一交易日收盤（清單漲跌色用，SPEC 15.21）
                entry["prev"] = float(pc)
            latest[code] = entry
            print("  %s %s: price %d 列（null 丟 %d）%s .. %s | div %d 列"
                  % (code, name, len(price_rows), nulls, price_rows[0], price_rows[-1], len(div_rows)))
            if i < len(stocks) - 1:
                time.sleep(CONFIG["sleep_between_stocks"])

    # TAIEX（TWSE 逐日 upsert）
    if taiex_name:
        try:
            entry, n = update_taiex(taiex_name, lookback)
            latest[CONFIG["taiex_code"]] = entry
            print("  TAIEX %s: price %d 列，最新 %s %s"
                  % (taiex_name, n, entry["date"], entry["close"]))
        except Exception as e:
            print("  TAIEX: 失敗 — %s" % e)
            failures.append(CONFIG["taiex_code"])

    if failures:
        print("%d 檔失敗：%s" % (len(failures), ", ".join(failures)))
        sys.exit(1)
    # --taiex-only 時 latest 只有 TAIEX 一筆 → 併進現有的 latest.json，別把個股那 37 筆蓋掉
    if taiex_only and os.path.exists(latest_file):
        try:
            with open(latest_file, encoding="utf-8") as f:
                merged = json.load(f)
            merged.update(latest)
            latest = merged
        except Exception:
            pass
    with open(latest_file, "w", encoding="utf-8") as f:
        f.write(json.dumps(latest, ensure_ascii=False, indent=1) + "\n")
    print("完成：latest %d 筆（個股 %d＋TAIEX %s）。"
          % (len(latest), 0 if taiex_only else len(stocks) - 1, "1" if taiex_name else "0"))


if __name__ == "__main__":
    main()
