#!/usr/bin/env python3
"""Merge official market-wide closing quotes and dividend events into data/."""

import argparse
import csv
import datetime as dt
from http.client import IncompleteRead
import json
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

DATA = Path(__file__).resolve().parents[1] / "data"
TWSE = "https://www.twse.com.tw/rwd/zh"
TPEX = "https://www.tpex.org.tw"
TAIPEI = dt.timezone(dt.timedelta(hours=8))
PRICE_HEADER = ("日期", "收盤價")
DIVIDEND_HEADER = ("日期", "現金股利", "股票股利")


def get_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except (IncompleteRead, TimeoutError, ConnectionError, json.JSONDecodeError, urllib.error.URLError) as error:
            if attempt == 2:
                raise RuntimeError(f"無法讀取完整日報：{url}") from error
            print(f"官方回應中斷，第 {attempt + 1} 次重試：{url}")
            time.sleep(2 ** attempt)


def roc_date(value):
    digits = re.sub(r"\D", "", value)
    return dt.date(int(digits[:-4]) + 1911, int(digits[-4:-2]), int(digits[-2:]))


def positive(value):
    value = str(value).strip().replace(",", "")
    if not value.strip("-") or value == "N/A":
        return None
    amount = float(value)
    return value if amount > 0 else None


REPORTS = {
    "twse": ("證券代號", "收盤價", "成交股數"),
    "tpex": ("代號", "收盤", "成交股數"),
    "emerging": ("證券代號", "日均價", "成交量"),
}
BACKFILL_DAYS = 14
# 名錄會在轉板或下市前後短暫不同步，官方完整日報也可能省略停牌標的。
MIN_REPORT_COVERAGE = 0.98


def daily_quotes(market, day, expected):
    stamp = day.strftime("%Y%m%d")
    if market == "twse":
        url = f"{TWSE}/afterTrading/MI_INDEX?date={stamp}&type=ALLBUT0999&response=json"
    else:
        report = {"tpex": "afterTrading/dailyQuotes", "emerging": "emerging/des010"}[market]
        url = f"{TPEX}/www/zh-tw/{report}?date={day:%Y/%m/%d}&response=json"
    payload = get_json(url)
    if payload.get("stat", "").lower() != "ok" or payload.get("date") != stamp:
        raise ValueError(f"{day} {market}: 官方日報尚未公布或日期不符")

    code_field, price_field, volume_field = REPORTS[market]
    rows_by_code = {}
    for table in payload["tables"]:
        fields = table.get("fields", [])
        if code_field not in fields or price_field not in fields:
            continue
        rows = table["data"]
        if market != "twse" and int(table["totalCount"]) != len(rows):
            raise ValueError(f"{day} {market}: 日報回傳筆數與官方總筆數不符")
        code_col, price_col, volume_col = map(fields.index, (code_field, price_field, volume_field))
        name_col = fields.index("名稱" if market == "tpex" else "證券名稱")
        for row in rows:
            code = row[code_col].strip()
            if code not in expected:
                continue
            if code in rows_by_code:
                raise ValueError(f"{day} {market}: 官方日報重複列出 {code}")
            rows_by_code[code] = (row[name_col].strip(), row[volume_col], row[price_col])
    return rows_by_code


def reconcile_reports(day, roster, names, reports):
    # 先按當天三份日報核對轉板。只有代碼、名稱相符且市場唯一才調整名錄。
    locations = {}
    for market, rows in reports.items():
        for code in rows:
            if code in locations:
                raise ValueError(f"{day} {code}: 同時出現在多個市場")
            locations[code] = market
    transfers = {}
    for market, codes in roster.items():
        for code in codes - reports[market].keys():
            target = locations.get(code)
            if target and reports[target][code][0] == names[code]:
                transfers[code] = target
    expected = {market: codes - transfers.keys() for market, codes in roster.items()}
    for code, target in transfers.items():
        expected[target].add(code)
    quotes = {}
    for market, codes in expected.items():
        quotes.update(validate_quotes(day, market, codes, reports[market]))
    return quotes, transfers


def validate_quotes(day, market, expected, rows):
    seen = expected.intersection(rows)
    quotes = {}
    no_trade = no_close = 0
    for code in seen:
        _, volume, close = rows[code]
        if positive(volume) is None:
            no_trade += 1
            continue
        price = positive(close)
        if price is None:
            no_close += 1
            continue
        quotes[code] = price

    missing = expected - seen
    coverage = len(seen) / len(expected) if expected else 0
    if coverage < MIN_REPORT_COVERAGE or not quotes:
        sample = "、".join(sorted(missing)[:10])
        raise ValueError(f"{day} {market}: 日報涵蓋 {len(seen)}/{len(expected)}，查無報表列：{sample}")
    print(f"{day} {market}: {len(quotes)} 檔有收盤行情，{no_trade} 檔無成交，"
          f"{no_close} 檔有成交量但官方無收盤行情，"
          f"{len(missing)} 檔未列入報表"
          + (f"（{'、'.join(sorted(missing))}）" if missing else ""))
    return quotes


def taiex_history(today):
    start = today - dt.timedelta(days=BACKFILL_DAYS)
    months = {start.replace(day=1), today.replace(day=1)}
    closes = {}
    for month in sorted(months):
        payload = get_json(f"{TWSE}/TAIEX/MI_5MINS_HIST?date={month:%Y%m%d}&response=json")
        if "沒有符合條件的資料" in payload.get("stat", ""):
            continue
        date_col = payload["fields"].index("日期")
        close_col = payload["fields"].index("收盤指數")
        for row in payload["data"]:
            date, close = roc_date(row[date_col]), positive(row[close_col])
            if start <= date <= today and close:
                closes[date] = close
    return closes


def tpex_dividends(payload, emerging=False):
    results = []
    for table in payload["tables"]:
        for row in table.get("data", []):
            date, code, cash, shares = (
                (row[2], row[0], row[4], row[5]) if emerging
                else (row[0], row[1], row[13], row[14])
            )
            cash, shares = positive(cash), positive(shares)
            if cash or shares:
                # 來源公布每仟股配股，CSV 使用每股配股。
                results.append((code, roc_date(date), cash or "",
                                format(float(shares) / 1000, ".10g") if shares else ""))
    return results


def listed_dividend_details(code, date):
    url = f"{TWSE}/exRight/TWT49UDetail?STK_NO={code}&T1={date:%Y%m%d}&response=json"
    try:
        # 明細端點以 curl 連線，避免 urllib 在該端點收到循環轉址。
        payload = json.loads(subprocess.check_output(
            ["curl", "--fail", "--silent", "--show-error", "--location",
             "--max-redirs", "2", "--max-time", "15", url],
            stderr=subprocess.STDOUT,
        ))
    except (subprocess.CalledProcessError, OSError, json.JSONDecodeError) as error:
        print(f"除權息明細暫無法取得 {code} {date} {error}")
        return "", ""
    if payload.get("stat", "").lower() != "ok":
        print(f"除權息明細未公布 {code} {date}")
        return "", ""
    row = payload["data"][0]
    cash = positive(row[2].partition(" ")[0])
    shares = positive(row[4].partition(" ")[0])
    return cash or "", format(float(shares) / 1000, ".10g") if shares else ""


def dividends(today, start):
    twse_start = start.strftime("%Y%m%d")
    twse_end = today.strftime("%Y%m%d")
    listed = get_json(f"{TWSE}/exRight/TWT49U?startDate={twse_start}&endDate={twse_end}&response=json")
    if listed["stat"] != "OK" and "沒有符合條件的資料" not in listed["stat"]:
        raise ValueError(listed["stat"])
    twse_rows = []
    for row in listed.get("data", []):
        code, date = row[1], roc_date(row[0])
        # 權值與息值合計不能直接當股利。詳細表可區分現金股利、無償配股及現金增資。
        if row[6] in {"息", "除息"}:
            cash, shares = positive(row[5]), ""
        else:
            cash, shares = listed_dividend_details(code, date)
        if cash or shares:
            twse_rows.append((code, date, cash or "", shares))

    tpex_start = start.strftime("%Y/%m/%d")
    tpex_end = today.strftime("%Y/%m/%d")
    otc = get_json(f"{TPEX}/www/zh-tw/bulletin/exDailyQ?startDate={tpex_start}&endDate={tpex_end}&response=json")
    emerging = get_json(
        f"{TPEX}/www/zh-tw/emerging/dividend?startDate={tpex_start}"
        f"&endDate={tpex_end}&code=&response=json"
    )
    return {"twse": twse_rows, "tpex": tpex_dividends(otc),
            "emerging": tpex_dividends(emerging, emerging=True)}


def read_rows(path):
    if not path.exists():
        return {}
    with path.open(encoding="utf-8", newline="") as source:
        rows = csv.reader(source)
        next(rows, None)
        return {row[0]: tuple(row[1:]) for row in rows if row}


def write_rows(path, header, rows):
    with path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination, lineterminator="\n")
        writer.writerow(header)
        writer.writerows((date, *values) for date, values in sorted(rows.items()))


def latest_close(rows):
    dates = sorted(rows)
    newest = dates[-1]
    entry = {"date": newest, "close": float(rows[newest][0])}
    if len(dates) >= 2:
        entry["prev"] = float(rows[dates[-2]][0])
    return entry


def latest_due_date(now):
    day = now.date()
    if now.time() < dt.time(16, 0):
        day -= dt.timedelta(days=1)
    while day.weekday() >= 5:
        day -= dt.timedelta(days=1)
    return day


def main(scheduled=False):
    stocks = json.loads((DATA / "stock-list.json").read_text(encoding="utf-8"))
    now = dt.datetime.now(TAIPEI)
    today = latest_due_date(now) if scheduled else now.date()
    sessions_file = DATA / "quote-sessions.json"
    completed = set()
    if sessions_file.exists():
        completed.update(json.loads(sessions_file.read_text(encoding="utf-8")))
    start = today - dt.timedelta(days=BACKFILL_DAYS)
    completed = {stamp for stamp in completed if start.isoformat() <= stamp <= today.isoformat()}

    if scheduled and today.isoformat() in completed:
        print(f"{today} 行情已發布。")
        return

    histories = {}
    latest_markets = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        events = pool.submit(dividends, today, today - dt.timedelta(days=30))
        index_prices = taiex_history(today)
        # 加權指數日報列出實際交易日，可補抓休市日前漏掉的行情。
        pending = [day for day in sorted(index_prices)
                   if day == today or day.isoformat() not in completed]
        for day in pending:
            stamp = day.isoformat()
            roster = {market: set() for market in REPORTS}
            names = {}
            for stock in stocks:
                code = stock["code"]
                if code != "TAIEX" and stock["listed"] <= stamp < stock.get("delisted", "9999-12-31"):
                    roster[stock["market"]].add(code)
                    names[code] = stock["name"]
            reports = {market: pool.submit(daily_quotes, market, day, names) for market in REPORTS}
            quotes, transfers = reconcile_reports(
                day, roster, names, {market: task.result() for market, task in reports.items()})
            if stamp >= max(completed, default=""):
                latest_markets = transfers
            for code, price in quotes.items():
                histories.setdefault(code, {})[day] = price
            completed.add(stamp)
        event_rows = events.result()
    if today not in index_prices:
        print(f"{today} 尚無當日加權指數日報，這次僅補已確認的交易日。")
        if not pending:
            return

    events_by_code = {}
    latest_session = pending[-1]
    for market, rows in event_rows.items():
        for code, date, cash, shares in rows:
            if date <= latest_session:
                events_by_code.setdefault((market, code), {})[date.isoformat()] = (cash, shares)

    latest = {}
    changed = 0
    for stock in stocks:
        code, name, market = stock["code"], stock["name"], stock["market"]
        if code in latest_markets:
            stock["market"] = market = latest_markets[code]
        folder = DATA / f"{code}_{name}"
        price_file = folder / "price.csv"
        prices = read_rows(price_file)
        history = index_prices if code == "TAIEX" else histories.get(code, {})
        additions = {
            date.isoformat(): (f"{float(close):.2f}",)
            for date, close in history.items()
            if stock["listed"] <= date.isoformat() and (date == today or date.isoformat() not in prices)
        }
        merged_prices = prices | additions
        if merged_prices != prices:
            folder.mkdir(exist_ok=True)
            write_rows(price_file, PRICE_HEADER, merged_prices)
            changed += 1
        prices = merged_prices
        if prices:
            latest[code] = latest_close(prices)
        dividend_file = folder / "dividend.csv"
        stock_events = {
            date: row for date, row in events_by_code.get((market, code), {}).items()
            if date >= stock["listed"]
        }
        if stock_events:
            existing = read_rows(dividend_file)
            merged = existing | stock_events
            if merged != existing:
                folder.mkdir(exist_ok=True)
                write_rows(dividend_file, DIVIDEND_HEADER, merged)

    if latest_markets:
        lines = [json.dumps(stock, ensure_ascii=False) for stock in stocks]
        (DATA / "stock-list.json").write_text("[\n  " + ",\n  ".join(lines) + "\n]\n", encoding="utf-8")
    (DATA / "latest.json").write_text(
        json.dumps(latest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    sessions_file.write_text(json.dumps(sorted(completed), indent=2) + "\n", encoding="utf-8")
    print(f"更新 {changed} 檔收盤行情，最新價格摘要共 {len(latest)} 檔。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--scheduled", action="store_true")
    main(scheduled=parser.parse_args().scheduled)
