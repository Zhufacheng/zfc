#!/usr/bin/env python3
# scripts/update-data.py — zfc 個股資料自動更新（GitHub Actions 排程或手動跑）
#
# 最低需求：python3 ≥ 3.8，零依賴（純標準庫）
# 用法：python3 scripts/update-data.py   （任何目錄執行皆可，路徑自動定位 repo 根）
# 行為：照 data/stock-list.json 每檔從 Yahoo 全量重抓股價＋股利，重寫
#       data/<code>_<name>/price.csv 與 dividend.csv。任一檔失敗 → exit 1（不 commit）。
#       全部成功再重寫 data/latest.json（每檔最新收盤＋日期，清單頁顯示用，SPEC 15.20）。
#       無新數據＝檔無變動，由呼叫方照 git diff 決定要不要 commit。

import json, os, sys, time, urllib.request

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


def main():
    list_file = os.path.join(ROOT, CONFIG["list_file"])
    data_dir = os.path.join(ROOT, CONFIG["data_dir"])
    with open(list_file, encoding="utf-8") as f:
        stocks = json.load(f)

    failures = []
    latest = {}
    for i, s in enumerate(stocks):
        code, name = s["code"], s["name"]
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
        with open(os.path.join(folder, "price.csv"), "w", encoding="utf-8") as f:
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

    if failures:
        print("%d 檔失敗：%s" % (len(failures), ", ".join(failures)))
        sys.exit(1)
    # 全部成功才重寫摘要：任一檔失敗就不 commit，latest.json 也留著舊的（跟 price.csv 同步）
    with open(os.path.join(ROOT, CONFIG["latest_file"]), "w", encoding="utf-8") as f:
        f.write(json.dumps(latest, ensure_ascii=False, indent=1) + "\n")
    print("全部 %d 檔更新完成。" % len(stocks))


if __name__ == "__main__":
    main()
