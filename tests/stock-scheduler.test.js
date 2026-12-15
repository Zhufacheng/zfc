const test = require("node:test");
const assert = require("node:assert/strict");

const env = {GITHUB_DISPATCH_TOKEN: "test-only"};
const start = {cron: "30 7 * * MON-FRI", scheduledTime: Date.parse("2026-12-15T07:30:00Z")};
const retry = {cron: "50 7 * * MON-FRI", scheduledTime: Date.parse("2026-12-15T07:50:00Z")};

test("15:30 直接啟動 main 的補跑流程", async t => {
    const worker = (await import("../ops/stock-scheduler/worker.mjs")).default;
    const fetch = t.mock.method(global, "fetch", async () => new Response(null, {status: 204}));
    await worker.scheduled(start, env);
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.match(url, /\/actions\/workflows\/update-data.yml\/dispatches$/);
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), {ref: "main", inputs: {scheduled: "true"}});
});

test("當天已發布，兩次備援檢查都不啟動更新", async t => {
    const worker = (await import("../ops/stock-scheduler/worker.mjs")).default;
    const fetch = t.mock.method(global, "fetch", async () => Response.json(["2026-12-15"]));
    await worker.scheduled(retry, env);
    await worker.scheduled({cron: "30 8 * * MON-FRI", scheduledTime: Date.parse("2026-12-15T08:30:00Z")}, env);
    assert.equal(fetch.mock.callCount(), 2);
    for (const {arguments: [url]} of fetch.mock.calls) assert.match(url, /\/main\/data\/quote-sessions.json$/);
});

for (const [name, read] of [
    ["缺當天資料", () => Response.json(["2026-12-14"])],
    ["無法讀取發布紀錄", () => { throw new Error("timeout"); }],
]) {
    test(name + "時交由 Actions 再次確認", async t => {
        const worker = (await import("../ops/stock-scheduler/worker.mjs")).default;
        const fetch = t.mock.method(global, "fetch", async (_, options) =>
            options.method === "POST" ? new Response(null, {status: 204}) : read());
        await worker.scheduled(retry, env);
        assert.equal(fetch.mock.callCount(), 2);
        assert.equal(fetch.mock.calls[1].arguments[1].method, "POST");
    });
}

test("GitHub 拒絕授權時明確回報失敗", async t => {
    const worker = (await import("../ops/stock-scheduler/worker.mjs")).default;
    t.mock.method(global, "fetch", async () => new Response(null, {status: 403}));
    await assert.rejects(worker.scheduled(start, env), /HTTP 403/);
});
