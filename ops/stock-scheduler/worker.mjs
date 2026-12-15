const dispatchURL = "https://api.github.com/repos/Zhufacheng/zfc/actions/workflows/update-data.yml/dispatches";
const sessionsURL = "https://raw.githubusercontent.com/Zhufacheng/zfc/main/data/quote-sessions.json";

async function alreadyPublished(scheduledTime) {
    const day = new Date(scheduledTime + 8 * 3600_000).toISOString().slice(0, 10);
    try {
        const response = await fetch(sessionsURL, {signal: AbortSignal.timeout(5000)});
        if (!response.ok) return false;
        const sessions = await response.json();
        return Array.isArray(sessions) && sessions.includes(day);
    } catch {
        // 無法讀取時交由 Actions 在 checkout 後再核對。
        return false;
    }
}

export default {
    async scheduled(event, env) {
        if (event.cron !== "30 7 * * MON-FRI" && await alreadyPublished(event.scheduledTime)) {
            console.log("Today's quotes have already been published, skipping retry.");
            return;
        }
        if (!env.GITHUB_DISPATCH_TOKEN) throw new Error("Missing GITHUB_DISPATCH_TOKEN");
        const response = await fetch(dispatchURL, {
            method: "POST",
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
                "Content-Type": "application/json",
                "User-Agent": "zfc-stock-scheduler",
            },
            body: JSON.stringify({ref: "main", inputs: {scheduled: "true"}}),
        });
        if (!response.ok) throw new Error(`GitHub workflow dispatch failed: HTTP ${response.status}`);
        console.log("GitHub accepted dispatch for", new Date(event.scheduledTime).toISOString());
    },
};
